-- ====================================================================
-- YUKTI '27 — a cancelled or voided docket is not a paid pass
--
-- docket_is_paid() excluded only 'Voided', and record_arena_entry did not use it
-- at all, so a docket that was cancelled after its money came in (paid_at stays
-- set) could still be walked through the gate and into an arena. Both now treat a
-- cancelled or voided docket as unpaid, which is what the console shows too.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.docket_is_paid(p_status text, p_paid_at timestamp with time zone)
returns boolean
language sql
immutable
as $$
  select lower(coalesce(p_status, '')) not in ('voided', 'cancelled')
     and (coalesce(p_status, '') = 'Payment Verified & Confirmed' or p_paid_at is not null);
$$;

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
         public.docket_is_paid(status, paid_at)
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
