-- ====================================================================
-- YUKTI '27 — remind a delegate about an unpaid docket
--
-- Two mails only, at 24h and 48h after the docket was created, and both
-- stop the moment the docket is paid. A docket that was already sitting
-- unpaid for three days when this ships gets the 48h mail only: the kind
-- follows the age, so nobody is told "a day ago" about a week-old docket.
--
-- Safe to run twice. Run in the Supabase SQL editor (project
-- ospfuodcoyybtdgxbhar).
-- ====================================================================

-- 1. What has already gone out ----------------------------------------
create table if not exists public.reminder_sends (
  id      uuid primary key default gen_random_uuid(),
  reg_id  text not null,
  kind    text not null check (kind in ('24h', '48h')),
  email   text not null default '',
  sent_at timestamptz not null default now(),
  unique (reg_id, kind)
);

create index if not exists reminder_sends_reg_idx on public.reminder_sends (reg_id);
create index if not exists reminder_sends_sent_idx on public.reminder_sends (sent_at);

alter table public.reminder_sends enable row level security;

drop policy if exists reminder_sends_console_select on public.reminder_sends;
create policy reminder_sends_console_select on public.reminder_sends
  for select to authenticated
  using (public.is_console_member());

-- 2. Who is due right now ---------------------------------------------
-- Unpaid means: a balance left on the docket and a status that is not a
-- confirmed payment. Rejected dockets stay in: that delegate still has
-- to pay, and the mail says so plainly.
create or replace function public.unpaid_reminders_due(p_limit integer default 50)
returns table (
  reg_id    text,
  email     text,
  lead_name text,
  code      text,
  balance   numeric,
  kind      text,
  arenas    text
)
language sql
security definer
set search_path = public
stable
as $function$
  with base as (
    select r.reg_id,
           lower(coalesce(r.email, ''))        as email,
           coalesce(r.lead_name, '')           as lead_name,
           coalesce(nullif(r.payment_code, ''), r.reg_id) as code,
           public.docket_balance(r.reg_id)     as balance,
           r.created_at,
           coalesce(
             (select string_agg(i.event_title, ' · ' order by i.event_title)
                from public.registration_items i where i.reg_id = r.reg_id),
             coalesce(r.event_title, '')
           )                                   as arenas
      from public.registrations r
     where r.status in ('Pending Payment', 'Payment Submitted', 'Payment Rejected')
       and coalesce(r.email, '') <> ''
  ),
  aged as (
    select b.*,
           -- The kind follows the docket's age, not a queue order: a docket
           -- that is already two days old gets the "last reminder" wording,
           -- never the "a day ago" wording.
           case
             when b.created_at <= now() - interval '48 hours'
              and not exists (select 1 from public.reminder_sends s
                               where s.reg_id = b.reg_id and s.kind = '48h')
               then '48h'
             when b.created_at <= now() - interval '24 hours'
              and b.created_at > now() - interval '48 hours'
              and not exists (select 1 from public.reminder_sends s
                               where s.reg_id = b.reg_id and s.kind = '24h')
               then '24h'
           end as kind
      from base b
     where b.balance > 0
  )
  select a.reg_id, a.email, a.lead_name, a.code, a.balance, a.kind, a.arenas
    from aged a
   where a.kind is not null
   order by a.created_at
   limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$;

revoke all on function public.unpaid_reminders_due(integer) from public, anon, authenticated;
grant execute on function public.unpaid_reminders_due(integer) to service_role;

-- 3. Claim one mail before sending it ---------------------------------
-- The claim re-reads the docket, so a docket paid in the minute between
-- the scan and the send is skipped instead of mailed. Returns true only
-- when this call won the claim.
create or replace function public.claim_reminder(p_reg_id text, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
begin
  if p_kind not in ('24h', '48h') then
    raise exception 'unknown reminder kind: %', p_kind;
  end if;

  insert into public.reminder_sends (reg_id, kind, email)
  select r.reg_id, p_kind, lower(coalesce(r.email, ''))
    from public.registrations r
   where r.reg_id = p_reg_id
     and r.status in ('Pending Payment', 'Payment Submitted', 'Payment Rejected')
     and public.docket_balance(r.reg_id) > 0
  on conflict (reg_id, kind) do nothing;

  return found;
end;
$function$;

revoke all on function public.claim_reminder(text, text) from public, anon, authenticated;
grant execute on function public.claim_reminder(text, text) to service_role;

-- 4. Give the claim back when the send fails --------------------------
-- Without this a mail that Resend refused would count as sent and the
-- delegate would hear nothing at all.
create or replace function public.release_reminder(p_reg_id text, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
begin
  delete from public.reminder_sends
   where reg_id = p_reg_id and kind = p_kind;
  return found;
end;
$function$;

revoke all on function public.release_reminder(text, text) from public, anon, authenticated;
grant execute on function public.release_reminder(text, text) to service_role;

-- 5. Hourly tick ------------------------------------------------------
-- pg_cron calls the unpaid-reminders edge function once an hour. The
-- function does the mailing; this only wakes it. Everything here is
-- skipped quietly when the project has no pg_cron / pg_net, so the
-- migration can never fail on a plan that lacks them.
do $sched$
declare
  v_key text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron not installed: schedule unpaid reminders by hand';
    return;
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_net not installed: schedule unpaid reminders by hand';
    return;
  end if;

  -- The service-role key lives in Supabase Vault, never in this file.
  begin
    select decrypted_secret into v_key
      from vault.decrypted_secrets
     where name = 'service_role_key'
     limit 1;
  exception when others then
    v_key := null;
  end;

  if v_key is null or v_key = '' then
    raise notice 'vault secret service_role_key missing: schedule unpaid reminders by hand';
    return;
  end if;

  begin
    perform cron.unschedule('yukti-unpaid-reminders')
      where exists (select 1 from cron.job where jobname = 'yukti-unpaid-reminders');
  exception when others then
    null;
  end;

  perform cron.schedule(
    'yukti-unpaid-reminders',
    '7 * * * *',
    format(
      $job$select net.http_post(
        url := 'https://ospfuodcoyybtdgxbhar.supabase.co/functions/v1/unpaid-reminders',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer %s'),
        body := '{"limit":50}'::jsonb,
        timeout_milliseconds := 20000
      )$job$, v_key)
  );
end;
$sched$;
