-- ====================================================================
-- YUKTI '27 — the console can fill in a docket's details afterwards
--
-- The spot counter asks only what a pass needs, so the rest (college, team name
-- and members, level/stream/course, contact) is filled in later by the committee.
-- This is that edit, and it is deliberately narrow: the fields a delegate would
-- have typed, never money, never status. Every change writes one audit line with
-- the before and the after, so the committee can see who changed what.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.console_update_docket(
  p_reg_id text,
  p jsonb,
  p_actor_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_email   text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role    text;
  v_row     public.registrations;
  v_allowed text[] := array['lead_name','email','phone','college','team_name','team_members','level','stream','course'];
  v_key     text;
  v_before  jsonb := '{}'::jsonb;
  v_after   jsonb := '{}'::jsonb;
  v_new     text;
  v_old     text;
  v_changed integer := 0;
begin
  select r.role into v_role
    from public.roles r
   where lower(r.email) = v_email
     and r.is_active
     and r.role in ('super_admin','president','vice_president','events','operations')
   limit 1;
  if v_role is null then
    raise exception 'only the committee can change a docket''s details';
  end if;

  -- Nothing outside the allowed list, and nothing that touches money.
  for v_key in select jsonb_object_keys(coalesce(p, '{}'::jsonb)) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'a docket''s % cannot be changed here', v_key;
    end if;
  end loop;

  select * into v_row from public.registrations where reg_id = p_reg_id for update;
  if not found then raise exception 'no such docket'; end if;

  foreach v_key in array v_allowed loop
    if p ? v_key then
      v_new := nullif(trim(coalesce(p ->> v_key, '')), '');
      v_old := nullif(trim(coalesce(to_jsonb(v_row) ->> v_key, '')), '');
      if coalesce(v_new, '') <> coalesce(v_old, '') then
        v_before := v_before || jsonb_build_object(v_key, v_old);
        v_after  := v_after  || jsonb_build_object(v_key, v_new);
        v_changed := v_changed + 1;
      end if;
    end if;
  end loop;

  if v_changed = 0 then
    return jsonb_build_object('ok', true, 'changed', 0, 'reg_id', p_reg_id);
  end if;

  if v_after ? 'email' and coalesce(v_after ->> 'email', '') <> ''
     and (v_after ->> 'email') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'that email address does not look right';
  end if;

  update public.registrations r
     set lead_name    = coalesce(v_after ->> 'lead_name', r.lead_name),
         email        = coalesce(v_after ->> 'email', r.email),
         phone        = coalesce(v_after ->> 'phone', r.phone),
         college      = coalesce(v_after ->> 'college', r.college),
         team_name    = coalesce(v_after ->> 'team_name', r.team_name),
         team_members = coalesce(v_after ->> 'team_members', r.team_members),
         level        = coalesce(v_after ->> 'level', r.level),
         stream       = coalesce(v_after ->> 'stream', r.stream),
         course       = coalesce(v_after ->> 'course', r.course),
         updated_at   = now()
   where r.reg_id = p_reg_id;

  insert into public.console_audit (actor_email, actor_name, actor_role, action, target, detail)
  values (
    v_email,
    nullif(trim(coalesce(p_actor_name, '')), ''),
    v_role,
    'edit_docket',
    p_reg_id,
    jsonb_build_object(
      'code', v_row.payment_code,
      'delegate', v_row.lead_name,
      'before', v_before,
      'after', v_after
    )
  );

  return jsonb_build_object('ok', true, 'changed', v_changed, 'reg_id', p_reg_id,
                            'before', v_before, 'after', v_after);
end;
$$;

grant execute on function public.console_update_docket(text, jsonb, text) to authenticated;

comment on function public.console_update_docket(text, jsonb, text) is
  'Committee edit of a docket''s own details (never money or status), with one audit line holding the before and after.';
