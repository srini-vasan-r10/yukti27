-- YUKTI '27 — void a docket instead of deleting it, and log every export
--
-- The committee asked for a delete button. A docket carries money and an audit
-- trail, so nothing is ever removed: the row is voided. It leaves every working
-- list, the pass stops working at the gate, and the row keeps who voided it,
-- when, and why. The finance export still carries it, marked Voided, so the
-- money reconciles.
--
-- Both the void and every CSV export write a line to public.console_audit, which
-- only the committee can read.

/* ── 1. the void record on the docket ────────────────────────── */

alter table public.registrations
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by text,
  add column if not exists voided_by_name text,
  add column if not exists void_reason text;

comment on column public.registrations.voided_at is
  'When the committee voided this docket. A voided docket is out of every working list and its pass no longer opens the gate.';
comment on column public.registrations.voided_by is
  'The committee login that voided it, taken from the JWT.';

create index if not exists registrations_voided_idx
  on public.registrations (voided_at)
  where voided_at is not null;

/* ── 2. the console list carries the new columns ─────────────── */

-- The view is built from the table's column list at creation time, so it is
-- rebuilt here to pick up the four void columns. Same money split as before:
-- the amounts are only there for public.can_read_finance(). It is dropped and
-- recreated rather than replaced: a new column lands in the middle of the list,
-- and a replace would read that as renaming every column after it.
drop view if exists public.console_dockets;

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

  execute 'create view public.console_dockets as select ' || cols
          || ', (select count(*) from public.registrations f'
          || ' where coalesce(f.root_reg_id, f.reg_id) = coalesce(r.root_reg_id, r.reg_id)) as family_size'
          || ' from public.registrations r where public.is_console_member()';
end
$build$;

grant select on public.console_dockets to authenticated;

/* ── 3. a voided docket is not a paid docket ─────────────────── */

-- One change, and every reader follows it: the pass payload stops listing the
-- arenas as paid, and the gate's allow/deny check reads this same function, so a
-- voided pass is refused as unpaid instead of opening the door.
create or replace function public.docket_is_paid(p_status text, p_paid_at timestamptz)
returns boolean
language sql
immutable
as $function$
  select coalesce(p_status, '') <> 'Voided'
     and (coalesce(p_status, '') = 'Payment Verified & Confirmed' or p_paid_at is not null);
$function$;

grant execute on function public.docket_is_paid(text, timestamptz) to anon, authenticated;

/* ── 4. the audit line ───────────────────────────────────────── */

create table if not exists public.console_audit (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor_email text not null,
  actor_name text,
  actor_role text,
  action text not null,
  target text,
  detail jsonb not null default '{}'::jsonb
);

comment on table public.console_audit is
  'One line per console action that changes or takes data out: a voided docket, an exported CSV. Written only by the functions below.';

create index if not exists console_audit_at_idx on public.console_audit (at desc);
create index if not exists console_audit_action_idx on public.console_audit (action, at desc);

alter table public.console_audit enable row level security;

drop policy if exists console_audit_read on public.console_audit;
-- The same people who can open the Audit tab: the officers and the money
-- roles. Written out here rather than through a helper, because the role list
-- is the thing being decided and it should read as one line.
create policy console_audit_read on public.console_audit
  for select to authenticated
  using (exists (
    select 1
      from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and r.role in ('super_admin', 'president', 'vice_president', 'treasurer', 'joint_treasurer')
  ));

grant select on public.console_audit to authenticated;

/* ── 5. void one docket ──────────────────────────────────────── */

create or replace function public.void_docket(p_reg_id text, p_reason text, p_actor_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role  text;
  v_row   public.registrations;
begin
  select r.role into v_role
    from public.roles r
   where lower(r.email) = v_email
     and r.is_active
     and r.role in ('super_admin', 'treasurer')
   limit 1;
  if v_role is null then
    raise exception 'only the super admin or the treasurer can void a docket';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say why the docket is being voided';
  end if;

  select * into v_row from public.registrations where reg_id = p_reg_id for update;
  if not found then
    raise exception 'no such docket';
  end if;
  if coalesce(v_row.status, '') = 'Voided' then
    raise exception 'that docket is already void';
  end if;

  update public.registrations
     set status = 'Voided',
         voided_at = now(),
         voided_by = v_email,
         voided_by_name = nullif(trim(coalesce(p_actor_name, '')), ''),
         void_reason = trim(p_reason)
   where reg_id = p_reg_id;

  insert into public.console_audit (actor_email, actor_name, actor_role, action, target, detail)
  values (
    v_email,
    nullif(trim(coalesce(p_actor_name, '')), ''),
    v_role,
    'void_docket',
    p_reg_id,
    jsonb_build_object(
      'code', v_row.payment_code,
      'delegate', v_row.lead_name,
      'email', v_row.email,
      'amount', coalesce(v_row.payable_amount, v_row.total_amount, 0),
      'status_before', v_row.status,
      'checked_in_at', v_row.checked_in_at,
      'reason', trim(p_reason)
    )
  );

  return jsonb_build_object('reg_id', p_reg_id, 'code', v_row.payment_code, 'status', 'Voided');
end;
$function$;

revoke all on function public.void_docket(text, text, text) from public;
grant execute on function public.void_docket(text, text, text) to authenticated;

/* ── 6. log a download ──────────────────────────────────────── */

-- The file itself is built in the browser and saved to the phone; nothing is
-- stored on a server and nothing gets a public link. This only records that the
-- export happened, who took it, and how many rows left the building.
create or replace function public.log_console_export(
  p_kind text,
  p_rows integer,
  p_detail jsonb default '{}'::jsonb,
  p_actor_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role  text;
begin
  select r.role into v_role
    from public.roles r
   where lower(r.email) = v_email
     and r.is_active
     and r.role in ('super_admin', 'treasurer')
   limit 1;
  if v_role is null then
    raise exception 'only the super admin or the treasurer can export';
  end if;
  if coalesce(p_kind, '') not in ('entries', 'finance') then
    raise exception 'unknown export kind';
  end if;

  insert into public.console_audit (actor_email, actor_name, actor_role, action, target, detail)
  values (
    v_email,
    nullif(trim(coalesce(p_actor_name, '')), ''),
    v_role,
    'export_' || p_kind,
    null,
    coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('rows', coalesce(p_rows, 0))
  );

  return jsonb_build_object('logged', true, 'kind', p_kind, 'rows', coalesce(p_rows, 0));
end;
$function$;

revoke all on function public.log_console_export(text, integer, jsonb, text) from public;
grant execute on function public.log_console_export(text, integer, jsonb, text) to authenticated;
