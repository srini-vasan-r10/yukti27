-- The Christmas notice, and a window on notifications in general.
--
-- A row can now say when it may be seen. The public read policy enforces the
-- window in the database itself, so a notice cannot be read early from the API
-- even by someone watching the endpoint; the console keeps a read policy of its
-- own so the committee still sees a scheduled row and can manage it.
--
-- The Christmas row is inserted now and becomes visible at 00:00 IST on
-- 25 December 2026 (18:30 UTC on the 24th), and stays until 00:00 IST on
-- 1 January 2027 (18:30 UTC on the 31st).

alter table public.notifications
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz;

drop policy if exists notifications_public_read on public.notifications;
create policy notifications_public_read on public.notifications
  for select
  to anon, authenticated
  using (
    published
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
  );

drop policy if exists notifications_console_read on public.notifications;
create policy notifications_console_read on public.notifications
  for select
  to authenticated
  using (is_console_member());

insert into public.notifications
  (id, title, message, date_label, type, links, sort_order, highlight, published, starts_at, ends_at, created_by)
values
  (
    'notif-christmas-2026',
    'Merry Christmas from YUKTI ’27',
    'Wishing you a warm, quiet Christmas, and a good year ahead. Thank you for being part of this one. We are counting down to 28 January, and we will see you there.',
    '25 Dec 2026',
    'info',
    '[]'::jsonb,
    -2,
    false,
    true,
    '2026-12-24T18:30:00+00'::timestamptz,
    '2026-12-31T18:30:00+00'::timestamptz,
    'christmas'
  )
on conflict (id) do update set
  title = excluded.title,
  message = excluded.message,
  date_label = excluded.date_label,
  type = excluded.type,
  links = excluded.links,
  sort_order = excluded.sort_order,
  published = excluded.published,
  starts_at = excluded.starts_at,
  ends_at = excluded.ends_at;
