-- ====================================================================
-- YUKTI '27 — a docket can be paid in instalments
--
-- UPI takes 2,000 at a time. A three-person team at 350 a head is 2,250, so a
-- single payment cannot cover the common team docket. Each instalment is now
-- its own row with its own proof, verified on its own; the docket settles, and
-- the pass is issued, only when the balance reaches zero.
--
-- Collected money is the sum of verified instalments, never the sum of docket
-- totals: with instalments those differ, and reading the docket total would
-- count a part-paid docket as fully collected.
--
-- Safe to run twice.
-- ====================================================================

/* ── the cap is a setting, not a constant ─────────────────────── */

insert into public.site_config (key, value) values ('upi_instalment_cap', '2000')
on conflict (key) do nothing;

create or replace function public.upi_instalment_cap()
returns numeric
language sql
security definer
set search_path = public
stable
as $function$
  select coalesce(
    nullif(regexp_replace(coalesce((select value from public.site_config where key = 'upi_instalment_cap'), ''), '[^0-9.]', '', 'g'), '')::numeric,
    2000
  );
$function$;
grant execute on function public.upi_instalment_cap() to anon, authenticated;

/* ── instalments ──────────────────────────────────────────────── */

create table if not exists public.payments (
  id             uuid primary key default gen_random_uuid(),
  reg_id         text not null references public.registrations(reg_id) on delete cascade,
  amount         numeric not null check (amount > 0),
  method         text not null default 'UPI',
  utr            text,
  proof_path     text,
  status         text not null default 'Awaiting verification',
  note           text,
  submitted_at   timestamptz not null default now(),
  submitted_by   text,
  verified_by    text,
  verified_at    timestamptz,
  rejected_by    text,
  rejected_at    timestamptz,
  reject_reason  text
);

create index if not exists payments_reg_idx on public.payments (reg_id, submitted_at);
create index if not exists payments_status_idx on public.payments (status);

alter table public.payments enable row level security;

drop policy if exists payments_console_read on public.payments;
create policy payments_console_read on public.payments
  for select to authenticated
  using (public.is_console_member());

drop policy if exists payments_own_read on public.payments;
create policy payments_own_read on public.payments
  for select to authenticated
  using (exists (
    select 1 from public.registrations r
     where r.reg_id = payments.reg_id
       and lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  ));

/* ── the arithmetic every screen shares ───────────────────────── */

create or replace function public.docket_paid_amount(p_reg_id text)
returns numeric
language sql
security definer
set search_path = public
stable
as $function$
  select coalesce(sum(p.amount) filter (where p.status = 'Verified'), 0)
    from public.payments p
   where p.reg_id = p_reg_id;
$function$;
grant execute on function public.docket_paid_amount(text) to anon, authenticated;

create or replace function public.docket_balance(p_reg_id text)
returns numeric
language sql
security definer
set search_path = public
stable
as $function$
  select greatest(
    coalesce((select r.payable_amount from public.registrations r where r.reg_id = p_reg_id), 0)
      - public.docket_paid_amount(p_reg_id),
    0
  );
$function$;
grant execute on function public.docket_balance(text) to anon, authenticated;

/* ── dockets that were already paid get their single instalment ─ */

insert into public.payments (reg_id, amount, method, utr, status, submitted_at, verified_by, verified_at)
select r.reg_id,
       coalesce(nullif(r.payable_amount, 0), r.total_amount, 0),
       coalesce(nullif(r.payment_method, ''), 'UPI'),
       r.utr,
       'Verified',
       coalesce(r.paid_at, r.created_at),
       r.verified_by,
       coalesce(r.verified_at, r.paid_at)
  from public.registrations r
 where r.status = 'Payment Verified & Confirmed'
   and coalesce(nullif(r.payable_amount, 0), r.total_amount, 0) > 0
   and not exists (select 1 from public.payments p where p.reg_id = r.reg_id);

/* ── a delegate submits one instalment ────────────────────────── */

