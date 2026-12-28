-- YUKTI '27 — several collection handles, rotated in a fixed order
--
-- He described it on a voice note (2026-12-28): the money should not all land in
-- one account. Four handles, in this order:
--
--   1. Kishore (treasurer)       2. Manikandan (joint treasurer)
--   3. Srinivasan (his own)      4. YUKTI's own handle
--
-- A handle takes 15 dockets or ₹1,00,000, whichever comes first, and then the
-- next one in the list takes the new dockets. Every docket still carries the
-- payee name, its exact amount and its reference number in the UPI note and tr,
-- so a payment can be matched against the account it landed in.
--
-- Two switches, not one. is_active is "this slot is part of the rotation";
-- is_verified is "a real payment has landed on this UPI ID". A docket only ever
-- goes to a handle that is both. That is why Kishore's Central Bank merchant VPA
-- sits in slot 1 with is_verified = false: it failed a real payment test on
-- 2026-12-28 and was replaced, so no delegate is sent to it until somebody
-- proves it takes money.
--
-- Nothing here rewrites history: paid_to_handle is the record of where a
-- delegate was told to send money. The one exception is a handle that has been
-- switched off or was never verified — a docket still sitting on one of those is
-- moved to the handle that works today, because otherwise that delegate cannot
-- pay at all.

/* ══ 1. the columns the hierarchy needs ═══════════════════════ */

alter table public.upi_handles
  add column if not exists holder text,
  add column if not exists sort_order int,
  add column if not exists is_verified boolean not null default false,
  add column if not exists payment_cap int not null default 15,
  add column if not exists amount_cap numeric(12,2) not null default 100000;

-- An empty slot is a row with no UPI ID yet, so the column has to allow null.
alter table public.upi_handles alter column handle drop not null;

create unique index if not exists upi_handles_sort_order_idx
  on public.upi_handles (sort_order) where sort_order is not null;

alter table public.registrations
  add column if not exists handle_stamped_at timestamptz;

-- Dockets stamped before this column existed: the moment they were created is
-- the closest honest answer to when the handle was handed to them.
update public.registrations
   set handle_stamped_at = coalesce(updated_at, created_at)
 where coalesce(paid_to_handle, '') <> ''
   and handle_stamped_at is null;

/* ══ 2. where the rotation stands ════════════════════════════ */

create table if not exists public.upi_rotation (
  id int primary key,
  current_handle_id uuid references public.upi_handles(id) on delete set null,
  round_started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint upi_rotation_single_row check (id = 1)
);

insert into public.upi_rotation (id) values (1) on conflict (id) do nothing;

alter table public.upi_rotation enable row level security;
-- No policies: only the security-definer functions below read or write it.

/* ══ 3. the four slots ═══════════════════════════════════════ */

-- Slot 1 — Kishore, the treasurer. The Central Bank merchant VPA the site used
-- until 2026-12-28. Unverified: it does not resolve on the UPI network.
insert into public.upi_handles (handle, holder, member_name, label, sort_order, is_active, is_verified)
values ('20261214000042-qrp@cbin', 'Kishore', 'YUKTI 27 TSM', 'Central Bank merchant QR', 1, true, false)
on conflict (lower(handle)) do update
  set holder = excluded.holder,
      sort_order = excluded.sort_order,
      label = excluded.label,
      updated_at = now();

-- Slot 2 — Manikandan, the joint treasurer.
insert into public.upi_handles (handle, holder, member_name, label, sort_order, is_active, is_verified)
values ('mani28052002@okicici', 'Manikandan', 'YUKTI 27 TSM', 'Joint treasurer''s UPI', 2, true, false)
on conflict (lower(handle)) do update
  set holder = excluded.holder,
      sort_order = excluded.sort_order,
      label = excluded.label,
      updated_at = now();

