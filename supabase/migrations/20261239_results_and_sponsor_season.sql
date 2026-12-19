-- ====================================================================
-- YUKTI — this year's sponsors, and the winners page
--
-- Sponsors now carry the edition they belong to, so last year's strip and
-- this year's page read different rows from one table.
--
-- Events gain a venue and a start time, and a results table holds winners
-- and runners-up. Both are empty until the committee fills them, and the
-- pages say "to be announced" rather than inventing anything.
--
-- Safe to run twice.
-- ====================================================================

alter table public.sponsors add column if not exists edition_number integer not null default 29;

alter table public.events add column if not exists venue text default '';
alter table public.events add column if not exists start_time text default '';

create table if not exists public.event_results (
  id          bigserial primary key,
  event_id    text not null,
  edition_number integer not null default 29,
  position    text not null,             -- 'winner' or 'runner_up'
  team_name   text default '',
  college     text default '',
  members     text default '',
  updated_by  text,
  updated_at  timestamptz not null default now(),
  unique (event_id, edition_number, position)
);

alter table public.event_results enable row level security;

drop policy if exists event_results_public_read on public.event_results;
create policy event_results_public_read on public.event_results
  for select to anon, authenticated using (true);

drop policy if exists event_results_console_write on public.event_results;
create policy event_results_console_write on public.event_results
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());