create or replace function public.submit_instalment(
  p_reg_id text,
  p_amount numeric,
  p_utr text,
  p_proof_path text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_owner text;
  v_balance numeric;
  v_amount numeric := coalesce(p_amount, 0);
  v_cap numeric := public.upi_instalment_cap();
  v_id uuid;
begin
  if v_email = '' then raise exception 'sign in first'; end if;
  select lower(coalesce(email, '')) into v_owner from public.registrations where reg_id = p_reg_id;
  if v_owner is null then raise exception 'that docket does not exist'; end if;
  if v_owner <> v_email then raise exception 'you can only pay your own docket'; end if;

  v_balance := public.docket_balance(p_reg_id);
  if v_balance <= 0 then raise exception 'this docket is already settled'; end if;
  if v_amount <= 0 then raise exception 'how much are you paying?'; end if;
  if v_amount > v_balance then raise exception 'that is more than the % left on this docket', v_balance; end if;
  if v_amount > v_cap then raise exception 'one UPI payment takes at most %', v_cap; end if;
  if coalesce(trim(p_utr), '') = '' then raise exception 'the UTR is required'; end if;

  insert into public.payments (reg_id, amount, utr, proof_path, note, submitted_by, status)
  values (p_reg_id, v_amount, trim(p_utr), nullif(trim(coalesce(p_proof_path, '')), ''), nullif(trim(coalesce(p_note, '')), ''), v_email, 'Awaiting verification')
  returning id into v_id;

  update public.registrations
     set status = 'Payment Submitted',
         payment_proof_path = coalesce(nullif(trim(coalesce(p_proof_path, '')), ''), payment_proof_path),
         payment_proof_uploaded_at = now(),
         utr = trim(p_utr),
         updated_at = now()
   where reg_id = p_reg_id
     and status in ('Pending Payment', 'Payment Submitted', 'Payment Rejected');

  return jsonb_build_object('ok', true, 'payment_id', v_id, 'amount', v_amount,
                            'paid', public.docket_paid_amount(p_reg_id),
                            'balance', public.docket_balance(p_reg_id));
end;
$function$;
grant execute on function public.submit_instalment(text, numeric, text, text, text) to authenticated;

/* ── a volunteer approves or rejects one instalment ───────────── */

create or replace function public.verify_instalment(
  p_payment_id uuid,
  p_note text default null,
  p_name text default null,
  p_regno text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
  v_regno text := nullif(trim(coalesce(p_regno, '')), '');
  v_who   text;
  v_reg   text;
  v_bal   numeric;
  v_at    timestamptz := now();
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin', 'finance', 'volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only a volunteer, the treasurer or the super admin can verify a payment'; end if;
  if exists (select 1 from public.roles r where lower(r.email) = v_email and r.role = 'volunteer')
     and v_name is null then
    raise exception 'put your name in before approving';
  end if;

  v_who := coalesce(v_name || case when v_regno is null then '' else ' (' || v_regno || ')' end, v_email);

  update public.payments
     set status = 'Verified',
         verified_by = v_who,
         verified_at = v_at,
         note = coalesce(nullif(trim(coalesce(p_note, '')), ''), note)
   where id = p_payment_id and status <> 'Verified'
  returning reg_id into v_reg;

  if v_reg is null then raise exception 'that instalment is not waiting to be verified'; end if;

  v_bal := public.docket_balance(v_reg);

  if v_bal <= 0 then
    update public.registrations
       set status = 'Payment Verified & Confirmed',
           paid_at = coalesce(paid_at, v_at),
           verified_by = v_who,
           verified_at = v_at,
           reviewed_by = v_email,
           reviewed_by_name = v_name,
           reviewed_by_regno = v_regno,
           reviewed_at = v_at,
           payment_proof_path = null,
           updated_at = v_at
     where reg_id = v_reg;
  end if;

  return jsonb_build_object('ok', true, 'reg_id', v_reg, 'balance', v_bal,
                            'settled', v_bal <= 0, 'verified_by', v_who, 'verified_at', v_at);
end;
$function$;
grant execute on function public.verify_instalment(uuid, text, text, text) to authenticated;

create or replace function public.reject_instalment(
  p_payment_id uuid,
  p_reason text,
  p_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
  v_reg   text;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin', 'finance', 'volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only a volunteer, the treasurer or the super admin can reject a payment'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'say why it was rejected, so the delegate can fix it'; end if;

  update public.payments
     set status = 'Rejected',
         rejected_by = coalesce(nullif(trim(coalesce(p_name, '')), ''), v_email),
         rejected_at = now(),
         reject_reason = trim(p_reason)
   where id = p_payment_id and status <> 'Verified'
  returning reg_id into v_reg;

  if v_reg is null then raise exception 'that instalment cannot be rejected'; end if;

  -- A rejected instalment never counts, so the balance simply stays where it was.
  update public.registrations
     set status = 'Payment Rejected',
         reject_reason = trim(p_reason),
         updated_at = now()
   where reg_id = v_reg
     and status <> 'Payment Verified & Confirmed';

  return jsonb_build_object('ok', true, 'reg_id', v_reg, 'balance', public.docket_balance(v_reg));
end;
$function$;
grant execute on function public.reject_instalment(uuid, text, text) to authenticated;

/* ── the delegate (and the console) read the instalments ──────── */

create or replace function public.docket_payments(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_owner text;
begin
  select lower(coalesce(email, '')) into v_owner from public.registrations where reg_id = p_reg_id;
  if v_owner is null then raise exception 'that docket does not exist'; end if;
  if not public.is_console_member() and v_owner <> v_email then
    raise exception 'that docket is not yours';
  end if;

  return jsonb_build_object(
    'payable', (select payable_amount from public.registrations where reg_id = p_reg_id),
    'paid', public.docket_paid_amount(p_reg_id),
    'balance', public.docket_balance(p_reg_id),
    'cap', public.upi_instalment_cap(),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'amount', p.amount, 'status', p.status, 'utr', p.utr,
               'proof_path', p.proof_path, 'submitted_at', p.submitted_at,
               'verified_by', p.verified_by, 'verified_at', p.verified_at,
               'reject_reason', p.reject_reason) order by p.submitted_at)
        from public.payments p where p.reg_id = p_reg_id), '[]'::jsonb)
  );
