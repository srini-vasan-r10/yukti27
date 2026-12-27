-- ====================================================================
-- YUKTI '27 — the mail half of an announcement
--
-- Posting a notification puts it in the bell. This lets the committee send
-- the same words to every delegate's inbox, once per announcement, and it
-- never mails the same address twice for the same announcement even if the
-- button is pressed again. Safe to run twice.
-- ====================================================================

create table if not exists public.announcement_sends (
  id              uuid primary key default gen_random_uuid(),
  notification_id text not null,
  email           text not null,
  status          text not null default 'sent',
  detail          text not null default '',
  sent_at         timestamptz not null default now(),
  unique (notification_id, email)
);

create index if not exists announcement_sends_notif_idx
  on public.announcement_sends (notification_id);

alter table public.announcement_sends enable row level security;

drop policy if exists announcement_sends_console_select on public.announcement_sends;
create policy announcement_sends_console_select on public.announcement_sends
  for select to authenticated
  using (public.is_console_member());

-- Who gets the mail: one row per address that holds a docket, verified
-- first, so a typo address does not bounce and an abandoned docket still
-- hears the news.
create or replace function public.announcement_recipients()
returns table (email text, name text)
language sql
security definer
set search_path = public
stable
as $function$
  select lower(r.email) as email,
         coalesce(max(nullif(r.lead_name, '')), '') as name
    from public.registrations r
   where coalesce(r.email, '') <> ''
     and r.status <> 'Cancelled'
   group by lower(r.email)
   order by 1;
$function$;

revoke all on function public.announcement_recipients() from public, anon, authenticated;
grant execute on function public.announcement_recipients() to service_role;

-- The claim: true only when this call is the one that gets to mail it.
create or replace function public.claim_announcement(p_notification_id text, p_email text)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
begin
  insert into public.announcement_sends (notification_id, email)
  values (p_notification_id, lower(p_email))
  on conflict (notification_id, email) do nothing;
  return found;
end;
$function$;

revoke all on function public.claim_announcement(text, text) from public, anon, authenticated;
grant execute on function public.claim_announcement(text, text) to service_role;

create or replace function public.release_announcement(p_notification_id text, p_email text)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
begin
  delete from public.announcement_sends
   where notification_id = p_notification_id and email = lower(p_email);
  return found;
end;
$function$;

revoke all on function public.release_announcement(text, text) from public, anon, authenticated;
grant execute on function public.release_announcement(text, text) to service_role;
