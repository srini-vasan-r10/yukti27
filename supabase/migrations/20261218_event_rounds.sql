-- ====================================================================
-- YUKTI '27 — rounds become editable by the events team
--
-- Rounds were the only part of an event the console could not touch: they live
-- in the static dataset, so correcting a round name needed a code change. The
-- audit found eleven events whose rounds disagree with the brochure, which is
-- exactly the case this is for.
--
-- A round is { "name": "...", "desc": "..." }, the same shape the site already
-- renders, so an override needs no other change downstream.
--
-- Safe to run twice.
-- ====================================================================

alter table public.event_overrides
  add column if not exists rounds jsonb;

create or replace function public.save_event_override(p_event_id text, p_fields jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_old   public.event_overrides;
  v_new   public.event_overrides;
  v_key   text;
  v_val   text;
  v_oldval text;
begin
  if not public.can_edit_events() then
    raise exception 'only the events team, the president, the vice president and the super admin can change an event';
  end if;
  if coalesce(trim(p_event_id), '') = '' then
    raise exception 'which event?';
  end if;

  select * into v_old from public.event_overrides where event_id = p_event_id;

  insert into public.event_overrides as e (event_id, updated_by, updated_at)
  values (p_event_id, v_email, now())
  on conflict (event_id) do update set updated_by = excluded.updated_by, updated_at = now();

  for v_key in select jsonb_object_keys(p_fields) loop
    v_val := nullif(trim(coalesce(p_fields ->> v_key, '')), '');
    v_oldval := case v_key
                  when 'fee_amount' then v_old.fee_amount::text
                  when 'team_label' then v_old.team_label
                  when 'team_min' then v_old.team_min::text
                  when 'team_max' then v_old.team_max::text
                  when 'prize' then v_old.prize
                  when 'poc' then v_old.poc
                  when 'rounds' then v_old.rounds::text
                  else null
                end;

    if v_key = 'fee_amount' then
      update public.event_overrides set fee_amount = v_val::numeric where event_id = p_event_id;
    elsif v_key = 'team_label' then
      update public.event_overrides set team_label = v_val where event_id = p_event_id;
    elsif v_key = 'team_min' then
      update public.event_overrides set team_min = v_val::integer where event_id = p_event_id;
    elsif v_key = 'team_max' then
      update public.event_overrides set team_max = v_val::integer where event_id = p_event_id;
    elsif v_key = 'prize' then
      update public.event_overrides set prize = v_val where event_id = p_event_id;
    elsif v_key = 'poc' then
      update public.event_overrides set poc = v_val where event_id = p_event_id;
    elsif v_key = 'rounds' then
      -- an empty array clears the override and falls back to the dataset
      update public.event_overrides
         set rounds = case when jsonb_typeof(p_fields -> 'rounds') = 'array'
                           then p_fields -> 'rounds' else null end
       where event_id = p_event_id;
      v_val := case when jsonb_typeof(p_fields -> 'rounds') = 'array'
                    then (p_fields -> 'rounds')::text else null end;
    else
      raise exception 'unknown field %', v_key;
    end if;

    if v_oldval is distinct from v_val then
      insert into public.event_change_log (event_id, field, old_value, new_value, changed_by)
      values (p_event_id, v_key, v_oldval, v_val, v_email);
    end if;
  end loop;

  select * into v_new from public.event_overrides where event_id = p_event_id;
  return to_jsonb(v_new);
end;
$function$;

revoke all on function public.save_event_override(text, jsonb) from public;
grant execute on function public.save_event_override(text, jsonb) to authenticated;
