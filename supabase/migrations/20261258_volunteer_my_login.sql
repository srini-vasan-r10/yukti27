-- ====================================================================
-- YUKTI '27 — what the desk is allowed to ask about itself
--
-- The desk needs two facts about the person signed in: which volunteer login
-- this is, and which of the four roles it holds. volunteer_caller_role() answers
-- for the committee console, not for the volunteer logins, so this adds the
-- volunteer's own row.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.volunteer_my_login()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
           'username', v.username,
           'role', v.role,
           'active', v.active
         )
    from public.volunteer_logins v
   where lower(v.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
   limit 1;
$$;

grant execute on function public.volunteer_my_login() to authenticated, anon;

comment on function public.volunteer_my_login() is
  'The volunteer login behind the caller''s token: username, role, active. Null for anyone who is not a volunteer.';
