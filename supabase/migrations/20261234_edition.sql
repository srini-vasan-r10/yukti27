-- ====================================================================
-- YUKTI '27 — the edition record
--
-- Everything that belongs to one edition of the fest and nothing else:
-- the number, the three dates, the theme, the tagline, the hero line,
-- the prize pool, the venue and the button labels. The site reads it at
-- runtime, so next year is a form in the console, not a code change.
--
-- Safe to run twice.
-- ====================================================================

create table if not exists public.edition (
  id            smallint primary key default 1 check (id = 1),
  number        integer      not null default 29,
  start_date    date         not null default '2027-01-28',
  end_date      date         not null default '2027-01-30',
  theme         text         not null default 'INTANGIBLES',
  tagline       text         not null default 'INFINITE POSSIBILITIES',
  hero_sub      text         not null default 'Exploring the human-AI nexus, celebrating the core values of innovation and creativity. Where logic meets magic and human intuition collaborates with artificial intelligence.',
  prize_pool    numeric      not null default 350000,
  venue         text         not null default 'TSM Campus, Thiruparankundram, Madurai, Tamil Nadu 625005',
  cta_primary   text         not null default 'Register for YUKTI ''27',
  cta_secondary text         not null default 'Management Tracks',
  updated_by    text,
  updated_at    timestamptz  not null default now()
);

insert into public.edition (id) values (1) on conflict (id) do nothing;

alter table public.edition enable row level security;

drop policy if exists edition_public_read on public.edition;
create policy edition_public_read on public.edition
  for select to anon, authenticated using (true);

drop policy if exists edition_console_update on public.edition;
create policy edition_console_update on public.edition
  for update to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

/* ── read it: one call, one object ───────────────────────────── */
create or replace function public.get_edition()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select to_jsonb(e) from public.edition e where e.id = 1;
$function$;

revoke all on function public.get_edition() from public;
grant execute on function public.get_edition() to anon, authenticated;

/* ── write it: console members only, whole row at a time ─────── */
create or replace function public.save_edition(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_row public.edition%rowtype;
begin
  if not public.is_console_member() then
    raise exception 'not a console member';
  end if;

  update public.edition set
    number        = coalesce(nullif(p->>'number','')::int, number),
    start_date    = coalesce(nullif(p->>'start_date','')::date, start_date),
    end_date      = coalesce(nullif(p->>'end_date','')::date, end_date),
    theme         = coalesce(nullif(trim(p->>'theme'),''), theme),
    tagline       = coalesce(nullif(trim(p->>'tagline'),''), tagline),
    hero_sub      = coalesce(nullif(trim(p->>'hero_sub'),''), hero_sub),
    prize_pool    = coalesce(nullif(p->>'prize_pool','')::numeric, prize_pool),
    venue         = coalesce(nullif(trim(p->>'venue'),''), venue),
    cta_primary   = coalesce(nullif(trim(p->>'cta_primary'),''), cta_primary),
    cta_secondary = coalesce(nullif(trim(p->>'cta_secondary'),''), cta_secondary),
    updated_by    = nullif(trim(coalesce(p->>'updated_by','')), ''),
    updated_at    = now()
  where id = 1
  returning * into v_row;

  if v_row.start_date > v_row.end_date then
    raise exception 'the start date is after the end date';
  end if;

  return to_jsonb(v_row);
end;
$function$;

revoke all on function public.save_edition(jsonb) from public;
grant execute on function public.save_edition(jsonb) to authenticated;
