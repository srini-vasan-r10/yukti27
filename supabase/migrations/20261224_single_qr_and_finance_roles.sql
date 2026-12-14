-- YUKTI '27 — one collection QR, and money for the treasurer alone
--
-- Two decisions from the committee, both enforced here.
--
-- 1. There is one collection QR and that is enough. The pool of personal
--    handles is gone: no per-handle caps, no rolling 24-hour window, no "the
--    handle that still has room". A delegate always pays into the committee's
--    bank-issued QR (20261214000042-qrp@cbin) and the docket records it.
--
-- 2. Money is for three people: the treasurer, the joint treasurer and the
--    super admin. The finance team does not get separate members appointed, so
--    the old 'finance' role is retired and every money view, report and total
--    asks public.can_read_finance(). A committee member or a volunteer who is
--    signed in still cannot read collection totals.

/* ══ 1. the roles ═══════════════════════════════════════════════ */

-- 'finance' stays in the allowed list only so the retired rows below remain
-- valid rows; nothing checks for it any more.
alter table public.roles drop constraint if exists roles_role_check;
alter table public.roles add constraint roles_role_check check (
  role = any (array[
    'super_admin',
    'president',
    'vice_president',
    'events',
    'operations',
    'volunteer',
    'treasurer',
    'joint_treasurer',
    'finance'
  ])
);

create or replace function public.can_read_finance()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.roles r
    where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and r.is_active
      and r.role in ('super_admin', 'treasurer', 'joint_treasurer')
  );
$$;

revoke all on function public.can_read_finance() from public;
grant execute on function public.can_read_finance() to authenticated;

-- Nobody is appointed to the retired role. The committee names the treasurer
-- and the joint treasurer, and the super admin gives them those two roles; until
-- then these accounts hold no console role at all.
update public.roles set is_active = false where role = 'finance';

/* ══ 2. one collection handle ═══════════════════════════════════ */

drop table if exists public.upi_handle_arenas;

alter table public.upi_handles
  drop column if exists payment_cap,
  drop column if exists amount_cap;

drop function if exists public.upi_handle_usage();
drop function if exists public.upi_handle_for_events(text[]);
drop function if exists public.upi_handle_totals();
drop function if exists public.claim_upi_handle(text);

-- Exactly one row: the committee's final QR.
delete from public.upi_handles
 where lower(handle) <> lower('20261214000042-qrp@cbin');

insert into public.upi_handles (handle, member_name, label, is_active)
values ('20261214000042-qrp@cbin', 'YUKTI 27 TSM', 'Collection QR', true)
on conflict (lower(handle)) do update
  set member_name = excluded.member_name;

/* ── what the console shows: the handle, and whether it is on ─── */

create or replace function public.collection_upi_handle()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_row jsonb;
begin
  if not public.can_read_finance() then
    raise exception 'only the treasurer and the super admin see the collection handle';
  end if;

  select jsonb_build_object(
           'id', h.id,
           'handle', h.handle,
           'member_name', h.member_name,
           'label', h.label,
           'is_active', h.is_active,
           'updated_at', h.updated_at
         )
    into v_row
    from public.upi_handles h
   order by h.is_active desc, h.created_at asc
   limit 1;

  return coalesce(v_row, '{}'::jsonb);
end;
$function$;

revoke all on function public.collection_upi_handle() from public;
grant execute on function public.collection_upi_handle() to authenticated;

/* ── what the delegate's page asks: where do I pay? ──────────── */

