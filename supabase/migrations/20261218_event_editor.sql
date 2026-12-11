-- YUKTI '27 — the events team edits events from the console
--
-- Fees, team sizes, prize money and POC contacts change during the fest. They
-- live in the database now, so a change goes live on the public pages on the
-- next page load with no code change and no deploy. Every field written is
-- logged with who wrote it and when, so a wrong fee can be traced and undone.

create table if not exists public.event_overrides (
  event_id    text primary key,
  fee_amount  numeric(10, 2),
  team_label  text,
  team_min    integer,
  team_max    integer,
  prize       text,
  poc         text,
  updated_by  text,
  updated_at  timestamptz not null default now()
);

create table if not exists public.event_change_log (
  id         bigserial primary key,
  event_id   text not null,
  field      text not null,
  old_value  text,
  new_value  text,
  changed_by text,
  changed_at timestamptz not null default now()
);

alter table public.event_overrides enable row level security;
alter table public.event_change_log enable row level security;

-- The public site reads the overrides; it never writes them.
drop policy if exists event_overrides_public_read on public.event_overrides;
create policy event_overrides_public_read on public.event_overrides
  for select to anon, authenticated
  using (true);

drop policy if exists event_change_log_console_read on public.event_change_log;
create policy event_change_log_console_read on public.event_change_log
  for select to authenticated
  using (public.is_console_member());

/* ── who may edit events ─────────────────────────────────────── */

create or replace function public.can_edit_events()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and r.role in ('super_admin', 'events', 'president', 'vice_president')
  );
$$;

revoke all on function public.can_edit_events() from public;
grant execute on function public.can_edit_events() to authenticated;

/* ── the write ───────────────────────────────────────────────── */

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

  -- Only the fields that were sent are touched, and each one is logged with the
  -- value it replaced so the previous state can be restored.
  for v_key in select jsonb_object_keys(p_fields) loop
    v_val := nullif(trim(coalesce(p_fields ->> v_key, '')), '');
    v_oldval := case v_key
                  when 'fee_amount' then v_old.fee_amount::text
                  when 'team_label' then v_old.team_label
                  when 'team_min' then v_old.team_min::text
                  when 'team_max' then v_old.team_max::text
                  when 'prize' then v_old.prize
                  when 'poc' then v_old.poc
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

/* ── what the console shows ──────────────────────────────────── */

create or replace function public.event_changes(p_event_id text default null, p_limit integer default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_rows jsonb;
begin
  if not public.is_console_member() then
    raise exception 'only the committee can read the event history';
  end if;

  select coalesce(jsonb_agg(row order by row ->> 'changed_at' desc), '[]'::jsonb)
    into v_rows
    from (
      select jsonb_build_object(
               'event_id', l.event_id,
               'field', l.field,
               'old_value', l.old_value,
               'new_value', l.new_value,
               'changed_by', l.changed_by,
               'changed_at', l.changed_at
             ) as row
        from public.event_change_log l
       where p_event_id is null or l.event_id = p_event_id
       order by l.changed_at desc
       limit greatest(1, least(coalesce(p_limit, 60), 500))
    ) q;

  return v_rows;
end;
$function$;

revoke all on function public.event_changes(text, integer) from public;
grant execute on function public.event_changes(text, integer) to authenticated;
