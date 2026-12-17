-- ====================================================================
-- YUKTI '27 — a team enters an arena once
--
-- Nothing stopped a second delegate registering the same team for the same
-- arena: the docket-level guards look at the email, the family and the open
-- docket, but not at the team name. A team that had already entered could be
-- entered again under a new docket, which double-books the arena and leaves
-- two passes for one team.
--
-- The guard sits on the line item, because a team belongs to an arena, not to
-- a docket: the same team may still enter a different arena. It fires on the
-- write path itself, so it cannot be bypassed from the browser.
--
-- What a blocked delegate sees, verbatim, with their own team name and the
-- docket that already holds it:
--
--   Team <NAME> is already entered in this arena on docket <REG_ID>. Sign in
--   with the email that registered it to add people or pay, or enter this
--   arena under a different team name.
--
-- A cancelled or voided docket does not hold the name, so a team can come
-- back after its earlier entry was cancelled.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.team_enters_once()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_team  text := lower(regexp_replace(coalesce(new.team_name, ''), '\s+', ' ', 'g'));
  v_other text;
begin
  if v_team = '' then
    return new;
  end if;

  select i.reg_id
    into v_other
    from public.registration_items i
    join public.registrations r on r.reg_id = i.reg_id
   where i.event_id = new.event_id
     and i.reg_id <> new.reg_id
     and lower(regexp_replace(coalesce(i.team_name, ''), '\s+', ' ', 'g')) = v_team
     and coalesce(r.status, '') not in ('Cancelled', 'Voided')
   order by i.created_at
   limit 1;

  if v_other is not null then
    raise exception
      'Team % is already entered in this arena on docket %. Sign in with the email that registered it to add people or pay, or enter this arena under a different team name.',
      new.team_name, v_other
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

drop trigger if exists team_enters_once on public.registration_items;
create trigger team_enters_once
  before insert or update of team_name, event_id on public.registration_items
  for each row execute function public.team_enters_once();
