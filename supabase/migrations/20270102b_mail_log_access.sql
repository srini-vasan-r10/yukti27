-- ====================================================================
-- YUKTI '27 — who may read the sent box.
--
-- The owner's rule (2 Jan 2027, 2:09 PM): the Sent mails section is for seven
-- people and nobody else — Naveen, Boumya, Rohith, Jahnvi, Akash, Swathi and
-- him. Everyone else with a console login must not see the tab, and must not
-- be able to read the list or a single mail through the functions either.
--
-- So the list lives in a table, not in the UI: the three read functions all
-- ask public.mail_log_caller(), and this migration narrows that answer to
-- "on this list, with an active console account". The console hides the tab
-- from everyone else, but the database is the thing that refuses.
--
-- The sign-in code rule does not change: a code body is still readable by the
-- super admin alone, inside a section the other six may open.
--
-- The seven, mapped from public.roles (one active account each; no name
-- matched twice and none was missing when this was written):
--   Naveen Raj          naveenraj_2513161@tsm.ac.in
--   Boumya              boumya@tsm.ac.in
--   Bala Rohith         balarohith_2513014@tsm.ac.in
--   Jahnvi Prajapati    jahnviprajapati@tsm.ac.in
--   Akash               akasha_2513005@tsm.ac.in
--   Swathi              swathi_2513127@tsm.ac.in
--   Srinivasan R        srinivasanr_2513116@tsm.ac.in  (super admin)
--
-- Safe to run twice. Run in the Supabase SQL editor (project ospfuodcoyybtdgxbhar).
-- ====================================================================

create table if not exists public.mail_log_access (
  email    text primary key,
  name     text,
  added_at timestamptz not null default now(),
  added_by text
);

comment on table public.mail_log_access is
  'The people allowed to read the console sent box. Kept in the database so the read functions can refuse, not only the UI.';

alter table public.mail_log_access enable row level security;
revoke all on public.mail_log_access from public, anon, authenticated;
grant all on public.mail_log_access to service_role;

insert into public.mail_log_access (email, name, added_by) values
  ('naveenraj_2513161@tsm.ac.in', 'Naveen Raj',       'owner, 2 Jan 2027'),
  ('boumya@tsm.ac.in',            'Boumya',           'owner, 2 Jan 2027'),
  ('balarohith_2513014@tsm.ac.in','Bala Rohith',      'owner, 2 Jan 2027'),
  ('jahnviprajapati@tsm.ac.in',   'Jahnvi Prajapati', 'owner, 2 Jan 2027'),
  ('akasha_2513005@tsm.ac.in',    'Akash',            'owner, 2 Jan 2027'),
  ('swathi_2513127@tsm.ac.in',    'Swathi',           'owner, 2 Jan 2027'),
  ('srinivasanr_2513116@tsm.ac.in','Srinivasan R',    'owner, 2 Jan 2027')
on conflict (email) do nothing;

-- The gate every read function already asks. `is_committee` keeps its name so
-- the functions do not have to change; it now means "may read the sent box".
create or replace function public.mail_log_caller()
returns table (email text, is_committee boolean, is_super_admin boolean)
language sql
stable
security definer
set search_path = public
as $function$
  with me as (
    select lower(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', '')) as email
  )
  select me.email,
         exists (
           select 1
             from public.mail_log_access a
             join public.roles r on lower(r.email) = lower(a.email) and r.is_active
            where lower(a.email) = me.email
         ),
         exists (
           select 1
             from public.mail_log_access a
             join public.roles r on lower(r.email) = lower(a.email) and r.is_active
            where lower(a.email) = me.email and r.role = 'super_admin'
         )
    from me;
$function$;

revoke all on function public.mail_log_caller() from public, anon;
grant execute on function public.mail_log_caller() to authenticated, service_role;

-- What the console asks before it shows the tab at all.
create or replace function public.mail_log_can_read()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select coalesce((select is_committee from public.mail_log_caller()), false);
$function$;

revoke all on function public.mail_log_can_read() from public, anon;
grant execute on function public.mail_log_can_read() to authenticated, service_role;
