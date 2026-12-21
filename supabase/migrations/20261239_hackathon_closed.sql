-- YUKTI '27 — the hackathon cannot be registered for or paid for.
--
-- The arena is not confirmed yet, so it is closed at the table, not only in the
-- interface: any path that tries to write a hackathon line - the site, a
-- console, a hand-made call - is refused. Existing dockets are untouched.
--
-- Not applied yet: this ships with the interface change, on the go-ahead.

create or replace function public.refuse_closed_arena()
returns trigger
language plpgsql
as $$
begin
  if new.event_id = 'hackathon-nexus' then
    raise exception 'The hackathon is not open for registration: it is not confirmed yet.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists registration_items_refuse_closed_arena on public.registration_items;
create trigger registration_items_refuse_closed_arena
  before insert on public.registration_items
  for each row execute function public.refuse_closed_arena();
