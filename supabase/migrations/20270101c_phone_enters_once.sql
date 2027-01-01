-- ====================================================================
-- YUKTI '27 — one phone number, one registration
--
-- He decided on 1 Jan 2027: the phone number identifies a person, so a
-- second docket on a phone that already holds one is refused, the same way
-- a team name is (team_enters_once, 17 Dec).
--
-- The guard sits on the write itself (a trigger on registrations), so no
-- browser path can skip it. Phones are compared on their last 10 digits, so
-- +91 89255 24762 and 8925524762 are the same number.
--
-- A docket in the same family (a paid delegate adding an arena) carries the
-- same lead phone by design and stays allowed. A cancelled or voided docket
-- releases the phone.
--
-- What a blocked delegate sees, in the server's own words:
--
--   Phone number 8925524762 is already registered on docket YK27-0779-GYMU.
--   Each phone number can hold one registration. Sign in with the email that
--   registered it to add events or pay, or write to the committee.
--
-- Live check before applying (1 Jan 2027, 6 dockets): the only phone used
-- twice is 8925524762 — the voided duplicate YK27-WROP-85N3 and the confirmed
-- YK27-0779-GYMU. Voided dockets release the phone, so no existing docket is
-- refused or changed by this rule.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.phone_key(p text)
returns text
language sql
immutable
as $function$
  select case
           when length(regexp_replace(coalesce(p, $e$$e$), $r$\D$r$, $e$$e$, $g$g$g$)) >= 10
             then right(regexp_replace(coalesce(p, $e$$e$), $r$\D$r$, $e$$e$, $g$g$g$), 10)
           else $e$$e$
         end;
$function$;

create or replace function public.phone_enters_once()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_phone text := public.phone_key(new.phone);
  v_other text;
begin
  if v_phone = $e$$e$ then
    return new;
  end if;

  select r.reg_id
    into v_other
    from public.registrations r
   where r.reg_id <> new.reg_id
     and public.phone_key(r.phone) = v_phone
     and coalesce(r.status, $e$$e$) not in ($c$Cancelled$c$, $c$Voided$c$)
     and coalesce(r.root_reg_id, r.reg_id) <> coalesce(new.root_reg_id, new.reg_id)
   order by r.created_at
   limit 1;

  if v_other is not null then
    raise exception
      $m$Phone number % is already registered on docket %. Each phone number can hold one registration. Sign in with the email that registered it to add events or pay, or write to the committee.$m$,
      v_phone, v_other
      using errcode = $p$P0001$p$;
  end if;

  return new;
end;
$function$;

drop trigger if exists phone_enters_once on public.registrations;
create trigger phone_enters_once
  before insert or update of phone on public.registrations
  for each row execute function public.phone_enters_once();