end;
$function$;
grant execute on function public.docket_payments(text) to authenticated;

/* ── the old whole-docket verify still works, on instalments ──── */

create or replace function public.verify_payment(p_reg_id text, p_note text default null, p_name text default null, p_regno text default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_pay uuid;
  v_bal numeric;
begin
  -- the oldest instalment still waiting; a docket that never had one gets a
  -- single instalment covering its balance, so nothing is lost on old rows
  select id into v_pay from public.payments
   where reg_id = p_reg_id and status = 'Awaiting verification'
   order by submitted_at limit 1;

  if v_pay is null then
    v_bal := public.docket_balance(p_reg_id);
    if v_bal > 0 then
      insert into public.payments (reg_id, amount, method, utr, status, submitted_by)
      select p_reg_id, v_bal, coalesce(nullif(payment_method, ''), 'UPI'), utr, 'Awaiting verification', lower(coalesce(email, ''))
        from public.registrations where reg_id = p_reg_id
      returning id into v_pay;
    end if;
  end if;

  if v_pay is null then
    return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'status', 'Payment Verified & Confirmed', 'settled', true);
  end if;

  return public.verify_instalment(v_pay, p_note, p_name, p_regno);
end;
$function$;

/* ── money reads instalments, never docket totals ─────────────── */

create or replace function public.finance_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_totals jsonb;
  v_arena jsonb;
  v_handle jsonb;
  v_day jsonb;