-- Slot 3 — his own handle. This is the one a real payment has landed on, so it
-- is the one the site uses while the first two are unproved.
update public.upi_handles
   set holder = 'Srinivasan R',
       sort_order = 3,
       is_active = true,
       is_verified = true,
       updated_at = now()
 where lower(handle) = lower('8056240086@ybl');

insert into public.upi_handles (handle, holder, member_name, label, sort_order, is_active, is_verified)
select '8056240086@ybl', 'Srinivasan R', 'YUKTI 27 TSM', 'Collection QR', 3, true, true
 where not exists (select 1 from public.upi_handles where lower(handle) = lower('8056240086@ybl'));

-- Slot 4 — YUKTI's own handle. Empty until he supplies it.
insert into public.upi_handles (handle, holder, member_name, label, sort_order, is_active, is_verified)
select null, 'YUKTI', 'YUKTI 27 TSM', 'YUKTI''s own UPI', 4, true, false
 where not exists (select 1 from public.upi_handles where sort_order = 4);

-- The rotation starts on the one handle that has taken a real payment.
insert into public.upi_rotation (id, current_handle_id, round_started_at)
select 1, h.id, now()
  from public.upi_handles h
 where h.handle = '8056240086@ybl'
on conflict (id) do nothing;

/* ══ 4. how much a handle has taken this round ═══════════════ */

create or replace function public.upi_handle_window_usage(p_handle text, p_since timestamptz)
returns table (payments bigint, amount numeric)
language sql
stable
security definer
set search_path = public
as $function$
  select count(*),
         coalesce(sum(r.payable_amount), 0)
    from public.registrations r
   where lower(coalesce(r.paid_to_handle, '')) = lower(coalesce(p_handle, ''))
     and coalesce(r.status, '') <> 'Cancelled'
     and coalesce(r.handle_stamped_at, r.created_at) >= coalesce(p_since, 'epoch'::timestamptz);
$function$;

revoke all on function public.upi_handle_window_usage(text, timestamptz) from public;

/* ══ 5. who takes the next docket ════════════════════════════ */

create or replace function public.pick_collection_handle()
returns public.upi_handles
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_state public.upi_rotation%rowtype;
  v_cur   public.upi_handles%rowtype;
  v_next  public.upi_handles%rowtype;
  v_since timestamptz;
  v_pay   bigint;
  v_amt   numeric;
begin
  select * into v_state from public.upi_rotation where id = 1 for update;
  if not found then
    insert into public.upi_rotation (id) values (1) on conflict (id) do nothing;
    select * into v_state from public.upi_rotation where id = 1 for update;
  end if;

  v_since := coalesce(v_state.round_started_at, now());

  -- The handle the rotation stands on, if it is still one we may use.
  if v_state.current_handle_id is not null then
    select * into v_cur
      from public.upi_handles h
     where h.id = v_state.current_handle_id
       and h.handle is not null
       and h.is_active
       and h.is_verified;
  end if;

  -- Otherwise the first slot that can take money.
  if v_cur.id is null then
    select * into v_cur
      from public.upi_handles h
     where h.handle is not null and h.is_active and h.is_verified
     order by h.sort_order nulls last, h.created_at
     limit 1;
    if v_cur.id is null then
      raise exception 'no collection UPI handle is switched on; tell the committee';
    end if;
    update public.upi_rotation
       set current_handle_id = v_cur.id, round_started_at = now(), updated_at = now()
     where id = 1;
    v_since := now();
  end if;

  select u.payments, u.amount into v_pay, v_amt
    from public.upi_handle_window_usage(v_cur.handle, v_since) u;

  -- 15 dockets or ₹1,00,000, whichever comes first: the next slot takes over.
  if coalesce(v_pay, 0) >= coalesce(v_cur.payment_cap, 15)
     or coalesce(v_amt, 0) >= coalesce(v_cur.amount_cap, 100000) then

    select * into v_next
      from public.upi_handles h
     where h.handle is not null and h.is_active and h.is_verified
       and coalesce(h.sort_order, 2147483647) > coalesce(v_cur.sort_order, 2147483647)
     order by h.sort_order nulls last, h.created_at
     limit 1;

    -- End of the list: back to the first slot that can take money.
    if v_next.id is null then
      select * into v_next
        from public.upi_handles h
       where h.handle is not null and h.is_active and h.is_verified
       order by h.sort_order nulls last, h.created_at
       limit 1;
    end if;

    if v_next.id is not null and v_next.id <> v_cur.id then
      update public.upi_rotation
         set current_handle_id = v_next.id, round_started_at = now(), updated_at = now()
       where id = 1;
      v_cur := v_next;
    else
      -- Only one handle can take money. Start its count again rather than stop
      -- the site: a delegate must always be able to pay.
      update public.upi_rotation
         set round_started_at = now(), updated_at = now()
       where id = 1;
    end if;
  end if;

  return v_cur;
