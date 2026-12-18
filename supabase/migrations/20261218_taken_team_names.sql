-- ====================================================================
-- YUKTI '27 — one query for the team names already in use
--
-- The blank-name save used to check candidate names one at a time, one round
-- trip each, up to twenty-four times. On a slow connection that is most of a
-- minute of a button that says "Saving your docket" and nothing else.
--
-- This returns the whole taken set in one call, so the client can pick a free
-- name without the network in the loop.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.taken_team_names()
returns text[]
language sql
security definer
set search_path = public
stable
as $function$
  select coalesce(array_agg(distinct lower(btrim(team_name))), '{}')
    from public.registrations
   where team_name is not null
     and btrim(team_name) <> '';
$function$;

revoke all on function public.taken_team_names() from public;
grant execute on function public.taken_team_names() to anon, authenticated;