begin
  if not public.is_console_member() then
    raise exception 'only the committee can read the money';
  end if;

  select jsonb_build_object(
           'collected', coalesce((select sum(p.amount) from public.payments p where p.status = 'Verified'), 0),
           'pending', coalesce((select sum(r.payable_amount - public.docket_paid_amount(r.reg_id))
                                  from public.registrations r
                                 where r.status in ('Payment Submitted', 'Pending Payment')
                                   and public.docket_balance(r.reg_id) > 0), 0),
           'rejected', coalesce((select sum(p.amount) from public.payments p where p.status = 'Rejected'), 0),
           'verified_count', (select count(distinct p.reg_id) from public.payments p where p.status = 'Verified'),
           'pending_count', count(*) filter (where r.status in ('Payment Submitted', 'Pending Payment')),
           'dockets', count(*)
         )
    into v_totals
    from public.registrations r;

  -- an instalment is attributed to the arenas on its docket in proportion to
  -- what each arena costs on that docket, so the arena rows still add up
  select coalesce(jsonb_agg(row order by (row ->> 'collected')::numeric desc), '[]'::jsonb)
    into v_arena
    from (
      select jsonb_build_object(
               'arena', coalesce(i.event_title, 'Unassigned'),
               'collected', coalesce(sum(share.amount), 0),
               'pending', coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment')
                                            then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end), 0)
             ) as row
        from public.registration_items i
        join public.registrations r on r.reg_id = i.reg_id
        left join lateral (
          select round(p.amount * (coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1))
                       / nullif(coalesce(nullif(r.payable_amount, 0), r.total_amount, 0), 0), 2) as amount
            from public.payments p
           where p.reg_id = r.reg_id and p.status = 'Verified'
        ) share on true
       group by 1
    ) q;

  select coalesce(jsonb_agg(row order by (row ->> 'collected')::numeric desc), '[]'::jsonb)
    into v_handle
    from (
      select jsonb_build_object(
               'handle', coalesce(nullif(r.paid_to_handle, ''), 'not assigned yet'),
               'member', coalesce(max(r.paid_to_member), ''),
               'collected', coalesce(sum(p.amount) filter (where p.status = 'Verified'), 0),
               'pending', coalesce(sum(r.payable_amount - public.docket_paid_amount(r.reg_id))
                                     filter (where r.status in ('Payment Submitted', 'Pending Payment')), 0),
               'count', count(distinct p.reg_id) filter (where p.status = 'Verified')
             ) as row
        from public.registrations r
        left join public.payments p on p.reg_id = r.reg_id
       group by 1
    ) q;

  select coalesce(jsonb_agg(row order by row ->> 'day'), '[]'::jsonb)
    into v_day
    from (
      select jsonb_build_object(
               'day', to_char(date_trunc('day', coalesce(p.verified_at, r.created_at)), 'YYYY-MM-DD'),
               'collected', coalesce(sum(p.amount) filter (where p.status = 'Verified'), 0),
               'dockets', count(distinct p.reg_id) filter (where p.status = 'Verified')
             ) as row
        from public.registrations r
        left join public.payments p on p.reg_id = r.reg_id
       group by 1
    ) q;

  return jsonb_build_object('totals', v_totals, 'by_arena', v_arena, 'by_handle', v_handle, 'by_day', v_day);
end;
$function$;

revoke all on function public.finance_summary() from public;
grant execute on function public.finance_summary() to authenticated;

/* ── the finance view carries paid and balance ────────────────── */

drop view if exists public.finance_dockets;
create view public.finance_dockets as
select
  r.reg_id,
  r.lead_name,
  r.college,
  r.participants,
  r.total_amount,
  r.payable_amount,
  public.docket_paid_amount(r.reg_id) as paid_amount,
  public.docket_balance(r.reg_id) as balance,
  r.status,
  r.paid_at,
  r.razorpay_payment_id,
  r.created_at
from public.registrations r
where public.has_role(array['super_admin', 'president', 'vice_president', 'finance']);