end;
$function$;

revoke all on function public.pick_collection_handle() from public;

/* ══ 6. what the delegate's page asks: where do I pay? ═══════ */

create or replace function public.claim_upi_handle(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_reg   record;
  v_h     public.upi_handles%rowtype;
begin
  select r.reg_id, r.email, r.paid_to_handle, r.paid_to_member
    into v_reg
    from public.registrations r
   where r.reg_id = p_reg_id;

  if not found then raise exception 'no such docket'; end if;
  if lower(coalesce(v_reg.email, '')) <> v_email and not public.is_console_member() then
    raise exception 'that is not your docket';
  end if;

  -- A docket keeps the handle it was stamped with, so a refresh never moves the
  -- QR under a delegate who is halfway through paying. A handle that is switched
  -- off or was never verified is the exception: the docket is moved to the one
  -- that works today.
  if coalesce(v_reg.paid_to_handle, '') <> '' then
    select * into v_h
      from public.upi_handles h
     where lower(h.handle) = lower(v_reg.paid_to_handle)
       and h.handle is not null
       and h.is_active
       and h.is_verified
     limit 1;
    if v_h.id is not null then
      return jsonb_build_object(
        'handle', v_h.handle,
        'member_name', coalesce(v_h.member_name, 'YUKTI 27 TSM'),
        'holder', v_h.holder,
        'same', true);
    end if;
  end if;

  v_h := public.pick_collection_handle();

  update public.registrations
     set paid_to_handle = v_h.handle,
         paid_to_member = coalesce(v_h.member_name, 'YUKTI 27 TSM'),
         handle_stamped_at = now(),
         updated_at = now()
   where reg_id = p_reg_id;

  return jsonb_build_object(
    'handle', v_h.handle,
    'member_name', coalesce(v_h.member_name, 'YUKTI 27 TSM'),
    'holder', v_h.holder,
    'same', false);
end;
$function$;

revoke all on function public.claim_upi_handle(text) from public;
grant execute on function public.claim_upi_handle(text) to authenticated;

/* ══ 7. the console: the slots, their load, and the report ═══ */

create or replace function public.collection_handles()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_state public.upi_rotation%rowtype;
  v_since timestamptz;
  v_slots jsonb;
begin
  if not public.can_read_finance() then
    raise exception 'only the treasurer, the joint treasurer and the super admin see the collection handles';
  end if;

  select * into v_state from public.upi_rotation where id = 1;
  v_since := coalesce(v_state.round_started_at, now());

  with usage as (
    select lower(coalesce(r.paid_to_handle, '')) as handle_key,
           count(*) filter (where coalesce(r.status, '') <> 'Cancelled') as assigned_count,
           coalesce(sum(r.payable_amount) filter (where coalesce(r.status, '') <> 'Cancelled'), 0) as assigned_amount,
           count(*) filter (where r.status = 'Payment Verified & Confirmed') as collected_count,
           coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Verified & Confirmed'), 0) as collected_amount,
           count(*) filter (where r.status in ('Payment Submitted', 'Pending Payment')) as pending_count,
           coalesce(sum(r.payable_amount) filter (where r.status in ('Payment Submitted', 'Pending Payment')), 0) as pending_amount,
           max(r.verified_at) as last_collected_at
      from public.registrations r
     group by 1
  ),
  stamped as (
    select lower(coalesce(r.paid_to_handle, '')) as handle_key,
           count(*) as payments,
           coalesce(sum(r.payable_amount), 0) as amount
      from public.registrations r
     where coalesce(r.status, '') <> 'Cancelled'
       and coalesce(r.handle_stamped_at, r.created_at) >= v_since
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', h.id,
           'sort_order', h.sort_order,
           'holder', h.holder,
           'handle', h.handle,
           'member_name', h.member_name,
           'label', h.label,
           'is_active', h.is_active,
           'is_verified', h.is_verified,
           'usable', (h.handle is not null and h.is_active and h.is_verified),
           'is_current', (h.id = v_state.current_handle_id),
           'payment_cap', h.payment_cap,
           'amount_cap', h.amount_cap,
           'window_payments', coalesce(w.payments, 0),
           'window_amount', coalesce(w.amount, 0),
           'assigned_count', coalesce(u.assigned_count, 0),
           'assigned_amount', coalesce(u.assigned_amount, 0),
           'collected_count', coalesce(u.collected_count, 0),
           'collected_amount', coalesce(u.collected_amount, 0),
           'pending_count', coalesce(u.pending_count, 0),
           'pending_amount', coalesce(u.pending_amount, 0),
           'last_collected_at', u.last_collected_at,
           'updated_at', h.updated_at
         ) order by h.sort_order nulls last, h.created_at), '[]'::jsonb)
    into v_slots
    from public.upi_handles h
    left join usage u on u.handle_key = lower(h.handle)
    left join stamped w on w.handle_key = lower(h.handle);

  return jsonb_build_object(
    'slots', v_slots,
    'current_handle_id', v_state.current_handle_id,
    'window_started_at', v_since,
    'usable_count', (select count(*) from public.upi_handles h
                      where h.handle is not null and h.is_active and h.is_verified),
    'missing_handles', (
      select coalesce(jsonb_agg(distinct r.paid_to_handle), '[]'::jsonb)
        from public.registrations r
       where coalesce(r.paid_to_handle, '') <> ''
         and not exists (select 1 from public.upi_handles h
                          where lower(h.handle) = lower(r.paid_to_handle))
    )
  );
