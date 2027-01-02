-- ====================================================================
-- YUKTI '27 — the sent box.
--
-- Every mail the site sends writes one row here: who it went to, what it
-- said (html and plain text), which template built it, which docket it
-- belongs to, which provider carried it, and whether the provider took it.
-- The console reads it back in a "Sent mails" tab and draws the mail exactly
-- as it was sent.
--
-- Two rules from the owner (2 Jan 2027):
--   * a sign-in code is a row too, visible to the super admin only; fifteen
--     minutes after it was written the code is cleared and the row stays;
--   * every other mail stays.
--
-- The table itself is closed: no anon or authenticated policy. The console
-- reads it only through the three functions below, which check the caller's
-- row in public.roles and mask the sign-in codes from everyone but the
-- super admin.
--
-- Safe to run twice. Run in the Supabase SQL editor (project ospfuodcoyybtdgxbhar).
-- ====================================================================

-- 1. The table -------------------------------------------------------
create table if not exists public.mail_log (
  id                  bigserial primary key,
  created_at          timestamptz not null default now(),
  to_email            text not null default '',
  to_name             text,
  from_email          text not null default 'noreply@yuktitsm.com',
  from_name           text default 'YUKTI ''27 - TSM Madurai',
  subject             text not null default '',
  body_text           text,
  body_html           text,
  template            text not null default 'other',
  category            text not null default 'transactional',
  reg_id              text,
  provider            text not null default 'resend',
  provider_message_id text,
  status              text not null default 'sent',
  error               text,
  attachments         jsonb not null default '[]'::jsonb,
  backfilled          boolean not null default false,
  body_available      boolean not null default true,
  created_by          text,
  otp_expires_at      timestamptz
);

comment on table public.mail_log is
  'One row per outgoing mail. Written by the edge functions and by the backfill; read only through mail_log_page/mail_log_detail/mail_log_export.';

create index if not exists mail_log_created_idx  on public.mail_log (created_at desc);
create index if not exists mail_log_to_idx       on public.mail_log (lower(to_email));
create index if not exists mail_log_reg_idx      on public.mail_log (reg_id);
create index if not exists mail_log_cat_idx      on public.mail_log (category, created_at desc);
create index if not exists mail_log_provider_idx on public.mail_log (provider, provider_message_id);

-- One provider mail cannot land twice, however often the backfill runs.
create unique index if not exists mail_log_provider_uidx
  on public.mail_log (provider, provider_message_id)
  where provider_message_id is not null;

alter table public.mail_log enable row level security;
revoke all on public.mail_log from public, anon, authenticated;
grant all on public.mail_log to service_role;
grant usage, select on sequence public.mail_log_id_seq to service_role;

