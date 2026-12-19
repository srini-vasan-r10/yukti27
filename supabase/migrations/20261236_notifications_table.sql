-- ====================================================================
-- YUKTI - the bell as data
--
-- A notification is posted from the console, not deployed. The site reads
-- this table and falls back to the shipped JSON while the table is empty,
-- so the bell is never blank on a fresh project.
--
-- Safe to run twice.
-- ====================================================================

create table if not exists public.notifications (
  id          text primary key,
  title       text not null,
  message     text not null default '',
  date_label  text not null default '',
  type        text not null default 'info',
  links       jsonb not null default '[]'::jsonb,
  sort_order  integer not null default 0,
  highlight   boolean not null default false,
  published   boolean not null default true,
  created_by  text,
  created_at  timestamptz not null default now()
);

alter table public.notifications enable row level security;

drop policy if exists notifications_public_read on public.notifications;
create policy notifications_public_read on public.notifications
  for select to anon, authenticated using (published);

drop policy if exists notifications_console_write on public.notifications;
create policy notifications_console_write on public.notifications
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

insert into public.notifications (id, title, message, date_label, type, links, sort_order, highlight, published)
values
('notif-6', 'Ask Sumukha is live', 'The site has its own assistant now. Ask him about events, fees, team sizes or dates and he answers on the spot, any hour.', '19 Dec 2026', 'info', '[{"label": "Ask him something", "href": "assistant"}]'::jsonb, 0, false, true),
('notif-4', 'Hackathon registrations are open', 'AI for Business Reinvention, 29 January 2027. A 12-hour build for engineering students, teams of 2 or 3, with a 50,000 rupee prize pool. Beyond limits, reinvent possibilities.', '19 Dec 2026', 'info', '[{"label": "Open the hackathon track", "href": "/events/management#hackathon"}]'::jsonb, 1, false, true),
('notif-5', 'Registrations are open', 'Delegate passes are going out now. Pick your arenas, pay, and your pass with the gate QR comes up on screen.', '19 Dec 2026', 'info', '[{"label": "Enter the registration portal", "href": "/register"}]'::jsonb, 2, false, true),
('notif-3', 'Management & Cultural Events', 'The 29th edition runs 28, 29 & 30 January 2027 at TSM Madurai: 12 management tracks (11 arenas plus the flagship hackathon) and 10 cultural tracks, each with its format, team size and rules on the site.', '6 Dec 2026', 'info', '[{"label": "Management tracks (12)", "href": "/events/management"}, {"label": "Cultural tracks (10)", "href": "/events/cultural"}]'::jsonb, 3, false, true)
on conflict (id) do nothing;