end;
$function$;

revoke all on function public.collection_handles() from public;
grant execute on function public.collection_handles() to authenticated;

-- The old name the console used before the rotation. Kept so an open tab or a
-- cached bundle keeps working; it now answers with the slot the rotation is on.
create or replace function public.collection_upi_handle()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_state public.upi_rotation%rowtype;
  v_row   jsonb;
begin
  if not public.can_read_finance() then
    raise exception 'only the treasurer and the super admin see the collection handle';
  end if;

  select * into v_state from public.upi_rotation where id = 1;

  select jsonb_build_object(
           'id', h.id,
           'handle', h.handle,
           'member_name', h.member_name,
           'label', h.label,
           'holder', h.holder,
           'is_active', h.is_active,
           'is_verified', h.is_verified,
           'updated_at', h.updated_at)
    into v_row
    from public.upi_handles h
   where h.handle is not null and h.is_active and h.is_verified
   order by (h.id = v_state.current_handle_id) desc, h.sort_order nulls last, h.created_at
   limit 1;

  return coalesce(v_row, '{}'::jsonb);
end;
$function$;

revoke all on function public.collection_upi_handle() from public;
grant execute on function public.collection_upi_handle() to authenticated;

-- The per-account report: what each handle took, and every docket against it.
create or replace function public.collection_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_base    jsonb;
  v_dockets jsonb;
