-- YUKTI '27 — the card carries the pass's entry days, and a desk-written gate
-- row (arena_id '') counts as an entry, so the card cannot say "already
-- entered today" and "not in yet" at the same time.
CREATE OR REPLACE FUNCTION public.desk_lookup_pass(p_code text, p_arena_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_code    text := public.gate_code(p_code);
  v_id      text;
  v_day     date := public.gate_day();
  v_pass    jsonb;
  v_days    jsonb;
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
  v_days := public.desk_entry_days(v_code);

  select jsonb_build_object('at', g.created_at,
           'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email))
    into v_gate
    from public.gate_entries g
   where upper(coalesce(g.pass_code, '')) = v_code and g.event_day = v_day
     and g.decision = 'allow' and coalesce(g.arena_id, '') = ''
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
                    and g.event_day = v_day and coalesce(g.arena_id, '') = '' and g.member_id = m.id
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
    'arenas', v_arenas, 'members', v_members, 'entry_days', v_days, 'entered_today', v_gate
  );
end;
$function$;

revoke all on function public.desk_lookup_pass(text, text) from public;
grant execute on function public.desk_lookup_pass(text, text) to authenticated;
