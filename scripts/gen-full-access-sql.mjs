// Turns src/config/fullAccess.json into the SQL that seeds public.full_access.
// One source of truth: the JSON. Run this after editing it, then apply the file.
import fs from 'node:fs'
const list = JSON.parse(fs.readFileSync('src/config/fullAccess.json', 'utf8')).fullAccess || []
const rows = list
  .map((e) => `  ('${String(e.email).trim().toLowerCase()}', ${e.name ? `'${String(e.name).replace(/'/g, "''")}'` : 'null'}, ${e.note ? `'${String(e.note).replace(/'/g, "''")}'` : 'null'})`)
  .join(',\n')
const sql = `-- YUKTI '27 — generated from src/config/fullAccess.json. Do not edit by hand.
-- Every account here may work any counter on either host.
create table if not exists public.full_access (
  email    text primary key,
  name     text,
  note     text,
  added_at timestamptz not null default now()
);

alter table public.full_access enable row level security;

revoke all on public.full_access from anon;
grant select on public.full_access to authenticated;

delete from public.full_access where true;
insert into public.full_access (email, name, note) values
${rows || '  (null, null, null)'}
on conflict (email) do update set name = excluded.name, note = excluded.note;

create or replace function public.has_full_access()
returns boolean
language sql
stable
security definer
set search_path = 'public'
as $function$
  select exists (
    select 1 from public.full_access f
     where lower(f.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$function$;

revoke all on function public.has_full_access() from public;
grant execute on function public.has_full_access() to authenticated;

-- A listed account works the desk and the payment queue whatever its role row says.
create or replace function public.is_volunteer()
returns boolean
language sql
stable
security definer
set search_path = 'public'
as $function$
  select public.has_full_access() or exists (
    select 1 from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and r.role in ('volunteer', 'super_admin', 'treasurer', 'joint_treasurer')
  );
$function$;

revoke all on function public.is_volunteer() from public;
grant execute on function public.is_volunteer() to authenticated;

create or replace function public.is_verifier()
returns boolean
language sql
stable
security definer
set search_path = 'public'
as $function$
  select public.has_full_access() or exists (
    select 1 from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and r.role in ('verifier', 'super_admin', 'treasurer', 'joint_treasurer')
  );
$function$;

revoke all on function public.is_verifier() from public;
grant execute on function public.is_verifier() to authenticated;
`
fs.writeFileSync('supabase/migrations/20261222m_full_access.sql', sql)
console.log('wrote supabase/migrations/20261222m_full_access.sql with', list.length, 'entries')
