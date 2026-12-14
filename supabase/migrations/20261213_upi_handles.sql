-- YUKTI '27 — several UPI handles, each owning a list of arenas
--
-- The committee members collect for their own events, so a payment can land in
-- any of their accounts. A handle owns many arenas and an arena can be claimed
-- by one handle; a registration records the handle it was paid to, so the
-- console can total per handle and the sheet can say who received the money.
-- Everything here is editable from the console: these handles are temporary.

create table if not exists public.upi_handles (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  member_name text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists upi_handles_handle_idx on public.upi_handles (lower(handle));
create unique index if not exists upi_handles_one_default_idx on public.upi_handles ((is_default)) where is_default;

create table if not exists public.upi_handle_arenas (
  handle_id uuid not null references public.upi_handles (id) on delete cascade,
  event_id text not null,
  primary key (handle_id, event_id)
);

alter table public.registrations
  add column if not exists paid_to_handle text,
  add column if not exists paid_to_member text;

alter table public.upi_handles enable row level security;
alter table public.upi_handle_arenas enable row level security;

/* ── the committee reads and edits them from the console ──────── */

drop policy if exists upi_handles_console on public.upi_handles;
create policy upi_handles_console on public.upi_handles
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

drop policy if exists upi_handle_arenas_console on public.upi_handle_arenas;
create policy upi_handle_arenas_console on public.upi_handle_arenas
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

/* ── the delegate's page asks which handle to pay ─────────────── */

create or replace function public.upi_handle_for_events(p_event_ids text[])
returns jsonb
language sql
security definer
set search_path = 'public'
stable
as $function$
  with claimed as (
    select h.handle, h.member_name
      from public.upi_handles h
      join public.upi_handle_arenas a on a.handle_id = h.id
     where h.is_active
       and a.event_id = any (coalesce(p_event_ids, '{}'::text[]))
     limit 1
  ), fallback as (
    select h.handle, h.member_name
      from public.upi_handles h
     where h.is_active
     order by h.is_default desc, h.created_at asc
     limit 1
  )
  select to_jsonb(t) from (select * from claimed union all select * from fallback) t limit 1;
$function$;

grant execute on function public.upi_handle_for_events(text[]) to anon, authenticated;

/* ── per-handle totals, for telling each member what they took ── */

create or replace function public.upi_handle_totals()
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok boolean;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active and r.role in ('super_admin','finance')
  ) into v_ok;
  if not v_ok then raise exception 'only the treasurer and the super admin see the money'; end if;

  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.collected desc)
      from (
        select coalesce(r.paid_to_handle, 'unassigned') as handle,
               coalesce(r.paid_to_member, '') as member,
               count(*) as dockets,
               sum(r.payable_amount) filter (where r.status = 'Payment Verified & Confirmed') as collected,
               sum(r.payable_amount) filter (where r.status <> 'Payment Verified & Confirmed') as outstanding
          from public.registrations r
         group by 1, 2
      ) t
  ), '[]'::jsonb);
end;
$function$;

revoke all on function public.upi_handle_totals() from public;
grant execute on function public.upi_handle_totals() to authenticated;

-- The committee's collection QR becomes the default row.
insert into public.upi_handles (handle, member_name, is_default, is_active)
select '20261214000042-qrp@cbin', 'YUKTI 27 TSM', true, true
where not exists (select 1 from public.upi_handles);
