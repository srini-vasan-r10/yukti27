-- YUKTI '27 — the desk works per member.
-- Names live in free text today, so docket_members gives them a home. Arena
-- ticks stay team level; gate and food become per member. Safe to run twice.

create table if not exists public.docket_members (
  id uuid primary key default gen_random_uuid(),
  reg_id text not null,
  member_no integer not null,
  name text not null,
  is_lead boolean not null default false,
  created_at timestamptz not null default now(),
  unique (reg_id, member_no)
);

alter table public.docket_members enable row level security;

drop policy if exists docket_members_read on public.docket_members;
create policy docket_members_read on public.docket_members
  for select to authenticated
  using (public.is_volunteer() or public.is_console_member());

create or replace function public.seed_docket_members(p_reg_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_lead  text;
  v_names text;
  v_count integer;
  v_have  integer;
  v_list  text[] := array[]::text[];
  v_name  text;
  v_no    integer := 0;
  i       integer;
begin
  if exists (select 1 from public.docket_members where reg_id = p_reg_id) then
    return (select count(*)::integer from public.docket_members where reg_id = p_reg_id);
  end if;

  select nullif(trim(coalesce(lead_name, '')), ''), coalesce(team_members, ''),
         greatest(1, coalesce(participants, 1))
    into v_lead, v_names, v_count
    from public.registrations where reg_id = p_reg_id;
  if not found then
    return 0;
  end if;

  v_no := 1;
  insert into public.docket_members (reg_id, member_no, name, is_lead)
  values (p_reg_id, 1, coalesce(v_lead, 'Member 1'), true);

  if length(trim(v_names)) > 0 then
    for i in 1..array_length(string_to_array(v_names, ','), 1) loop
      v_name := trim(split_part(v_names, ',', i));
      if v_name <> '' and lower(v_name) <> lower(coalesce(v_lead, '')) and not (v_name = any (v_list)) then
        v_list := v_list || v_name;
      end if;
    end loop;
  end if;

  foreach v_name in array v_list loop
    v_no := v_no + 1;
    insert into public.docket_members (reg_id, member_no, name) values (p_reg_id, v_no, v_name);
  end loop;

  v_have := v_no;
  while v_have < v_count loop
    v_have := v_have + 1;
    insert into public.docket_members (reg_id, member_no, name)
    values (p_reg_id, v_have, 'Member ' || v_have);
  end loop;

  return v_have;
end;
$function$;

revoke all on function public.seed_docket_members(text) from public;
grant execute on function public.seed_docket_members(text) to authenticated;

alter table public.gate_entries
  add column if not exists member_id uuid,
  add column if not exists member_name text;

alter table public.food_tokens
  add column if not exists member_id uuid,
  add column if not exists member_name text;

drop index if exists public.gate_entries_one_entry_per_day_arena;
create unique index if not exists gate_entries_one_entry_per_member
  on public.gate_entries (upper(pass_code), event_day, coalesce(upper(arena_id), ''), coalesce(member_id::text, ''))
  where decision = 'allow';

drop index if exists public.food_tokens_one_per_fest;
create unique index if not exists food_tokens_one_per_member
  on public.food_tokens (upper(pass_code), coalesce(member_id::text, ''));

create or replace function public.food_eligible_member(p_reg_id text, p_member_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_any boolean := false;
begin
  select coalesce(bool_or(coalesce(r.includes_coupon, true)), false)
    into v_any
    from public.registration_items i
    left join public.food_coupon_rules r on r.event_id = i.event_id
   where i.reg_id = p_reg_id
     and (
       nullif(trim(coalesce(i.team_members, '')), '') is null
       or position(lower(p_member_name) in lower(i.team_members)) > 0
     );

  if v_any then
    return true;
  end if;

  if not exists (select 1 from public.registration_items i where i.reg_id = p_reg_id) then
    select coalesce(r.includes_coupon, true) into v_any
      from public.registrations g
      left join public.food_coupon_rules r on r.event_id = g.event_id
     where g.reg_id = p_reg_id;
    return coalesce(v_any, false);
  end if;

  return false;
end;
$function$;

revoke all on function public.food_eligible_member(text, text) from public;
grant execute on function public.food_eligible_member(text, text) to authenticated;

create or replace function public.desk_lookup_pass(p_code text, p_arena_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_code    text := public.gate_code(p_code);
  v_id      text;
  v_day     date := public.gate_day();
  v_pass    jsonb;
  v_arena   jsonb;
  v_arenas  jsonb;
  v_gate    jsonb;
  v_members jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can scan a pass at the gate';
  end if;
  if v_code is null then
    return null;
  end if;

  select reg_id into v_id from public.registrations
   where upper(coalesce(payment_code, '')) = v_code limit 1;
  if v_id is null then
    return null;
  end if;

  perform public.seed_docket_members(v_id);
  v_pass := public.pass_payload(v_id);

  select jsonb_build_object('at', g.created_at,
           'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email))
    into v_gate
    from public.gate_entries g
   where upper(coalesce(g.pass_code, '')) = v_code and g.event_day = v_day
     and g.decision = 'allow' and g.arena_id is null and g.member_id is null
   order by g.created_at limit 1;

  select coalesce(jsonb_agg(row order by row ->> 'title'), '[]'::jsonb)
    into v_arenas
    from (
      select jsonb_build_object(
               'event_id', a ->> 'event_id',
               'title', a ->> 'title',
               'today', (
                 select jsonb_build_object('at', g.created_at,
                          'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email))
                   from public.gate_entries g
                  where upper(coalesce(g.pass_code, '')) = v_code and g.decision = 'allow'
                    and upper(coalesce(g.arena_id, '')) = upper(coalesce(a ->> 'event_id', ''))
                    and g.event_day = v_day
                  order by g.created_at limit 1
               )
             ) as row
        from jsonb_array_elements(coalesce(v_pass -> 'arenas', '[]'::jsonb)) a
    ) q;

  if p_arena_id is not null then
    select row into v_arena from jsonb_array_elements(v_arenas) row
     where upper(coalesce(row ->> 'event_id', '')) = upper(p_arena_id) limit 1;
  end if;

  select coalesce(jsonb_agg(row order by (row ->> 'member_no')::int), '[]'::jsonb)
    into v_members
    from (
      select jsonb_build_object(
               'id', m.id, 'member_no', m.member_no, 'name', m.name, 'is_lead', m.is_lead,
               'gate', (
                 select jsonb_build_object('at', g.created_at,
                          'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email))
                   from public.gate_entries g
                  where upper(coalesce(g.pass_code, '')) = v_code and g.decision = 'allow'
                    and g.event_day = v_day and g.arena_id is null and g.member_id = m.id
                  order by g.created_at limit 1
               ),
               'food', (
                 select jsonb_build_object('at', f.created_at, 'issued', f.issued,
                          'volunteer', coalesce(nullif(f.volunteer_name, ''), f.volunteer_email))
                   from public.food_tokens f
                  where upper(coalesce(f.pass_code, '')) = v_code and f.member_id = m.id
                  order by f.created_at limit 1
               ),
               'food_entitled', public.food_eligible_member(v_id, m.name)
             ) as row
        from public.docket_members m
       where m.reg_id = v_id
    ) q;

  return v_pass || jsonb_build_object(
    'code', v_code, 'day', v_day, 'arena', v_arena, 'gate_today', v_gate,
    'arenas', v_arenas, 'members', v_members, 'entered_today', v_gate
  );
end;
$function$;

revoke all on function public.desk_lookup_pass(text, text) from public;
grant execute on function public.desk_lookup_pass(text, text) to authenticated;

create or replace function public.mark_member(
  p_code text, p_member_id uuid, p_kind text, p_issued integer default 1,
  p_note text default null, p_name text default null, p_regno text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email  text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_code   text := public.gate_code(p_code);
  v_kind   text := lower(trim(coalesce(p_kind, '')));
  v_day    date := public.gate_day();
  v_id     text;
  v_member public.docket_members%rowtype;
  v_row    uuid;
  v_first  jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can mark a member at the gate';
  end if;
  if v_kind not in ('gate', 'food') then
    raise exception 'a member mark is either gate or food';
  end if;

  select reg_id into v_id from public.registrations
   where upper(coalesce(payment_code, '')) = v_code limit 1;
  if v_id is null then
    raise exception 'no pass carries that code';
  end if;

  select * into v_member from public.docket_members where id = p_member_id and reg_id = v_id;
  if not found then
    raise exception 'that person is not on this docket';
  end if;

  if v_kind = 'gate' then
    begin
      insert into public.gate_entries (pass_code, reg_id, event_day, decision,
        volunteer_email, volunteer_name, volunteer_regno, member_id, member_name)
      values (v_code, v_id, v_day, 'allow', v_email,
        nullif(trim(coalesce(p_name, '')), ''), nullif(trim(coalesce(p_regno, '')), ''),
        v_member.id, v_member.name)
      returning id into v_row;
    exception when unique_violation then
      v_row := null;
    end;

    select jsonb_build_object('at', g.created_at,
             'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email))
      into v_first
      from public.gate_entries g
     where upper(coalesce(g.pass_code, '')) = v_code and g.decision = 'allow'
       and g.event_day = v_day and g.arena_id is null and g.member_id = v_member.id
     order by g.created_at limit 1;

    return jsonb_build_object('ok', true, 'kind', 'gate', 'member', v_member.name,
                              'already', v_row is null, 'mark', v_first);
  end if;

  begin
    insert into public.food_tokens (pass_code, reg_id, event_day, members, eligible, issued,
      volunteer_email, volunteer_name, volunteer_regno, note, member_id, member_name)
    values (v_code, v_id, v_day, 1,
      case when public.food_eligible_member(v_id, v_member.name) then 1 else 0 end,
      greatest(0, coalesce(p_issued, 1)), v_email,
      nullif(trim(coalesce(p_name, '')), ''), nullif(trim(coalesce(p_regno, '')), ''),
      nullif(trim(coalesce(p_note, '')), ''), v_member.id, v_member.name)
    returning id into v_row;
  exception when unique_violation then
    v_row := null;
  end;

  select jsonb_build_object('at', f.created_at, 'issued', f.issued,
           'volunteer', coalesce(nullif(f.volunteer_name, ''), f.volunteer_email))
    into v_first
    from public.food_tokens f
   where upper(coalesce(f.pass_code, '')) = v_code and f.member_id = v_member.id
   order by f.created_at limit 1;

  return jsonb_build_object('ok', true, 'kind', 'food', 'member', v_member.name,
                            'already', v_row is null, 'mark', v_first);
end;
$function$;

revoke all on function public.mark_member(text, uuid, text, integer, text, text, text) from public;
grant execute on function public.mark_member(text, uuid, text, integer, text, text, text) to authenticated;
