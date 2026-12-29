-- ====================================================================
-- YUKTI '27 — the counter follows the volunteer's login
--
-- The desk hides the counters a login may not work, but the page is not the
-- authority: these three functions now refuse a scan from a volunteer login whose
-- role is a different counter. Committee members, the super admin and the old
-- shared Volunteer_N logins have no row in volunteer_logins and keep their access
-- exactly as before.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.volunteer_role_allows(p_counter text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  with me as (
    select v.role
      from public.volunteer_logins v
     where lower(v.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and v.active
     limit 1
  )
  select case
           when not exists (select 1 from me) then true
           else (select case p_counter
                          when 'gate' then me.role = 'gate'
                          when 'food' then me.role = 'food'
                          when 'arena' then me.role = 'arena'
                          when 'spot' then me.role = 'spot'
                          else false
                        end from me)
         end;
$$;

comment on function public.volunteer_role_allows(text) is
  'True when the caller may work this counter: a volunteer login only its own, everyone else anything (unchanged).';

CREATE OR REPLACE FUNCTION public.record_gate_entry(p_code text, p_decision text, p_reason text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_name text DEFAULT NULL::text, p_regno text DEFAULT NULL::text, p_scanned text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email     text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_code      text := public.gate_code(p_code);
  v_root_code text;
  v_decision  text := lower(trim(coalesce(p_decision, '')));
  v_reason    text := nullif(lower(trim(coalesce(p_reason, ''))), '');
  v_note      text := nullif(trim(coalesce(p_note, '')), '');
  v_day       date := public.gate_day();
  v_id        text;
  v_name      text;
  v_verified  boolean := false;
  v_row       uuid;
  v_entry     jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can record a scan at the gate';
  end if;
  -- the counter follows the login: a food login cannot open the gate.
  if not public.volunteer_role_allows('gate') then
    raise exception 'this login is not the gate counter';
  end if;
  if v_decision not in ('allow', 'deny') then
    raise exception 'a scan is either allow or deny';
  end if;

  if v_code is not null then
    select coalesce(r.root_reg_id, r.reg_id) into v_id
      from public.registrations r
     where upper(coalesce(r.payment_code, '')) = v_code
     limit 1;

    if v_id is not null then
      select lead_name,
             public.docket_is_paid(status, paid_at),
             upper(coalesce(payment_code, ''))
        into v_name, v_verified, v_root_code
        from public.registrations
       where reg_id = v_id;

      -- the entry belongs to the delegate, not to whichever code was scanned
      v_code := v_root_code;
    end if;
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
      'ok', true, 'decision', 'allow', 'day', v_day,
      'already', v_row is null, 'entry', v_entry,
      'reg_id', v_id, 'name', v_name
    );
  end if;

  return jsonb_build_object(
    'ok', true, 'decision', 'deny', 'day', v_day,
    'reason', v_reason, 'id', v_row,
    'reg_id', v_id, 'name', v_name
  );
end;
$function$

CREATE OR REPLACE FUNCTION public.issue_food_token(p_code text, p_issued integer DEFAULT NULL::integer, p_name text DEFAULT NULL::text, p_regno text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- the counter follows the login: a food login cannot open the gate.
  if not public.volunteer_role_allows('food') then
    raise exception 'this login is not the food counter';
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
$function$

CREATE OR REPLACE FUNCTION public.record_arena_entry(p_code text, p_arena_id text DEFAULT NULL::text, p_arena_title text DEFAULT NULL::text, p_decision text DEFAULT 'allow'::text, p_reason text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_name text DEFAULT NULL::text, p_regno text DEFAULT NULL::text, p_scanned text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- the counter follows the login: a food login cannot open the gate.
  if not public.volunteer_role_allows('arena') then
    raise exception 'this login is not the arena counter';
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
$function$