begin
  if not public.can_read_finance() then
    raise exception 'only the treasurer, the joint treasurer and the super admin read the collection report';
  end if;

  v_base := public.collection_handles();

  select coalesce(jsonb_agg(jsonb_build_object(
           'reg_id', r.reg_id,
           'handle', coalesce(r.paid_to_handle, ''),
           'lead_name', r.lead_name,
           'team_name', r.team_name,
           'amount', r.payable_amount,
           'status', r.status,
           'payment_code', r.payment_code,
           'verified_at', r.verified_at,
           'created_at', r.created_at,
           'has_proof', (r.payment_proof_path is not null)
         ) order by r.created_at desc), '[]'::jsonb)
    into v_dockets
    from public.registrations r
   where coalesce(r.paid_to_handle, '') <> ''
     and coalesce(r.status, '') <> 'Cancelled';

  return v_base || jsonb_build_object('dockets', v_dockets);
end;
$function$;

revoke all on function public.collection_report() from public;
grant execute on function public.collection_report() to authenticated;

-- Move the rotation by hand: the handle that died tonight, or a slot he wants
-- to bring forward. Resets that slot's count, exactly as an automatic move does.
create or replace function public.set_current_collection_handle(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_h public.upi_handles%rowtype;
begin
  if not public.can_read_finance() then
    raise exception 'only the treasurer, the joint treasurer and the super admin move the collection handle';
  end if;

  select * into v_h from public.upi_handles where id = p_id;
  if v_h.id is null then raise exception 'no such handle'; end if;
  if coalesce(v_h.handle, '') = '' then raise exception 'that slot has no UPI ID yet'; end if;
  if not v_h.is_verified then
    raise exception 'that handle has not been proved with a real payment; mark it verified first';
  end if;

  update public.upi_handles set is_active = true, updated_at = now() where id = p_id;
  update public.upi_rotation
     set current_handle_id = p_id, round_started_at = now(), updated_at = now()
   where id = 1;

  return jsonb_build_object('ok', true, 'handle', v_h.handle, 'holder', v_h.holder);
end;
$function$;

revoke all on function public.set_current_collection_handle(uuid) from public;
grant execute on function public.set_current_collection_handle(uuid) to authenticated;

/* ══ 8. the handles are finance's to read and write ══════════ */

drop policy if exists upi_handles_console on public.upi_handles;
drop policy if exists upi_handles_finance on public.upi_handles;

create policy upi_handles_finance on public.upi_handles
  for all to authenticated
  using (public.can_read_finance())
  with check (public.can_read_finance());

/* ══ 9. the console's docket view learns the new column ══════ */

do $build$
declare
  cols text;
begin
  select string_agg(
           case
             when c.column_name in (
               'payable_amount', 'total_amount', 'payment_method', 'transaction_ref',
               'utr', 'payment_code', 'payment_proof_path', 'payment_proof_uploaded_at',
               'paid_to_handle', 'paid_to_member', 'razorpay_order_id', 'razorpay_payment_id',
               'paid_at', 'verified_by', 'verified_at', 'reviewed_by', 'reviewed_by_name',
               'reviewed_by_regno', 'reviewed_at', 'review_note', 'rejected_by',
               'rejected_at', 'reject_reason'
             )
             then format('case when public.can_read_finance() then r.%I end as %I', c.column_name, c.column_name)
             else format('r.%I', c.column_name)
           end, ', ' order by c.ordinal_position)
    into cols
    from information_schema.columns c
   where c.table_schema = 'public'
     and c.table_name = 'registrations';

  -- A new column lands at the end of registrations, which changes the view's
  -- column order, and CREATE OR REPLACE VIEW refuses that. Rebuild it instead;
  -- nothing in the database depends on it.
  execute 'drop view if exists public.console_dockets';
  execute 'create view public.console_dockets as select ' || cols
          || ' from public.registrations r where public.is_console_member()';
end
$build$;

grant select on public.console_dockets to authenticated;
