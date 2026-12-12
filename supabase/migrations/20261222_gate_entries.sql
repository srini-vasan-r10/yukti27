-- YUKTI '27 — the gate: one row per scan, one entry per pass per day
--
-- A pass is valid for all three days once the money is verified, but the gate
-- records each day on its own. The desk has to know whether this delegate is
-- already inside today, and a second ALLOW for the same pass on the same day
-- must not slip through — not when the same volunteer scans twice, and not when
-- two volunteers at two gates scan the same pass in the same second. The
-- partial unique index below is what makes that true in the database rather
-- than in the page.
--
-- The volunteer is taken from the JWT, never from the page: volunteer_email is
-- the login that scanned, and the name and register number are the ones that
-- login typed when it signed in.

create table if not exists public.gate_entries (
  id uuid primary key default gen_random_uuid(),
  pass_code text,
  reg_id text,
  event_day date not null,
  decision text not null,
  deny_reason text,
  note text,
  volunteer_email text not null,
  volunteer_name text,
  volunteer_regno text,
  scanned_value text,
  created_at timestamptz not null default now(),
  constraint gate_entries_decision check (decision in ('allow', 'deny')),
  constraint gate_entries_reason check (
    deny_reason is null
    or deny_reason in ('wrong_code', 'unpaid', 'not_a_delegate', 'other')
  ),
  constraint gate_entries_allow_has_code check (decision = 'deny' or pass_code is not null)
);

comment on table public.gate_entries is
  'One row per QR scan at the gate: who scanned, when, allow or deny, and the event day the entry counts for.';

create index if not exists gate_entries_day_idx
  on public.gate_entries (event_day, created_at desc);

create index if not exists gate_entries_code_idx
  on public.gate_entries (upper(pass_code), event_day);

-- The rule the desk cannot talk its way past: one entry per pass per day.
create unique index if not exists gate_entries_one_entry_per_day
  on public.gate_entries (upper(pass_code), event_day)
  where decision = 'allow';

/* ── the code a QR carries, as the database reads it ─────────── */

-- The pass QR holds https://www.yuktitsm.com/p/YKT-XXXXXX. A volunteer may also
-- type the bare code, or paste the link from a mail. All three arrive here and
-- leave as the same uppercase code.
create or replace function public.gate_code(p_raw text)
returns text
language sql
immutable
as $function$
  select nullif(
    upper(trim(rtrim(
      regexp_replace(
        regexp_replace(coalesce(p_raw, ''), '[?#].*$', ''),
        '^.*/p/', '', 'i'
      ),
      '/'
    ))),
    ''
  );
$function$;

grant execute on function public.gate_code(text) to authenticated;

-- Which of the three fest days a moment belongs to. Asia/Kolkata, because the
-- gate is in Madurai and a scan at 00:20 belongs to the new day, not the old.
create or replace function public.gate_day(p_at timestamptz default now())
returns date
language sql
stable
as $function$
  select (coalesce(p_at, now()) at time zone 'Asia/Kolkata')::date;
$function$;

grant execute on function public.gate_day(timestamptz) to authenticated;

/* ── what the desk reads after a scan ────────────────────────── */