-- Idempotent: a docket keeps the handle it was given, so a refresh never
-- changes the QR under a delegate who is halfway through paying.
create or replace function public.claim_upi_handle(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email  text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_reg    record;
  v_handle record;
begin
  select r.reg_id, r.email, r.paid_to_handle, r.paid_to_member
    into v_reg
    from public.registrations r
   where r.reg_id = p_reg_id;

  if not found then raise exception 'no such docket'; end if;
  if lower(coalesce(v_reg.email, '')) <> v_email and not public.is_console_member() then
    raise exception 'that is not your docket';
  end if;

  select h.handle, h.member_name
    into v_handle
    from public.upi_handles h
   where h.is_active
   order by h.created_at asc
   limit 1;

  if not found then
    raise exception 'the collection QR is switched off; tell the committee';
  end if;

  if coalesce(v_reg.paid_to_handle, '') <> lower(v_handle.handle)
     or coalesce(v_reg.paid_to_member, '') <> coalesce(v_handle.member_name, '') then
    update public.registrations
       set paid_to_handle = v_handle.handle,
           paid_to_member = v_handle.member_name,
           updated_at = now()
     where reg_id = p_reg_id;
  end if;

  return jsonb_build_object('handle', v_handle.handle, 'member_name', v_handle.member_name);
end;
$function$;

revoke all on function public.claim_upi_handle(text) from public;
grant execute on function public.claim_upi_handle(text) to authenticated;

/* ══ 3. money, for the treasurer and nobody else ════════════════ */

/* ── the finance summary ─────────────────────────────────────── */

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
  if not public.can_read_finance() then
    raise exception 'only the treasurer, the joint treasurer and the super admin read the money';
  end if;

  select jsonb_build_object(
           'collected', coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Verified & Confirmed'), 0),
           'pending', coalesce(sum(r.payable_amount) filter (where r.status in ('Payment Submitted', 'Pending Payment')), 0),
           'rejected', coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Rejected'), 0),
           'verified_count', count(*) filter (where r.status = 'Payment Verified & Confirmed'),
           'pending_count', count(*) filter (where r.status in ('Payment Submitted', 'Pending Payment')),
           'dockets', count(*)
         )
    into v_totals
    from public.registrations r;

  select coalesce(jsonb_agg(jsonb_build_object(
           'arena', q.arena,
           'collected', q.collected,
           'pending', q.pending
         ) order by q.collected desc, q.pending desc, q.arena), '[]'::jsonb)
    into v_arena
    from (
      select u.arena,
             coalesce(sum(u.collected), 0) as collected,
             coalesce(sum(u.pending), 0) as pending
        from (
          select coalesce(i.event_title, 'Unassigned') as arena,
                 sum(case when r.status = 'Payment Verified & Confirmed' then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end) as collected,
                 sum(case when r.status in ('Payment Submitted', 'Pending Payment') then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end) as pending
            from public.registration_items i
            join public.registrations r on r.reg_id = i.reg_id
           group by 1
          union all
          select coalesce(r.event_title, 'Unassigned') as arena,
                 sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end) as collected,
                 sum(case when r.status in ('Payment Submitted', 'Pending Payment') then r.payable_amount else 0 end) as pending
            from public.registrations r
           where not exists (select 1 from public.registration_items i where i.reg_id = r.reg_id)
           group by 1
        ) u
       group by 1
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'handle', q.handle,
           'member', q.member,
           'collected', q.collected,
           'pending', q.pending,
           'count', q.count
         ) order by q.collected desc, q.pending desc, q.handle), '[]'::jsonb)
    into v_handle
    from (
      select coalesce(nullif(r.paid_to_handle, ''), 'not assigned yet') as handle,
             coalesce(max(r.paid_to_member), '') as member,
             coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end), 0) as collected,
             coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment') then r.payable_amount else 0 end), 0) as pending,
             count(*) filter (where r.status = 'Payment Verified & Confirmed') as count
        from public.registrations r
       group by 1
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'day', q.day,
           'collected', q.collected,
           'pending', q.pending,
           'dockets', q.dockets
         ) order by q.day), '[]'::jsonb)
    into v_day
    from (
      select to_char(date_trunc('day', coalesce(r.verified_at, r.created_at)), 'YYYY-MM-DD') as day,
             coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end), 0) as collected,
             coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment') then r.payable_amount else 0 end), 0) as pending,
             count(*) as dockets
        from public.registrations r
       group by 1
    ) q;

  return jsonb_build_object('totals', v_totals, 'by_arena', v_arena, 'by_handle', v_handle, 'by_day', v_day);
end;
$function$;

revoke all on function public.finance_summary() from public;
grant execute on function public.finance_summary() to authenticated;

/* ── the audit: who approved what, amounts only for finance ──── */

