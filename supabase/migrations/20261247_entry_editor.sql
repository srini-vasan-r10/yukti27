-- ====================================================================
-- YUKTI '27 — the entry desk: an arena's day, time and venue as data
--
-- The winners deck and the delegate results page already read a result
-- from public.event_results, so a posted winner shows on both with no
-- deploy. The schedule around that result — which day, what time, which
-- room — was still public/results.json, a file in the repo: moving a
-- venue meant a commit and a Vercel build.
--
-- This table moves the schedule into the database. The entry desk writes
-- a row; both pages pick it up on their next pull. The shipped file stays
-- as the fallback for an arena nobody has set, so a fresh project still
-- draws a schedule.
--
-- Read is public (the results pages are, once they open). Write is the
-- super admin's alone, which is who the entry desk lets in.
--
-- Safe to run twice.
-- ====================================================================

create table if not exists public.event_schedule (
  event_id       text not null,
  edition_number integer not null default 29,
  day            date,
  start_time     text,
  venue          text,
  updated_by     text,
  updated_at     timestamptz not null default now(),
  primary key (event_id, edition_number)
);

alter table public.event_schedule enable row level security;

drop policy if exists event_schedule_public_read on public.event_schedule;
create policy event_schedule_public_read on public.event_schedule
  for select to anon, authenticated using (true);

drop policy if exists event_schedule_super_admin_write on public.event_schedule;
create policy event_schedule_super_admin_write on public.event_schedule
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- The schedule as it stands today, copied out of public/results.json so the
-- pages look exactly the same the moment this runs. On conflict nothing is
-- touched, so a second run never overwrites an edited venue.
insert into public.event_schedule (event_id, edition_number, day, start_time, venue)
values
('the-apex-manager', 29, '2027-01-28', '08:30 AM IST', ''),
('fintorum', 29, '2027-01-28', '09:00 AM IST', ''),
('datavista', 29, '2027-01-28', '09:00 AM IST', ''),
('emporia', 29, '2027-01-28', '09:30 AM IST', ''),
('roster-edge', 29, '2027-01-28', '09:30 AM IST', ''),
('optimize', 29, '2027-01-28', '09:00 AM IST', ''),
('quorum-quest', 29, '2027-01-28', '10:00 AM IST', ''),
('founder-sandbox', 29, '2027-01-28', '09:30 AM IST', ''),
('mindjack', 29, '2027-01-28', '10:00 AM IST', ''),
('ipl-auction', 29, '2027-01-29', '09:30 AM IST', ''),
('pivot-or-perish-reboot', 29, '2027-01-29', '09:00 AM IST', ''),
('meltyrag', 29, '2027-01-30', '10:00 AM IST', ''),
('riff-rumbles', 29, '2027-01-29', '01:00 PM IST', ''),
('floor-faceoff', 29, '2027-01-30', '10:30 AM IST', ''),
('groove-gala', 29, '2027-01-30', '02:00 PM IST', ''),
('rampherit', 29, '2027-01-28', '09:30 AM IST', ''),
('adgenix', 29, '2027-01-30', '11:00 AM IST', ''),
('cineverse', 29, '2027-01-30', '10:00 AM IST', ''),
('frame-x', 29, '2027-01-30', '09:00 AM IST', ''),
('rolling-shutter', 29, '2027-01-30', '09:30 AM IST', ''),
('operation-z', 29, '2027-01-30', '11:00 AM IST', ''),
('hackathon-nexus', 29, '2027-01-29', '', '');
