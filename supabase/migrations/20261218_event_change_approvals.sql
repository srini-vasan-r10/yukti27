-- ====================================================================
-- YUKTI '27 — an events edit waits for approval before the site changes
--
-- There are many people on the events team and one of them changing a fee by
-- mistake goes live on the next page load. Now every edit is held: the request
-- is recorded with the value it would replace, two named people are told, and
-- only an approval writes it. That includes the super admin's own edits, which
-- he asked for by name.
--
-- The public site reads event_overrides and nothing else, so a pending request
-- can never show on a page: it does not touch that table until it is approved.
--
-- Safe to run twice.
-- ====================================================================

insert into public.site_config (key, value)
values ('event_approvers', 'naveenraj_2513161@tsm.ac.in,boumya@tsm.ac.in')
on conflict (key) do nothing;

create table if not exists public.event_change_requests (
  id            bigserial primary key,
  event_id      text not null,
  field         text not null,
  old_value     text,
  new_value     text,
  requested_by  text not null,
  requested_at  timestamptz not null default now(),
  status        text not null default 'Pending' check (status in ('Pending', 'Approved', 'Rejected')),
  decided_by    text,
  decided_at    timestamptz,
  decision_note text
);

create index if not exists event_change_requests_pending_idx
  on public.event_change_requests (status, requested_at);

alter table public.event_change_requests enable row level security;

drop policy if exists event_change_requests_console_read on public.event_change_requests;
create policy event_change_requests_console_read on public.event_change_requests
  for select to authenticated
  using (public.is_console_member());

/** Who may approve: the two named people, plus the super admin for other people's edits. */
create or replace function public.can_approve_event_changes()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select exists (
    select 1 from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and (
         r.role = 'super_admin'
         or lower(r.email) in (
           select lower(btrim(x)) from unnest(string_to_array(
             coalesce((select value from public.site_config where key = 'event_approvers'), ''), ',')) as x
         )
       )
  );
$function$;
grant execute on function public.can_approve_event_changes() to authenticated;

/** The current value of one field, so a request can show what it replaces. */
create or replace function public.event_field_value(p_event_id text, p_field text)
returns text
language sql
stable
security definer
set search_path = public
as $function$
  select case p_field
           when 'fee_amount' then o.fee_amount::text
           when 'team_label' then o.team_label
           when 'team_min'   then o.team_min::text
           when 'team_max'   then o.team_max::text
           when 'prize'      then o.prize
           when 'poc'        then o.poc
           when 'rounds'     then o.rounds::text
           else null
         end
    from (select * from public.event_overrides where event_id = p_event_id) o;
$function$;
grant execute on function public.event_field_value(text, text) to authenticated;

/**
 * Record an edit instead of applying it.
 *
 * One row per changed field, so an approver can accept a fee and refuse a POC
 * in the same submission. Returns the number of requests created.
 */
create or replace function public.request_event_change(p_event_id text, p_fields jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_key   text;
  v_new   text;
  v_old   text;
  v_count integer := 0;
begin
  if not public.can_edit_events() then
    raise exception 'only the events team, the president, the vice president and the super admin can propose an event change';
  end if;
  if coalesce(trim(p_event_id), '') = '' then raise exception 'which event?'; end if;

  for v_key in select jsonb_object_keys(p_fields) loop
    v_new := nullif(trim(coalesce(p_fields ->> v_key, '')), '');
    if v_key = 'rounds' then
      v_new := case when jsonb_typeof(p_fields -> 'rounds') = 'array' then (p_fields -> 'rounds')::text else null end;
    end if;
    v_old := public.event_field_value(p_event_id, v_key);

    if v_old is distinct from v_new then
      insert into public.event_change_requests (event_id, field, old_value, new_value, requested_by)
      values (p_event_id, v_key, v_old, v_new, v_email);
      v_count := v_count + 1;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'pending', v_count, 'event_id', p_event_id);
end;
$function$;
grant execute on function public.request_event_change(text, jsonb) to authenticated;

/**
 * Approve or reject one request.
 *
 * Approving writes the value through the same function the editor used, so the
 * change log gains a row naming the approver. Nobody may decide their own.
 */
create or replace function public.decide_event_change(p_id bigint, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_req   public.event_change_requests;
  v_fields jsonb;
begin
  if not public.can_approve_event_changes() then
    raise exception 'only the named approvers or the super admin can decide an event change';
  end if;

  select * into v_req from public.event_change_requests where id = p_id;
  if not found then raise exception 'that request does not exist'; end if;
  if v_req.status <> 'Pending' then raise exception 'that request was already %', lower(v_req.status); end if;
  if lower(coalesce(v_req.requested_by, '')) = v_email then
    raise exception 'you cannot decide your own change';
  end if;

  if p_approve then
    if v_req.field = 'rounds' then
      v_fields := jsonb_build_object('rounds', coalesce(v_req.new_value::jsonb, '[]'::jsonb));
    else
      v_fields := jsonb_build_object(v_req.field, coalesce(v_req.new_value, ''));
    end if;
    perform public.save_event_override(v_req.event_id, v_fields);
    update public.event_change_requests
       set status = 'Approved', decided_by = v_email, decided_at = now(),
           decision_note = nullif(trim(coalesce(p_note, '')), '')
     where id = p_id;
  else
    update public.event_change_requests
       set status = 'Rejected', decided_by = v_email, decided_at = now(),
           decision_note = nullif(trim(coalesce(p_note, '')), '')
     where id = p_id;
  end if;

  return jsonb_build_object('ok', true, 'id', p_id, 'status', case when p_approve then 'Approved' else 'Rejected' end);
end;
$function$;
grant execute on function public.decide_event_change(bigint, boolean, text) to authenticated;

/** The queue: pending first, then the last few decisions. */
create or replace function public.event_change_queue(p_limit integer default 60)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $function$
begin
  if not public.is_console_member() then
    raise exception 'only the committee can see the change queue';
  end if;
  return jsonb_build_object(
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'event_id', q.event_id, 'field', q.field,
               'old_value', q.old_value, 'new_value', q.new_value,
               'requested_by', q.requested_by, 'requested_at', q.requested_at) order by q.requested_at)
        from public.event_change_requests q where q.status = 'Pending'), '[]'::jsonb),
    'decided', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'event_id', q.event_id, 'field', q.field,
               'old_value', q.old_value, 'new_value', q.new_value,
               'requested_by', q.requested_by, 'status', q.status,
               'decided_by', q.decided_by, 'decided_at', q.decided_at,
               'decision_note', q.decision_note) order by q.decided_at desc)
        from (select * from public.event_change_requests
               where status <> 'Pending' order by decided_at desc limit greatest(1, p_limit)) q), '[]'::jsonb),
    'can_approve', public.can_approve_event_changes(),
    'me', lower(coalesce(auth.jwt() ->> 'email', ''))
  );
end;
$function$;
grant execute on function public.event_change_queue(integer) to authenticated;