create or replace function public.audit_summary(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_people jsonb;
  v_recent jsonb;
  v_money  boolean := public.can_read_finance();
begin
  if not public.is_console_member() then
    raise exception 'only the committee can read the audit';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'person', q.person,
           'regno', q.regno,
           'login', q.login,
           'approved', q.approved,
           'rejected', q.rejected,
           'amount', q.amount
         ) order by q.approved desc, q.person), '[]'::jsonb)
    into v_people
    from (
      select coalesce(nullif(r.reviewed_by_name, ''), r.verified_by, r.reviewed_by, 'unknown') as person,
             coalesce(r.reviewed_by_regno, '') as regno,
             coalesce(r.reviewed_by, '') as login,
             count(*) filter (where r.status = 'Payment Verified & Confirmed') as approved,
             count(*) filter (where r.status = 'Payment Rejected') as rejected,
             case when v_money
                  then coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Verified & Confirmed'), 0)
                  else null
             end as amount
        from public.registrations r
       where r.reviewed_at is not null
         and r.reviewed_at >= p_from
         and r.reviewed_at < p_to
       group by 1, 2, 3
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'reg_id', q.reg_id,
           'code', q.code,
           'delegate', q.delegate,
           'team', q.team,
           'arena', q.arena,
           'amount', q.amount,
           'status', q.status,
           'person', q.person,
           'regno', q.regno,
           'login', q.login,
           'note', q.note,
           'at', q.at
         ) order by q.at desc), '[]'::jsonb)
    into v_recent
    from (
      select r.reg_id,
             r.payment_code as code,
             r.lead_name as delegate,
             r.team_name as team,
             r.event_title as arena,
             case when v_money then r.payable_amount else null end as amount,
             r.status,
             coalesce(nullif(r.reviewed_by_name, ''), r.verified_by, r.reviewed_by, '') as person,
             coalesce(r.reviewed_by_regno, '') as regno,
             coalesce(r.reviewed_by, '') as login,
             coalesce(r.review_note, '') as note,
             r.reviewed_at as at
        from public.registrations r
       where r.reviewed_at is not null
         and r.reviewed_at >= p_from
         and r.reviewed_at < p_to
       order by r.reviewed_at desc
       limit 200
    ) q;

  return jsonb_build_object('people', v_people, 'recent', v_recent);
end;
$function$;

revoke all on function public.audit_summary(timestamptz, timestamptz) from public;
grant execute on function public.audit_summary(timestamptz, timestamptz) to authenticated;

/* ── the money-shaped view and table, where they exist ───────── */

-- The role-dashboard migration that created these never ran on the live
-- project, so both are touched only when they are actually there. On a database
-- that has them, the same three names apply.

do $guard$
begin
  if to_regclass('public.finance_dockets') is not null then
    execute $view$
      create or replace view public.finance_dockets as
      select
        r.reg_id,
        r.lead_name,
        r.college,
        r.participants,
        r.total_amount,
        r.payable_amount,
        r.status,
        r.paid_at,
        r.razorpay_payment_id,
        r.created_at
      from public.registrations r
      where public.can_read_finance()
    $view$;
    execute 'grant select on public.finance_dockets to authenticated';
  end if;

  if to_regclass('public.expenses') is not null then
    execute 'drop policy if exists expenses_finance_select on public.expenses';
    execute $p1$
      create policy expenses_finance_select on public.expenses
        for select to authenticated
        using (public.can_read_finance())
    $p1$;
    execute 'drop policy if exists expenses_finance_write on public.expenses';
    execute $p2$
      create policy expenses_finance_write on public.expenses
        for all to authenticated
        using (public.can_read_finance())
        with check (public.can_read_finance())
    $p2$;

    execute $fn$
      create or replace function public.record_expense(p_head text, p_amount numeric, p_payee text default null,
                                                       p_note text default null, p_spent_on date default current_date)
      returns uuid
      language plpgsql
      security definer
      set search_path = public
      as $body$
      declare
        new_id uuid;
      begin
        if not public.can_read_finance() then
          raise exception 'not allowed';
        end if;
        insert into public.expenses (spent_on, head, payee, amount, note, recorded_by)
        values (coalesce(p_spent_on, current_date), p_head, p_payee, p_amount, p_note, auth.jwt() ->> 'email')
        returning id into new_id;
        return new_id;
      end;
      $body$
    $fn$;
  end if;
end
$guard$;

/* ══ 4. the same three names in the payment desk ════════════════ */

create or replace function public.is_volunteer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and r.role in ('volunteer', 'super_admin', 'treasurer', 'joint_treasurer')
  );
$$;

revoke all on function public.is_volunteer() from public;
grant execute on function public.is_volunteer() to authenticated;

-- The superseded two-argument versions checked the retired 'finance' role.
drop function if exists public.verify_payment(text, text);
drop function if exists public.reject_payment(text, text);

