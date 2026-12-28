-- ====================================================================
-- YUKTI '27 — an arena's entry, opened and closed from the console
--
-- Every arena used to be for sale the moment it was live, except the
-- hackathon, which the registration code refused by name. That made the
-- hackathon impossible to open without a deploy, and the committee had no
-- switch for any other arena either.
--
-- This puts the switch on the row: public.events.entry_open. The console's
-- events tab flips it, the registration picker reads it, and an arena whose
-- entry is closed stays on the site, listed and explained, but cannot be
-- ticked, cannot become a docket line and so cannot be paid for.
--
-- It also retires the "hackathon closed" database guard from
-- 20261239_hackathon_closed.sql, which was never applied: a trigger that
-- refused every hackathon line would now refuse the very registrations the
-- committee wants to take.
--
-- Safe to run twice.
-- ====================================================================

alter table public.events add column if not exists entry_open boolean not null default true;

drop trigger if exists registration_items_refuse_closed_arena on public.registration_items;
drop function if exists public.refuse_closed_arena();

create or replace function public.set_event_entry_open(
  p_event_id text,
  p_entry_open boolean,
  p_by text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_row public.events%rowtype;
begin
  if not public.is_console_member() then raise exception 'not a console member'; end if;
  update public.events
     set entry_open = coalesce(p_entry_open, true), updated_by = p_by, updated_at = now()
   where id = p_event_id
   returning * into v_row;
  if v_row.id is null then raise exception 'no such event'; end if;
  return to_jsonb(v_row);
end;
$$;

grant execute on function public.set_event_entry_open(text, boolean, text) to authenticated;
