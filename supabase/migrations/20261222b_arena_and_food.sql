-- ====================================================================
-- YUKTI '27 — the desk records three facts, not one
--
-- Scanning happens at the arena, not once at a gate. Each arena's events
-- team scans the delegate's pass, and that arena's entry is recorded; the
-- same pass may enter several arenas over the fest, but the same arena
-- cannot take the same delegate twice on the same day. The food token is
-- the third fact: the volunteer hands it over, ticks it and saves.
--
-- Food tokens are handed out once per docket, and the number handed over is
-- the number of members registered on it. The row records that count, so the
-- counter can be reconciled against what was issued.
--
-- Safe to run twice.
-- ====================================================================

/* ── 1. the arena on the scan log ─────────────────────────────── */

alter table public.gate_entries
  add column if not exists arena_id    text,   -- registration_items.event_id, e.g. 'emporia'
  add column if not exists arena_title text;   -- snapshot, so an old row still reads after a rename

comment on column public.gate_entries.arena_id is
  'The arena this scan was for. Null on a whole-gate scan and on every row written before arenas.';

-- The rule, in one index: a gate scan (arena null) is once per pass per day,
-- and an arena scan is once per pass per arena per day.
drop index if exists public.gate_entries_one_entry_per_day;
create unique index if not exists gate_entries_one_entry_per_day_arena
  on public.gate_entries (upper(pass_code), event_day, coalesce(upper(arena_id), ''))
  where decision = 'allow';

create index if not exists gate_entries_arena_idx
  on public.gate_entries (event_day, arena_id);

-- A pass that does not hold the arena is a denial with its own reason.
alter table public.gate_entries drop constraint if exists gate_entries_reason;
alter table public.gate_entries add constraint gate_entries_reason check (
  deny_reason is null
  or deny_reason in ('wrong_code', 'unpaid', 'not_a_delegate', 'wrong_arena', 'other')
);

/* ── 2. the food token ────────────────────────────────────────── */

create table if not exists public.food_tokens (
  id uuid primary key default gen_random_uuid(),
  pass_code text not null,
  reg_id text,
  event_day date not null,
  members integer not null default 1,   -- tokens handed over: the docket's member count
  volunteer_email text not null,
  volunteer_name text,
  volunteer_regno text,
  note text,
  created_at timestamptz not null default now()
);

comment on table public.food_tokens is
  'One row per food token handed over at the desk: who took it, when, on which fest day.';

create index if not exists food_tokens_day_idx
  on public.food_tokens (event_day, created_at desc);

-- Once per docket for the whole fest. If the rule ever becomes one per day,
-- add event_day to this index; nothing else changes.
drop index if exists public.food_tokens_one_per_day;
create unique index if not exists food_tokens_one_per_fest
  on public.food_tokens (upper(pass_code));

alter table public.food_tokens enable row level security;

