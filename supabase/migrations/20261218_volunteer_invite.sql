-- ====================================================================
-- YUKTI '27 — volunteers register themselves with an invite code
--
-- The desk needs volunteers without the committee adding each one by hand. A
-- code in site_config gates it: right code, a volunteer role is created for
-- that email; wrong code, a plain refusal and nothing created. The account
-- itself appears on the volunteer's first emailed sign-in code, so no password
-- ever has to be invented or shared.
--
-- Safe to run twice.
-- ====================================================================

alter table public.roles add column if not exists reg_no text;

insert into public.site_config (key, value) values ('volunteer_invite_code', 'YUKTI-VOL-WHW545')
on conflict (key) do nothing;

/** The code, for a super admin to read out to the desk. */
create or replace function public.volunteer_invite_code()
returns text
language plpgsql
security definer
set search_path = public
stable
as $function$
begin
  if not public.is_super_admin() then
    raise exception 'only the super admin can read the volunteer invite code';
  end if;
  return coalesce((select value from public.site_config where key = 'volunteer_invite_code'), '');
end;
$function$;
grant execute on function public.volunteer_invite_code() to authenticated;

/** A fresh code, for when the old one has been passed around too widely. */
create or replace function public.rotate_volunteer_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_code text;
begin
  if not public.is_super_admin() then
    raise exception 'only the super admin can change the volunteer invite code';
  end if;
  v_code := 'YUKTI-VOL-' || upper(substr(md5(random()::text), 1, 6));
  insert into public.site_config (key, value) values ('volunteer_invite_code', v_code)
  on conflict (key) do update set value = excluded.value;
  return v_code;
end;
$function$;
grant execute on function public.rotate_volunteer_invite_code() to authenticated;

/**
 * Register a volunteer against the invite code.
 *
 * It can only ever create the volunteer role: an email that already holds a
 * committee role is refused rather than overwritten, so a leaked code cannot
 * promote anyone or demote the committee.
 */
create or replace function public.register_volunteer(
  p_name text,
  p_reg_no text,
  p_email text,
  p_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name  text := trim(coalesce(p_name, ''));
  v_regno text := trim(coalesce(p_reg_no, ''));
  v_code  text := trim(coalesce(p_code, ''));
  v_good  text := coalesce((select value from public.site_config where key = 'volunteer_invite_code'), '');
  v_existing text;
begin
  if v_name = '' then raise exception 'your name is required'; end if;
  if v_regno = '' then raise exception 'your register number is required'; end if;
  if v_email = '' or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'that does not look like an email address';
  end if;

  -- One plain refusal for a wrong code, with no hint about the right one.
  if v_good = '' or lower(v_code) <> lower(v_good) then
    raise exception 'that invite code is not right. Ask the events team for the current one.';
  end if;

  select role into v_existing from public.roles where lower(email) = v_email limit 1;
  if v_existing is not null and v_existing <> 'volunteer' then
    raise exception 'this email already has a console role, so it cannot also register as a volunteer';
  end if;

  insert into public.roles (email, display_name, role, is_active, created_by, reg_no)
  values (v_email, v_name, 'volunteer', true, 'self-registered with the invite code', v_regno)
  on conflict (email) do update
    set display_name = excluded.display_name,
        role = 'volunteer',
        is_active = true,
        reg_no = excluded.reg_no;

  return jsonb_build_object('ok', true, 'email', v_email, 'name', v_name, 'role', 'volunteer');
end;
$function$;
grant execute on function public.register_volunteer(text, text, text, text) to anon, authenticated;
