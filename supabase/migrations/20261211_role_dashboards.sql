-- YUKTI '27 — role dashboards for the committee console.
--
-- Five (six) logins, one dashboard each:
--   super_admin, president, vice_president  -> full overview of every team
--   finance                                 -> money in / money out / balance
--   operations                              -> delegate passes, check-in, venue counts, volunteers
--   events                                  -> per-arena registrations, team lists, dues, round status
--
-- Row level security is the boundary: each role can only read the shape its
-- dashboard shows. Reads that must hide columns go through views whose WHERE
-- clause re-checks the caller's role, so a tampered client cannot widen them.

/* ── role helper ─────────────────────────────────────────────── */

create or replace function public.has_role(p_roles text[])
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
      and r.role = any (p_roles)
  );
$$;

grant execute on function public.has_role(text[]) to authenticated;

/* ── new tables ──────────────────────────────────────────────── */

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null default current_date,
  head text not null,
  payee text,
  amount numeric(10, 2) not null check (amount > 0),
  note text,
  recorded_by text,
  created_at timestamptz not null default now()
);

create table if not exists public.check_ins (
  id uuid primary key default gen_random_uuid(),
  reg_id text not null references public.registrations (reg_id) on delete cascade,
  person_name text not null,
  arena_id text,
  checked_in_at timestamptz not null default now(),
  checked_in_by text,
  unique (reg_id, person_name, arena_id)
);

create table if not exists public.arena_rounds (
  event_id text primary key,
  event_title text,
  round_no integer not null default 1,
  status text not null default 'Open',
  updated_at timestamptz not null default now()
);

create table if not exists public.volunteers (
  id uuid primary key default gen_random_uuid(),
  arena_id text,
  volunteer_name text not null,
  duty text,
  slot text,
  created_at timestamptz not null default now()
);

alter table public.expenses enable row level security;
alter table public.check_ins enable row level security;
alter table public.arena_rounds enable row level security;
alter table public.volunteers enable row level security;

/* ── base tables: full read for the top three only ───────────── */

drop policy if exists registrations_console_select on public.registrations;
create policy registrations_top_select on public.registrations
  for select to authenticated
  using (public.has_role(array['super_admin', 'president', 'vice_president']));

drop policy if exists registration_items_console_select on public.registration_items;
create policy registration_items_top_select on public.registration_items
  for select to authenticated
  using (public.has_role(array['super_admin', 'president', 'vice_president']));

/* ── expenses: finance writes, the top three read ────────────── */

drop policy if exists expenses_finance_select on public.expenses;
create policy expenses_finance_select on public.expenses
  for select to authenticated
  using (public.has_role(array['super_admin', 'president', 'vice_president', 'finance']));

drop policy if exists expenses_finance_write on public.expenses;
create policy expenses_finance_write on public.expenses
  for all to authenticated
  using (public.has_role(array['super_admin', 'finance']))
  with check (public.has_role(array['super_admin', 'finance']));

/* ── check-ins: operations writes, no money anywhere ─────────── */

drop policy if exists check_ins_ops_all on public.check_ins;
create policy check_ins_ops_all on public.check_ins
  for all to authenticated
  using (public.has_role(array['super_admin', 'president', 'vice_president', 'operations']))
  with check (public.has_role(array['super_admin', 'president', 'vice_president', 'operations']));

/* ── arena rounds: events writes, everyone but finance reads ─── */

drop policy if exists arena_rounds_read on public.arena_rounds;
create policy arena_rounds_read on public.arena_rounds
  for select to authenticated
  using (public.has_role(array['super_admin', 'president', 'vice_president', 'operations', 'events']));

drop policy if exists arena_rounds_write on public.arena_rounds;
create policy arena_rounds_write on public.arena_rounds
  for all to authenticated
  using (public.has_role(array['super_admin', 'events']))
  with check (public.has_role(array['super_admin', 'events']));

/* ── volunteers: operations owns the allotment ───────────────── */

drop policy if exists volunteers_read on public.volunteers;
create policy volunteers_read on public.volunteers
  for select to authenticated
  using (public.has_role(array['super_admin', 'president', 'vice_president', 'operations']));

drop policy if exists volunteers_write on public.volunteers;
create policy volunteers_write on public.volunteers
  for all to authenticated
  using (public.has_role(array['super_admin', 'operations']))
  with check (public.has_role(array['super_admin', 'operations']));

/* ── column-shaped views, one per role ──────────────────────── */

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
where public.has_role(array['super_admin', 'president', 'vice_president', 'finance']);

create or replace view public.ops_dockets as
select
  r.reg_id,
  r.lead_name,
  r.phone,
  r.college,
  r.participants,
  r.status,
  r.event_count,
  r.created_at
from public.registrations r
where public.has_role(array['super_admin', 'president', 'vice_president', 'operations']);

create or replace view public.events_rosters as
select
  i.reg_id,
  i.event_id,
  i.event_title,
  i.quantity,
  i.team_members,
  r.status,
  r.college,
  r.created_at
from public.registration_items i
join public.registrations r on r.reg_id = i.reg_id
where public.has_role(array['super_admin', 'president', 'vice_president', 'events']);

grant select on public.finance_dockets to authenticated;
grant select on public.ops_dockets to authenticated;
grant select on public.events_rosters to authenticated;

/* ── writes through role-checked functions ──────────────────── */

create or replace function public.mark_check_in(p_reg_id text, p_person text, p_arena text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role(array['super_admin', 'president', 'vice_president', 'operations']) then
    raise exception 'not allowed';
  end if;
  insert into public.check_ins (reg_id, person_name, arena_id, checked_in_by)
  values (p_reg_id, p_person, p_arena, auth.jwt() ->> 'email')
  on conflict (reg_id, person_name, arena_id) do nothing;
end;
$$;

create or replace function public.record_expense(p_head text, p_amount numeric, p_payee text default null,
                                                 p_note text default null, p_spent_on date default current_date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if not public.has_role(array['super_admin', 'finance']) then
    raise exception 'not allowed';
  end if;
  insert into public.expenses (spent_on, head, payee, amount, note, recorded_by)
  values (coalesce(p_spent_on, current_date), p_head, p_payee, p_amount, p_note, auth.jwt() ->> 'email')
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.set_arena_round(p_event_id text, p_event_title text, p_round integer, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role(array['super_admin', 'events']) then
    raise exception 'not allowed';
  end if;
  insert into public.arena_rounds (event_id, event_title, round_no, status, updated_at)
  values (p_event_id, p_event_title, p_round, p_status, now())
  on conflict (event_id) do update
    set round_no = excluded.round_no,
        status = excluded.status,
        event_title = coalesce(excluded.event_title, public.arena_rounds.event_title),
        updated_at = now();
end;
$$;

create or replace function public.assign_volunteer(p_arena_id text, p_name text, p_duty text default null, p_slot text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if not public.has_role(array['super_admin', 'operations']) then
    raise exception 'not allowed';
  end if;
  insert into public.volunteers (arena_id, volunteer_name, duty, slot)
  values (p_arena_id, p_name, p_duty, p_slot)
  returning id into new_id;
  return new_id;
end;
$$;

grant execute on function public.mark_check_in(text, text, text) to authenticated;
grant execute on function public.record_expense(text, numeric, text, text, date) to authenticated;
grant execute on function public.set_arena_round(text, text, integer, text) to authenticated;
grant execute on function public.assign_volunteer(text, text, text, text) to authenticated;
