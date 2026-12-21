-- YUKTI '27 — the desk remembers who was on which counter.
-- Safe to run twice.

create table if not exists public.desk_signins (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text,
  reg_no text,
  duty text not null,
  host text,
  at timestamptz not null default now()
);

create index if not exists desk_signins_at_idx on public.desk_signins (at desc);

alter table public.desk_signins enable row level security;

drop policy if exists desk_signins_insert on public.desk_signins;
create policy desk_signins_insert on public.desk_signins
  for insert to authenticated
  with check (
    public.is_volunteer()
    and email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

drop policy if exists desk_signins_read on public.desk_signins;
create policy desk_signins_read on public.desk_signins
  for select to authenticated
  using (public.is_volunteer() or public.is_console_member());

create or replace function public.desk_signin(p_duty text, p_name text default null, p_regno text default null, p_host text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_duty  text := lower(trim(coalesce(p_duty, '')));
  v_id    uuid;
begin
  if not (public.is_volunteer() or public.is_verifier()) then
    raise exception 'only a desk or verification volunteer signs in here';
  end if;
  if v_duty not in ('entry', 'food', 'arena', 'payments') then
    raise exception 'pick the counter you are working';
  end if;

  insert into public.desk_signins (email, display_name, reg_no, duty, host)
  values (v_email, nullif(trim(coalesce(p_name, '')), ''), nullif(trim(coalesce(p_regno, '')), ''),
          v_duty, nullif(trim(coalesce(p_host, '')), ''))
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'duty', v_duty, 'at', now());
end;
$function$;

revoke all on function public.desk_signin(text, text, text, text) from public;
grant execute on function public.desk_signin(text, text, text, text) to authenticated;

create or replace function public.desk_entry_days(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_code text := public.gate_code(p_code);
  v_days jsonb;
begin
  select coalesce(jsonb_agg(distinct g.event_day order by g.event_day), '[]'::jsonb)
    into v_days
    from public.gate_entries g
   where upper(coalesce(g.pass_code, '')) = v_code
     and g.decision = 'allow';
  return v_days;
end;
$function$;

revoke all on function public.desk_entry_days(text) from public;
grant execute on function public.desk_entry_days(text) to authenticated;
