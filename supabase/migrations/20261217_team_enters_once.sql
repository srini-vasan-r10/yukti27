-- ====================================================================
-- YUKTI '27 — a team registers once
--
-- Nothing stopped a second delegate registering a team that had already
-- entered: the docket guards look at the email, the family and the open docket,
-- but not at the team name, so a team could be registered again under a new
-- docket and hold two passes for one entry.
--
-- The team name lives on the docket (registrations.team_name), not on the line
-- item, so the guard sits there. It fires on the write itself, which means the
-- browser cannot skip it.
--
-- What a blocked delegate sees, in the server's own words, with their team and
-- the docket that already holds it:
--
--   Team <NAME> is already registered on docket <YK27-...>. Sign in with the
--   email that registered it to add people or pay, or enter under a different
--   team name.
--
-- A cancelled or voided docket releases the name. Applied 17 Dec 2026 and
-- proved: a duplicate insert was refused with that message.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.team_enters_once()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_team  text := lower(regexp_replace(coalesce(new.team_name, ''), '\s+', ' ', 'g'));
  v_other text;
begin
  if v_team = '' then
    return new;
  end if;

  select r.reg_id
    into v_other
    from public.registrations r
   where r.reg_id <> new.reg_id
     and lower(regexp_replace(coalesce(r.team_name, ''), '\s+', ' ', 'g')) = v_team
     and coalesce(r.status, '') not in ('Cancelled', 'Voided')
   order by r.created_at
   limit 1;

  if v_other is not null then
    raise exception
      'Team % is already registered on docket %. Sign in with the email that registered it to add people or pay, or enter under a different team name.',
      new.team_name, v_other
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

drop trigger if exists team_enters_once on public.registrations;
create trigger team_enters_once
  before insert or update of team_name on public.registrations
  for each row execute function public.team_enters_once();