-- 2. Who is asking ---------------------------------------------------
-- A committee account is an active row in public.roles. The super admin is
-- the one account allowed to read a sign-in code.
create or replace function public.mail_log_caller()
returns table (email text, is_committee boolean, is_super_admin boolean)
language sql
stable
security definer
set search_path = public
as $function$
  with me as (
    select lower(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', '')) as email
  )
  select me.email,
         exists (select 1 from public.roles r
                  where lower(r.email) = me.email and r.is_active),
         exists (select 1 from public.roles r
                  where lower(r.email) = me.email and r.is_active and r.role = 'super_admin')
    from me;
$function$;

revoke all on function public.mail_log_caller() from public, anon;
grant execute on function public.mail_log_caller() to authenticated, service_role;

-- 3. The scrub the owner asked for ----------------------------------
-- A sign-in code stops being a code fifteen minutes after it was written: the
-- row stays, so the sent box always shows that a code went to that address at
-- that minute, and the code itself is cleared. Nothing else is touched.
-- (Changed 2 Jan 2027 from "delete the row", at his word: the sent box has to
-- include OTPs, so the trace stays and only the code goes.)
create or replace function public.scrub_mail_log_otp()
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  scrubbed integer := 0;
begin
  update public.mail_log
     set body_html = null,
         body_text = null,
         body_available = false,
         error = coalesce(error, 'code cleared after 15 minutes')
   where category = 'otp'
     and created_at < now() - interval '15 minutes'
     and (body_html is not null or body_text is not null or body_available);
  get diagnostics scrubbed = row_count;
  return scrubbed;
end;
$function$;

revoke all on function public.scrub_mail_log_otp() from public, anon, authenticated;
grant execute on function public.scrub_mail_log_otp() to service_role;

-- The first name for it, kept so an older caller (or a cron row that has not
-- been replaced yet) still does the right thing.
create or replace function public.purge_mail_log_otp()
returns integer
language sql
security definer
set search_path = public
as $function$
  select public.scrub_mail_log_otp();
$function$;

revoke all on function public.purge_mail_log_otp() from public, anon, authenticated;
grant execute on function public.purge_mail_log_otp() to service_role;

-- 4. The list the console draws --------------------------------------
-- Search covers the recipient and the subject (and a docket reference).
-- The body is never in this answer; the row is opened to read it.
create or replace function public.mail_log_page(
  p_search   text        default null,
  p_category text        default null,
  p_template text        default null,
  p_from     timestamptz default null,
  p_to       timestamptz default null,
  p_limit    integer     default 50,
  p_offset   integer     default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  me        record;
  q         text := nullif(btrim(coalesce(p_search, '')), '');
  lim       integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  off       integer := greatest(coalesce(p_offset, 0), 0);
  out_rows  jsonb;
  out_total bigint;
begin
  select * into me from public.mail_log_caller();
  if me.email is null or not me.is_committee then
    raise exception 'committee_only' using errcode = '42501';
  end if;

  perform public.scrub_mail_log_otp();

  with filtered as (
    select m.*
      from public.mail_log m
     where (q is null
            or m.to_email ilike '%' || q || '%'
            or m.subject  ilike '%' || q || '%'
            or coalesce(m.reg_id, '') ilike '%' || q || '%'
            or coalesce(m.template, '') ilike '%' || q || '%')
       and (p_category is null or p_category = '' or m.category = p_category)
       and (p_template is null or p_template = '' or m.template = p_template)
       and (p_from is null or m.created_at >= p_from)
       and (p_to   is null or m.created_at <= p_to)
  )
  select count(*) into out_total from filtered;

  with filtered as (
    select m.*
      from public.mail_log m
     where (q is null
            or m.to_email ilike '%' || q || '%'
            or m.subject  ilike '%' || q || '%'
            or coalesce(m.reg_id, '') ilike '%' || q || '%'
            or coalesce(m.template, '') ilike '%' || q || '%')
       and (p_category is null or p_category = '' or m.category = p_category)
       and (p_template is null or p_template = '' or m.template = p_template)
       and (p_from is null or m.created_at >= p_from)
       and (p_to   is null or m.created_at <= p_to)
     order by m.created_at desc, m.id desc
     limit lim offset off
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', f.id,
           'created_at', f.created_at,
           'to_email', f.to_email,
           'subject', f.subject,
           'template', f.template,
           'category', f.category,
           'reg_id', f.reg_id,
           'provider', f.provider,
           'status', f.status,
           'error', f.error,
           'backfilled', f.backfilled,
           'body_available', f.body_available,
           'has_attachments', jsonb_array_length(coalesce(f.attachments, '[]'::jsonb)) > 0,
           'code_hidden', f.category = 'otp' and not me.is_super_admin
         ) order by f.created_at desc, f.id desc), '[]'::jsonb)
    into out_rows
    from filtered f;

  return jsonb_build_object(
    'rows', out_rows,
    'total', out_total,
    'limit', lim,
    'offset', off,
    'is_super_admin', me.is_super_admin
  );
end;
$function$;

revoke all on function public.mail_log_page(text, text, text, timestamptz, timestamptz, integer, integer) from public, anon;
grant execute on function public.mail_log_page(text, text, text, timestamptz, timestamptz, integer, integer) to authenticated, service_role;