-- Everything about one docket, plus whether it has already come in today.
-- Security definer so a volunteer never needs a row in roles for the registrations
-- table itself: the function decides what a volunteer may see, and it is only
-- the pass the volunteer just scanned.
create or replace function public.desk_lookup_pass(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_code  text := public.gate_code(p_code);
  v_id    text;
  v_day   date := public.gate_day();
  v_pass  jsonb;
  v_today jsonb;
  v_days  jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can scan a pass at the gate';
  end if;
  if v_code is null then
    return null;
  end if;

  select reg_id into v_id
    from public.registrations
   where upper(coalesce(payment_code, '')) = v_code
   limit 1;
  if v_id is null then
    return null;
  end if;

  v_pass := public.pass_payload(v_id);

  select jsonb_build_object(
           'at', g.created_at,
           'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email),
           'email', g.volunteer_email
         )
    into v_today
    from public.gate_entries g
   where upper(coalesce(g.pass_code, '')) = v_code
     and g.event_day = v_day
     and g.decision = 'allow'
   order by g.created_at
   limit 1;

  select coalesce(jsonb_agg(day order by day), '[]'::jsonb)
    into v_days
    from (
      select distinct g.event_day as day
        from public.gate_entries g
       where upper(coalesce(g.pass_code, '')) = v_code
         and g.decision = 'allow'
    ) d;

  return v_pass || jsonb_build_object(
    'code', v_code,
    'day', v_day,
    'entered_today', v_today,
    'entry_days', v_days
  );
end;
$function$;

revoke all on function public.desk_lookup_pass(text) from public;
grant execute on function public.desk_lookup_pass(text) to authenticated;

/* ── what the desk writes after a decision ───────────────────── */

create or replace function public.record_gate_entry(
  p_code text,
  p_decision text,
  p_reason text default null,
  p_note text default null,
  p_name text default null,
  p_regno text default null,
  p_scanned text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email    text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_code     text := public.gate_code(p_code);
  v_decision text := lower(trim(coalesce(p_decision, '')));
  v_reason   text := nullif(lower(trim(coalesce(p_reason, ''))), '');
  v_note     text := nullif(trim(coalesce(p_note, '')), '');
  v_day      date := public.gate_day();
  v_id       text;
  v_name     text;
  v_verified boolean := false;
  v_row      uuid;
  v_entry    jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can record a scan at the gate';
  end if;
  if v_decision not in ('allow', 'deny') then
    raise exception 'a scan is either allow or deny';
  end if;

  if v_code is not null then
    select reg_id, lead_name,
           (status = 'Payment Verified & Confirmed' or paid_at is not null)
      into v_id, v_name, v_verified
      from public.registrations
     where upper(coalesce(payment_code, '')) = v_code
     limit 1;
  end if;

  if v_decision = 'allow' then
    if v_id is null then
      raise exception 'no pass carries that code';
    end if;
    if not v_verified then
      raise exception 'that pass is not paid yet — deny it as unpaid';
    end if;
  else
    if v_reason is null then
      raise exception 'say why the delegate is being denied';
    end if;
    if v_reason not in ('wrong_code', 'unpaid', 'not_a_delegate', 'other') then
      raise exception 'that is not one of the denial reasons';
    end if;
  end if;

  begin
    insert into public.gate_entries (
      pass_code, reg_id, event_day, decision, deny_reason, note,
      volunteer_email, volunteer_name, volunteer_regno, scanned_value
    ) values (
      v_code, v_id, v_day, v_decision,
      case when v_decision = 'deny' then v_reason end,
      v_note, v_email,
      nullif(trim(coalesce(p_name, '')), ''),
      nullif(trim(coalesce(p_regno, '')), ''),
      nullif(trim(coalesce(p_scanned, '')), '')
    )
    returning id into v_row;
  exception when unique_violation then
    -- The same pass already came in today. Nothing is written, and the caller
    -- is told what the first scan was so the desk can show it.
    v_row := null;
  end;

  if v_decision = 'allow' then
    if v_row is not null then
      update public.registrations
         set checked_in_at = coalesce(checked_in_at, now()),
             updated_at = now()
       where reg_id = v_id;
    end if;

    select jsonb_build_object(
             'at', g.created_at,
             'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email),
             'email', g.volunteer_email
           )
      into v_entry
      from public.gate_entries g
     where upper(coalesce(g.pass_code, '')) = v_code
       and g.event_day = v_day
       and g.decision = 'allow'
     order by g.created_at
     limit 1;

    return jsonb_build_object(
      'ok', true,
      'decision', 'allow',
      'day', v_day,
      'already', v_row is null,
      'entry', v_entry,
      'reg_id', v_id,
      'name', v_name
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'decision', 'deny',
    'day', v_day,
    'reason', v_reason,
    'id', v_row,
    'reg_id', v_id,
    'name', v_name
  );
end;
$function$;

revoke all on function public.record_gate_entry(text, text, text, text, text, text, text) from public;
grant execute on function public.record_gate_entry(text, text, text, text, text, text, text) to authenticated;

/* ── what the committee reads afterwards ─────────────────────── */

create or replace function public.gate_entries_for_day(p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_day    date := coalesce(p_day, public.gate_day());
  v_rows   jsonb;
  v_counts jsonb;
begin
  if not (public.is_volunteer() or public.is_console_member()) then
    raise exception 'only the gate team and the committee can read the gate log';
  end if;

  select coalesce(jsonb_agg(row order by row ->> 'at' desc), '[]'::jsonb)
    into v_rows
    from (
      select jsonb_build_object(
               'id', g.id,
               'code', g.pass_code,
               'reg_id', g.reg_id,
               'delegate', r.lead_name,
               'team', r.team_name,
               'college', r.college,
               'decision', g.decision,
               'reason', g.deny_reason,
               'note', g.note,
               'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email),
               'volunteer_email', g.volunteer_email,
               'regno', g.volunteer_regno,
               'at', g.created_at
             ) as row
        from public.gate_entries g
        left join public.registrations r on r.reg_id = g.reg_id
       where g.event_day = v_day
    ) q;

  select jsonb_build_object(
           'day', v_day,
           'allowed', count(*) filter (where decision = 'allow'),
           'denied', count(*) filter (where decision = 'deny'),
           'volunteers', count(distinct volunteer_email)
         )
    into v_counts
    from public.gate_entries
   where event_day = v_day;

  return jsonb_build_object('summary', v_counts, 'entries', v_rows);
end;
$function$;

revoke all on function public.gate_entries_for_day(date) from public;
grant execute on function public.gate_entries_for_day(date) to authenticated;

/* ── row level security ──────────────────────────────────────── */

alter table public.gate_entries enable row level security;

-- A signed-in volunteer may add a scan, but only under their own login: the
-- row's volunteer_email has to be the address in the JWT.
drop policy if exists gate_entries_volunteer_insert on public.gate_entries;
create policy gate_entries_volunteer_insert on public.gate_entries
  for insert to authenticated
  with check (
    public.is_volunteer()
    and volunteer_email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- The gate team sees the day it worked; the committee sees the gate log.
drop policy if exists gate_entries_read on public.gate_entries;
create policy gate_entries_read on public.gate_entries
  for select to authenticated
  using (public.is_volunteer() or public.is_console_member());

-- No update or delete policy on purpose: a scan is a record, not a draft.
