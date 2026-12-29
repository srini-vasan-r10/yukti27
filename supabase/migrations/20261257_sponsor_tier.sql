-- ====================================================================
-- YUKTI '27 — sponsors: a tier, and two sets that behave differently
--
-- This year's partners are the working set: added, edited and archived from the
-- console. Earlier editions are the record and never change, so a trigger
-- refuses any change to a row from an older edition, whatever the page does.
--
-- The tier is its own column rather than the free-text partner_type the older
-- rows carry, and the site prints it beside the logo.
--
-- Safe to run twice.
-- ====================================================================

alter table public.sponsors add column if not exists tier text not null default '';

comment on column public.sponsors.tier is
  'One of the kinds in src/config/sponsorTiers.js, e.g. Title sponsor. Shown beside the logo on the site.';

-- The one partner signed for the 29th edition so far. The logo comes when he
-- uploads it; until then the site shows the name on the tile.
insert into public.sponsors (id, name, partner_type, tier, logo_url, tint, sort_order, archived, edition_number)
values ('hdfc-credit-card', 'HDFC Credit Card', 'Event sponsor', 'Event sponsor', '', '#F5D77F', 0, false, 29)
on conflict (id) do update
  set tier = excluded.tier,
      edition_number = excluded.edition_number;

-- An older row for this edition that is not this year's partner; archived, not
-- deleted, so it can be brought back with one click.
update public.sponsors set archived = true where id = 'hdfc-credila-29' and archived = false;

-- Earlier editions are fixed.
create or replace function public.sponsors_previous_editions_are_fixed()
returns trigger
language plpgsql
as $$
declare
  current_edition integer;
begin
  select number into current_edition from public.edition where id = 1;
  if current_edition is null then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE' and coalesce(old.edition_number, 0) < current_edition then
    raise exception 'Sponsors from previous editions are fixed and cannot be changed.';
  end if;
  if tg_op = 'DELETE' and coalesce(old.edition_number, 0) < current_edition then
    raise exception 'Sponsors from previous editions are fixed and cannot be deleted.';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists sponsors_previous_editions_are_fixed on public.sponsors;
create trigger sponsors_previous_editions_are_fixed
  before update or delete on public.sponsors
  for each row execute function public.sponsors_previous_editions_are_fixed();