drop policy if exists food_tokens_volunteer_insert on public.food_tokens;
create policy food_tokens_volunteer_insert on public.food_tokens
  for insert to authenticated
  with check (
    public.is_volunteer()
    and volunteer_email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

drop policy if exists food_tokens_read on public.food_tokens;
create policy food_tokens_read on public.food_tokens
  for select to authenticated
  using (public.is_volunteer() or public.is_console_member());

/* ── 3. what the desk reads after a scan ──────────────────────── */

create or replace function public.desk_lookup_pass(p_code text, p_arena_id text default null)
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
  v_arena jsonb;
  v_arenas jsonb;
  v_gate  jsonb;
  v_food  jsonb;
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

  -- the gate itself: once a day, arena null
  select jsonb_build_object('at', g.created_at,
                            'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email))
    into v_gate
    from public.gate_entries g
   where upper(coalesce(g.pass_code, '')) = v_code
     and g.event_day = v_day
     and g.decision = 'allow'
     and g.arena_id is null
   order by g.created_at
   limit 1;

  -- every arena this pass holds, with its state today and the days it was used
  select coalesce(jsonb_agg(row order by row ->> 'title'), '[]'::jsonb)
    into v_arenas
    from (
      select jsonb_build_object(
               'event_id', a ->> 'event_id',
               'title', a ->> 'title',
               'today', (
                 select jsonb_build_object(
                          'at', g.created_at,
                          'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email)
                        )
                   from public.gate_entries g
                  where upper(coalesce(g.pass_code, '')) = v_code
                    and g.decision = 'allow'
                    and upper(coalesce(g.arena_id, '')) = upper(coalesce(a ->> 'event_id', ''))
                    and g.event_day = v_day
                  order by g.created_at
                  limit 1
               ),
               'days', (
                 select coalesce(jsonb_agg(distinct g.event_day order by g.event_day), '[]'::jsonb)
                   from public.gate_entries g
                  where upper(coalesce(g.pass_code, '')) = v_code
                    and g.decision = 'allow'
                    and upper(coalesce(g.arena_id, '')) = upper(coalesce(a ->> 'event_id', ''))
               )
             ) as row
        from jsonb_array_elements(coalesce(v_pass -> 'arenas', '[]'::jsonb)) a
    ) q;

  if p_arena_id is not null then
    select row into v_arena
      from jsonb_array_elements(v_arenas) row
     where upper(coalesce(row ->> 'event_id', '')) = upper(p_arena_id)
     limit 1;
  end if;

  -- food: today's token and any earlier one, so either rule reads correctly
  select jsonb_build_object(
           'today', (
             select jsonb_build_object('at', f.created_at,
                                       'volunteer', coalesce(nullif(f.volunteer_name, ''), f.volunteer_email))
               from public.food_tokens f
              where upper(coalesce(f.pass_code, '')) = v_code
                and f.event_day = v_day
              order by f.created_at
              limit 1
           ),
           'any', (
             select jsonb_build_object('at', f.created_at, 'day', f.event_day, 'members', f.members,
                                       'volunteer', coalesce(nullif(f.volunteer_name, ''), f.volunteer_email))
               from public.food_tokens f
              where upper(coalesce(f.pass_code, '')) = v_code
              order by f.created_at
              limit 1
           ),
           'count', (select count(*) from public.food_tokens f
                      where upper(coalesce(f.pass_code, '')) = v_code)
         ) into v_food;

  return v_pass || jsonb_build_object(
    'code', v_code,
    'day', v_day,
    'arena', v_arena,
    'gate_today', v_gate,
    'arenas', v_arenas,
    'food', v_food,
    'entered_today', v_gate
  );
end;
$function$;

revoke all on function public.desk_lookup_pass(text, text) from public;
grant execute on function public.desk_lookup_pass(text, text) to authenticated;

/* ── 4. what the desk writes ──────────────────────────────────── */

create or replace function public.record_arena_entry(
  p_code text,
  p_arena_id text default null,
  p_arena_title text default null,
  p_decision text default 'allow',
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
  v_decision text := lower(trim(coalesce(p_decision, 'allow')));
  v_reason   text := nullif(lower(trim(coalesce(p_reason, ''))), '');
  v_note     text := nullif(trim(coalesce(p_note, '')), '');
  v_day      date := public.gate_day();
  v_id       text;
  v_name     text;
  v_verified boolean := false;
  v_holds    boolean := false;
  v_row      uuid;
  v_first    jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can record a scan at the gate';
  end if;
  if v_decision not in ('allow', 'deny') then
    raise exception 'a scan is either allow or deny';
  end if;
  if v_code is null then
    raise exception 'no pass code was read';
  end if;

  select reg_id, lead_name,
         (status = 'Payment Verified & Confirmed' or paid_at is not null)
    into v_id, v_name, v_verified
    from public.registrations
   where upper(coalesce(payment_code, '')) = v_code
   limit 1;

  if v_id is null then
    raise exception 'no pass carries that code';
  end if;

  if p_arena_id is not null then
    select exists (
      select 1 from public.registration_items i
       where i.reg_id = v_id
         and upper(coalesce(i.event_id, '')) = upper(p_arena_id)
    ) into v_holds;
    if not v_holds then
      v_decision := 'deny';
      v_reason := 'wrong_arena';
    end if;
  end if;

  if v_decision = 'allow' and not v_verified then
    v_decision := 'deny';
    v_reason := 'unpaid';
  end if;

  if v_decision = 'deny' and v_reason is null then
    raise exception 'say why the delegate is being denied';
  end if;

  begin
    insert into public.gate_entries (
      pass_code, reg_id, event_day, decision, deny_reason, note,
      volunteer_email, volunteer_name, volunteer_regno, scanned_value,
      arena_id, arena_title
    ) values (
      v_code, v_id, v_day, v_decision,
      case when v_decision = 'deny' then v_reason end,
      v_note, v_email,
      nullif(trim(coalesce(p_name, '')), ''),
      nullif(trim(coalesce(p_regno, '')), ''),
      nullif(trim(coalesce(p_scanned, '')), ''),
      nullif(trim(coalesce(p_arena_id, '')), ''),
      nullif(trim(coalesce(p_arena_title, '')), '')
    )
    returning id into v_row;
  exception when unique_violation then
    v_row := null;
  end;

  if v_decision = 'allow' then
    if v_row is not null and p_arena_id is null then
      update public.registrations
         set checked_in_at = coalesce(checked_in_at, now()),
             updated_at = now()
       where reg_id = v_id;
    end if;

    select jsonb_build_object(
             'at', g.created_at,
             'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email)
           )
      into v_first
      from public.gate_entries g
     where upper(coalesce(g.pass_code, '')) = v_code
       and g.event_day = v_day
       and g.decision = 'allow'
       and coalesce(upper(g.arena_id), '') = coalesce(upper(p_arena_id), '')
     order by g.created_at
     limit 1;

    return jsonb_build_object(
      'ok', true, 'decision', 'allow', 'day', v_day,
      'arena_id', p_arena_id, 'arena_title', p_arena_title,
      'already', v_row is null, 'entry', v_first,
      'reg_id', v_id, 'name', v_name
    );
  end if;

  return jsonb_build_object(
    'ok', v_decision = 'deny' and v_reason not in ('wrong_arena', 'unpaid'),
    'decision', 'deny', 'day', v_day, 'reason', v_reason,
    'arena_id', p_arena_id, 'arena_title', p_arena_title,
    'id', v_row, 'reg_id', v_id, 'name', v_name
  );
end;
$function$;

revoke all on function public.record_arena_entry(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.record_arena_entry(text, text, text, text, text, text, text, text, text) to authenticated;

create or replace function public.issue_food_token(
  p_code text,
  p_name text default null,
  p_regno text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_code  text := public.gate_code(p_code);
  v_day   date := public.gate_day();
  v_id    text;
  v_members integer;
  v_row   uuid;
  v_first jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can hand over a food token';
  end if;
  if v_code is null then
    raise exception 'no pass code was read';
  end if;

  select reg_id, greatest(1, coalesce(participants, 1)) into v_id, v_members
    from public.registrations
   where upper(coalesce(payment_code, '')) = v_code
   limit 1;
  if v_id is null then
    raise exception 'no pass carries that code';
  end if;

  begin
    insert into public.food_tokens (pass_code, reg_id, event_day, members, volunteer_email, volunteer_name, volunteer_regno, note)
    values (v_code, v_id, v_day, v_members, v_email,
            nullif(trim(coalesce(p_name, '')), ''),
            nullif(trim(coalesce(p_regno, '')), ''),
            nullif(trim(coalesce(p_note, '')), ''))
    returning id into v_row;
  exception when unique_violation then
    v_row := null;
  end;

  select jsonb_build_object(
           'at', f.created_at, 'day', f.event_day, 'members', f.members,
           'volunteer', coalesce(nullif(f.volunteer_name, ''), f.volunteer_email)
         )
    into v_first
    from public.food_tokens f
   where upper(coalesce(f.pass_code, '')) = v_code
   order by f.created_at
   limit 1;

  return jsonb_build_object('ok', true, 'day', v_day, 'members', v_members,
                            'already', v_row is null, 'token', v_first);
end;
$function$;

revoke all on function public.issue_food_token(text, text, text, text) from public;
grant execute on function public.issue_food_token(text, text, text, text) to authenticated;

/* ── 5. what the committee reads afterwards ───────────────────── */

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
  v_arenas jsonb;
begin
  if not (public.is_volunteer() or public.is_console_member()) then
    raise exception 'only the gate team and the committee can read the gate log';
  end if;

  select coalesce(jsonb_agg(row order by row ->> 'at' desc), '[]'::jsonb)
    into v_rows
    from (
      select jsonb_build_object(
               'id', g.id, 'code', g.pass_code, 'reg_id', g.reg_id,
               'delegate', r.lead_name, 'team', r.team_name, 'college', r.college,
               'arena_id', g.arena_id, 'arena', g.arena_title,
               'decision', g.decision, 'reason', g.deny_reason, 'note', g.note,
               'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email),
               'volunteer_email', g.volunteer_email, 'regno', g.volunteer_regno,
               'at', g.created_at
             ) as row
        from public.gate_entries g
        left join public.registrations r on r.reg_id = g.reg_id
       where g.event_day = v_day
    ) q;

  select coalesce(jsonb_agg(row order by row ->> 'arena'), '[]'::jsonb)
    into v_arenas
    from (
      select jsonb_build_object(
               'arena_id', g.arena_id, 'arena', g.arena_title,
               'allowed', count(*) filter (where g.decision = 'allow'),
               'denied', count(*) filter (where g.decision = 'deny')
             ) as row
        from public.gate_entries g
       where g.event_day = v_day and g.arena_id is not null
       group by g.arena_id, g.arena_title
    ) q;

  select jsonb_build_object(
           'day', v_day,
           'allowed', count(*) filter (where decision = 'allow'),
           'denied', count(*) filter (where decision = 'deny'),
           'volunteers', count(distinct volunteer_email),
           'food_tokens', (select count(*) from public.food_tokens where event_day = v_day)
         )
    into v_counts
    from public.gate_entries
   where event_day = v_day;

  return jsonb_build_object('summary', v_counts, 'by_arena', v_arenas, 'entries', v_rows);
end;
$function$;

revoke all on function public.gate_entries_for_day(date) from public;
grant execute on function public.gate_entries_for_day(date) to authenticated;