create or replace function public.verify_payment(p_reg_id text, p_note text default null, p_name text default null, p_regno text default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_path  text;
  v_ok    boolean;
  v_at    timestamptz := now();
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
  v_regno text := nullif(trim(coalesce(p_regno, '')), '');
  v_who   text;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin', 'treasurer', 'joint_treasurer', 'volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only a volunteer, a treasurer or the super admin can verify a payment'; end if;

  if exists (select 1 from public.roles r where lower(r.email) = v_email and r.role = 'volunteer')
     and v_name is null then
    raise exception 'put your name in before approving';
  end if;

  v_who := coalesce(v_name || case when v_regno is null then '' else ' (' || v_regno || ')' end, v_email);

  select payment_proof_path into v_path from public.registrations where reg_id = p_reg_id;

  update public.registrations
     set status = 'Payment Verified & Confirmed',
         paid_at = coalesce(paid_at, v_at),
         verified_by = v_who,
         verified_at = v_at,
         reviewed_by = v_email,
         reviewed_by_name = v_name,
         reviewed_by_regno = v_regno,
         reviewed_at = v_at,
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         payment_proof_path = null,
         updated_at = v_at
   where reg_id = p_reg_id;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id,
                            'status', 'Payment Verified & Confirmed',
                            'verified_by', v_who, 'verified_at', v_at,
                            'proof_path', v_path);
end;
$function$;

create or replace function public.reject_payment(p_reg_id text, p_reason text, p_name text default null, p_regno text default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_rows  integer;
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
  v_regno text := nullif(trim(coalesce(p_regno, '')), '');
  v_who   text;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can reject a payment';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say what is wrong before rejecting';
  end if;
  if exists (select 1 from public.roles r where lower(r.email) = v_email and r.role = 'volunteer')
     and v_name is null then
    raise exception 'put your name in before rejecting';
  end if;

  v_who := coalesce(v_name || case when v_regno is null then '' else ' (' || v_regno || ')' end, v_email);

  update public.registrations
     set status = 'Payment Rejected',
         rejected_by = v_who,
         rejected_at = now(),
         reject_reason = trim(p_reason),
         reviewed_by = v_email,
         reviewed_by_name = v_name,
         reviewed_by_regno = v_regno,
         reviewed_at = now(),
         review_note = trim(p_reason),
         updated_at = now()
   where reg_id = p_reg_id
     and status = 'Payment Submitted';

  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'that docket is not waiting for a check'; end if;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'status', 'Payment Rejected', 'rejected_by', v_who);
end;
$function$;

revoke all on function public.verify_payment(text, text, text, text) from public;
grant execute on function public.verify_payment(text, text, text, text) to authenticated;
revoke all on function public.reject_payment(text, text, text, text) from public;
grant execute on function public.reject_payment(text, text, text, text) to authenticated;

/* ── passes: same three names instead of the retired role ────── */

create or replace function public.issue_pass(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
  v_code  text;
  v_try   integer := 0;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','treasurer','joint_treasurer','events','operations','volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts and volunteers can issue a pass'; end if;

  select payment_code into v_code from public.registrations where reg_id = p_reg_id;
  if v_code is null or v_code = '' then
    loop
      v_try := v_try + 1;
      v_code := 'YKT-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
      begin
        update public.registrations set payment_code = v_code, updated_at = now() where reg_id = p_reg_id;
        exit;
      exception when unique_violation then
        if v_try > 8 then raise; end if;
      end;
    end loop;
  end if;

  update public.registrations
     set pass_issued_at = coalesce(pass_issued_at, now()),
         updated_at = now()
   where reg_id = p_reg_id;

  return (
    select jsonb_build_object(
             'reg_id', r.reg_id, 'code', r.payment_code, 'name', r.lead_name,
             'email', r.email, 'team_name', r.team_name, 'verified', r.status = 'Payment Verified & Confirmed',
             'issued_at', r.pass_issued_at, 'participants', r.participants, 'amount', r.payable_amount,
             'arenas', coalesce((
               select jsonb_agg(jsonb_build_object('title', i.event_title, 'members', i.team_members) order by i.event_title)
                 from public.registration_items i where i.reg_id = r.reg_id), '[]'::jsonb))
      from public.registrations r where r.reg_id = p_reg_id
  );
end;
$function$;

create or replace function public.claim_pass_send(p_reg_id text, p_to text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
  v_rows  integer;
  v_sent  timestamptz;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','treasurer','joint_treasurer','events','operations','volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts and volunteers can send a pass'; end if;

  update public.registrations
     set pass_sent_at = now(),
         pass_sent_to = trim(coalesce(p_to, email, '')),
         pass_issued_at = coalesce(pass_issued_at, now()),
         updated_at = now()
   where reg_id = p_reg_id
     and pass_sent_at is null
  returning pass_sent_at into v_sent;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('sent', false, 'already', true, 'reg_id', p_reg_id);
  end if;
  return jsonb_build_object('sent', true, 'already', false, 'reg_id', p_reg_id, 'sent_at', v_sent);
end;
$function$;
