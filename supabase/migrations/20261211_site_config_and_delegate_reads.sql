-- YUKTI '27 — runtime site config and the delegate's own docket
--
-- 1. public.site_config holds values the site reads at boot. The admin console
--    path lives here so the public bundle never carries it: the browser asks for
--    it once on load and compares the current URL against the answer. Changing
--    the path is a single UPDATE, no redeploy, and it survives every deploy.
--
-- 2. A signed-in delegate can read the registrations and line items that belong
--    to their own email address, and nothing else. Before this, the publishable
--    key could read nothing at all, so a delegate who came back in a new session
--    had no way to see the docket they had already booked.

/* ── site config ─────────────────────────────────────────────── */

create table if not exists public.site_config (
  key         text primary key,
  value       text not null,
  updated_at  timestamptz not null default now()
);

alter table public.site_config enable row level security;

-- No direct table access for anyone. Reads go through the function below, which
-- hands back one named value and nothing else.
revoke all on public.site_config from anon, authenticated;

create or replace function public.get_config(config_key text)
returns text
language sql
security definer
set search_path = public
stable
as $$
  select value from public.site_config where key = config_key;
$$;

revoke all on function public.get_config(text) from public;
grant execute on function public.get_config(text) to anon, authenticated;

-- The console path. Change this single row to move the console.
insert into public.site_config (key, value)
values ('admin_console_path', '/yk27-admin-6d4f21c9')
on conflict (key) do nothing;

/* ── a delegate reads their own docket ───────────────────────── */

-- registrations carries the delegate's email in the column the form submits.
-- Matching is on the JWT's email, lowercased, so an account can only ever reach
-- rows written with its own address.
drop policy if exists delegate_reads_own_registration on public.registrations;
create policy delegate_reads_own_registration
  on public.registrations
  for select
  to authenticated
  using (
    lower(coalesce(email, '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

drop policy if exists delegate_reads_own_items on public.registration_items;
create policy delegate_reads_own_items
  on public.registration_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.registrations r
      where r.reg_id = registration_items.reg_id
        and lower(coalesce(r.email, '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );
