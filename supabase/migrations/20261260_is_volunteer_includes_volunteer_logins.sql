-- ====================================================================
-- YUKTI '27 — a volunteer login is a volunteer
--
-- is_volunteer() only knew the committee table (public.roles) and the full-access
-- list, so every gate, food and arena call from a login the console creates was
-- refused with "only a volunteer can record a scan at the gate". A volunteer login
-- row is the volunteer, so it counts now. Which counter it may work is still
-- decided by volunteer_role_allows().
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.is_volunteer()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.has_full_access()
      or exists (
           select 1 from public.roles r
            where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              and r.is_active
              and r.role in ('volunteer', 'super_admin', 'treasurer', 'joint_treasurer')
         )
      or exists (
           select 1 from public.volunteer_logins v
            where lower(v.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              and v.active
         );
$$;