-- 5. One mail, as it was sent ----------------------------------------
-- The html and the plain text the provider was given. A sign-in code is
-- blanked for every role but the super admin.
create or replace function public.mail_log_detail(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  me   record;
  m    public.mail_log%rowtype;
  hide boolean;
begin
  select * into me from public.mail_log_caller();
  if me.email is null or not me.is_committee then
    raise exception 'committee_only' using errcode = '42501';
  end if;

  select * into m from public.mail_log where id = p_id;
  if not found then
    raise exception 'no_such_mail' using errcode = 'P0002';
  end if;

  hide := (m.category = 'otp' and not me.is_super_admin);

  return jsonb_build_object(
    'id', m.id,
    'created_at', m.created_at,
    'to_email', m.to_email,
    'to_name', m.to_name,
    'from_email', m.from_email,
    'from_name', m.from_name,
    'subject', m.subject,
    'template', m.template,
    'category', m.category,
    'reg_id', m.reg_id,
    'provider', m.provider,
    'provider_message_id', m.provider_message_id,
    'status', m.status,
    'error', m.error,
    'attachments', coalesce(m.attachments, '[]'::jsonb),
    'backfilled', m.backfilled,
    'body_available', m.body_available,
    'code_hidden', hide,
    'body_html', case when hide then null else m.body_html end,
    'body_text', case when hide then null else m.body_text end
  );
end;
$function$;

revoke all on function public.mail_log_detail(bigint) from public, anon;
grant execute on function public.mail_log_detail(bigint) to authenticated, service_role;

-- 6. The CSV the console exports -------------------------------------
-- Same filters as the list, capped, and never a sign-in code body.
create or replace function public.mail_log_export(
  p_search   text        default null,
  p_category text        default null,
  p_from     timestamptz default null,
  p_to       timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  me   record;
  q    text := nullif(btrim(coalesce(p_search, '')), '');
  out_rows jsonb;
begin
  select * into me from public.mail_log_caller();
  if me.email is null or not me.is_committee then
    raise exception 'committee_only' using errcode = '42501';
  end if;

  with f as (
    select m.*
      from public.mail_log m
     where (q is null
            or m.to_email ilike '%' || q || '%'
            or m.subject  ilike '%' || q || '%'
            or coalesce(m.reg_id, '') ilike '%' || q || '%'
            or coalesce(m.template, '') ilike '%' || q || '%')
       and (p_category is null or p_category = '' or m.category = p_category)
       and (p_from is null or m.created_at >= p_from)
       and (p_to   is null or m.created_at <= p_to)
     order by m.created_at desc, m.id desc
     limit 5000
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', f.id,
           'created_at', f.created_at,
           'to_email', f.to_email,
           'subject', f.subject,
           'template', f.template,
           'category', f.category,
           'reg_id', f.reg_id,
           'provider', f.provider,
           'provider_message_id', f.provider_message_id,
           'status', f.status,
           'error', f.error,
           'backfilled', f.backfilled
         ) order by f.created_at desc, f.id desc), '[]'::jsonb)
    into out_rows
    from f;

  return out_rows;
end;
$function$;

revoke all on function public.mail_log_export(text, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.mail_log_export(text, text, timestamptz, timestamptz) to authenticated, service_role;

-- 7. Sweep the codes every five minutes ------------------------------
-- pg_cron is already installed on this project (the reminder and sweep jobs
-- use it). If it is ever missing the table and functions still work; the
-- purge then only happens when the console asks for a page.
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'yukti-mail-log-otp-purge') then
      perform cron.unschedule('yukti-mail-log-otp-purge');
    end if;
    perform cron.schedule('yukti-mail-log-otp-scrub', '*/5 * * * *', $cron$select public.scrub_mail_log_otp()$cron$);
  else
    raise notice 'pg_cron missing: the sign-in code scrub runs only when the console reads the sent box';
  end if;
exception when others then
  raise notice 'cron schedule skipped: %', sqlerrm;
end
$do$;
