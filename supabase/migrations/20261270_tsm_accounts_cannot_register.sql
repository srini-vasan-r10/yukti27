-- ====================================================================
-- YUKTI '27 — TSM and committee addresses cannot hold a registration.
--
-- Owner's rule (31 Dec 2026): TSM students are not participants in YUKTI, and
-- his own addresses are only ever used for tests, so a registration from any
-- @tsm.ac.in address, or from sv100204@gmail.com / shrivaz10@gmail.com, must
-- never end up as a live docket.
--
-- The trigger refuses the insert (or an email change onto one of those
-- addresses) with a plain sentence the app can show. A refusal is stronger
-- than a delete: the row, its items and its payment can never exist, not even
-- for a minute. Other @tsm.ac.in-adjacent domains are untouched, and every
-- other college's delegates register normally.
-- ====================================================================

create or replace function public.refuse_test_account_registrations()
returns trigger
language plpgsql
as $function$
declare
  v_email text := lower(btrim(coalesce(new.email, '')));
begin
  if v_email like '%@tsm.ac.in'
     or v_email in ('sv100204@gmail.com', 'shrivaz10@gmail.com') then
    raise exception 'YUKTI ''27 registrations are open to delegates from other institutions. TSM students and committee accounts cannot hold a registration, so this one was not created.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

drop trigger if exists refuse_test_account_registrations on public.registrations;
create trigger refuse_test_account_registrations
before insert or update of email on public.registrations
for each row execute function public.refuse_test_account_registrations();
