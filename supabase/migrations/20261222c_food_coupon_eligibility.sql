-- ====================================================================
-- YUKTI '27 — how many ₹50 food coupons a docket is entitled to
--
-- His rule, settled: the coupon comes with the registration fee, and the
-- hackathon has no token system at all and is skipped. So the eligible count
-- is the number of paid members on the docket whose arenas are not the
-- hackathon — computed here, never typed by the volunteer.
--
-- The per-arena flag lives in a table so the console can change one arena
-- without a code change; the hackathon row is seeded off.
--
-- The desk still records what the volunteer actually handed over, so a
-- handout that does not match the entitlement shows up in the record
-- instead of being silently equal to it.
--
-- Safe to run twice.
-- ====================================================================

create table if not exists public.food_coupon_rules (
  event_id text primary key,
  includes_coupon boolean not null default true,
  note text
);

comment on table public.food_coupon_rules is
  'Whether an arena''s registration fee carries a ₹50 food coupon. Missing row means yes.';

alter table public.food_coupon_rules enable row level security;

drop policy if exists food_coupon_rules_read on public.food_coupon_rules;
create policy food_coupon_rules_read on public.food_coupon_rules
  for select to authenticated using (true);

drop policy if exists food_coupon_rules_console on public.food_coupon_rules;
create policy food_coupon_rules_console on public.food_coupon_rules
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

insert into public.food_coupon_rules (event_id, includes_coupon, note)
values ('hackathon-nexus', false, 'Hackathon has no token system: skipped entirely.')
on conflict (event_id) do nothing;

/* ── the count ────────────────────────────────────────────────── */

create or replace function public.food_eligible(p_reg_id text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_members integer;
  v_sum     integer;
begin
  select greatest(1, coalesce(participants, 1)) into v_members
    from public.registrations where reg_id = p_reg_id;

  select coalesce(sum(greatest(1, coalesce(i.quantity, 1))), 0)
    into v_sum
    from public.registration_items i
    left join public.food_coupon_rules r on r.event_id = i.event_id
   where i.reg_id = p_reg_id
     and coalesce(r.includes_coupon, true);

  -- a docket with no line items still carries one arena on the registration
  if v_sum = 0 then
    select case when coalesce(r.includes_coupon, true) then coalesce(v_members, 1) else 0 end
      into v_sum
      from public.registrations g
      left join public.food_coupon_rules r on r.event_id = g.event_id
     where g.reg_id = p_reg_id;
  end if;

  return coalesce(v_sum, 0);
end;
$function$;

revoke all on function public.food_eligible(text) from public;
grant execute on function public.food_eligible(text) to authenticated;

/* ── the row records what was handed over ─────────────────────── */

alter table public.food_tokens
  add column if not exists eligible integer not null default 0,
  add column if not exists issued integer not null default 0;

comment on column public.food_tokens.eligible is 'Coupons the docket is entitled to, computed at the desk.';
comment on column public.food_tokens.issued is 'Coupons the volunteer actually handed over.';

create or replace function public.issue_food_token(
  p_code text,
  p_issued integer default null,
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
  v_email    text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_code     text := public.gate_code(p_code);
  v_day      date := public.gate_day();
  v_id       text;
  v_members  integer;
  v_eligible integer;
  v_issued   integer;
  v_row      uuid;
  v_first    jsonb;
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

  v_eligible := public.food_eligible(v_id);
  v_issued := coalesce(p_issued, v_eligible);

  begin
    insert into public.food_tokens (
      pass_code, reg_id, event_day, members, eligible, issued,
      volunteer_email, volunteer_name, volunteer_regno, note
    ) values (
      v_code, v_id, v_day, v_members, v_eligible, v_issued, v_email,
      nullif(trim(coalesce(p_name, '')), ''),
      nullif(trim(coalesce(p_regno, '')), ''),
      nullif(trim(coalesce(p_note, '')), '')
    )
    returning id into v_row;
  exception when unique_violation then
    v_row := null;
  end;

  select jsonb_build_object(
           'at', f.created_at, 'day', f.event_day,
           'members', f.members, 'eligible', f.eligible, 'issued', f.issued,
           'volunteer', coalesce(nullif(f.volunteer_name, ''), f.volunteer_email)
         )
    into v_first
    from public.food_tokens f
   where upper(coalesce(f.pass_code, '')) = v_code
   order by f.created_at
   limit 1;

  return jsonb_build_object(
    'ok', true, 'day', v_day, 'members', v_members,
    'eligible', v_eligible,
    'issued', coalesce((v_first ->> 'issued')::int, v_issued),
    'already', v_row is null, 'token', v_first
  );
end;
$function$;

revoke all on function public.issue_food_token(text, integer, text, text, text) from public;
grant execute on function public.issue_food_token(text, integer, text, text, text) to authenticated;

/* ── the desk reads the entitlement before it hands anything over ── */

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

  select jsonb_build_object(
           'eligible', public.food_eligible(v_id),
           'members', greatest(1, coalesce((select participants from public.registrations where reg_id = v_id), 1)),
           'any', (
             select jsonb_build_object('at', f.created_at, 'day', f.event_day,
                                       'members', f.members, 'eligible', f.eligible, 'issued', f.issued,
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
