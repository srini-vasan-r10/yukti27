-- ====================================================================
-- YUKTI '27 — volunteer logins the super admin creates
--
-- Until now nothing created a volunteer account, so the desk could not be used.
-- The super admin now makes one from the console: a username, a password he
-- chooses, and one of four roles. He can read that password again later, even
-- after the volunteer changes it, so the password is stored as typed and the
-- volunteer's own change writes into the same column. He accepted that trade
-- explicitly; the table is therefore readable only through the functions below,
-- never through PostgREST, and the password is only ever returned to a super
-- admin.
--
-- Each volunteer is also a real Supabase auth user (username@volunteers.yuktitsm.com),
-- so the desk keeps its existing session, role checks and RLS. The auth user is
-- created here rather than through the admin API because the project has no
-- service-role key in this repo.
--
-- One live session per login: signing in mints a session id, stores it on the
-- row and returns it; a second sign-in overwrites it, so the older token stops
-- being accepted by volunteer_session_ok() on its next call.
--
-- Safe to run twice.
-- ====================================================================

create table if not exists public.volunteer_logins (
  id                uuid primary key default gen_random_uuid(),
  username          text not null unique,
  email             text not null unique,
  password_plain    text not null,
  role              text not null check (role in ('gate', 'food', 'arena', 'spot')),
  active            boolean not null default true,
  auth_user_id      uuid,
  session_id        text,
  session_started_at timestamptz,
  created_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.volunteer_logins enable row level security;
-- No policies on purpose: the functions below are the only way in.

comment on column public.volunteer_logins.password_plain is
  'Stored as typed so the super admin can hand it over again; see the header of 20261254.';

/* Who is calling. */
create or replace function public.volunteer_caller_role()
returns text
language sql
stable
security definer
set search_path to 'public'
as $function$
  select r.role
    from public.roles r
   where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
     and coalesce(r.is_active, true)
   limit 1;
$function$;

create or replace function public.volunteer_is_super_admin()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select public.volunteer_caller_role() = 'super_admin';
$function$;

/* Create one. Super admin only. */
create or replace function public.create_volunteer_login(p_username text, p_password text, p_role text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_email    text;
  v_id       uuid := gen_random_uuid();
  v_actor    text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.volunteer_is_super_admin() then
    raise exception 'Only the super admin can create a volunteer login.';
  end if;
  if v_username !~ '^[a-z0-9._-]{3,24}$' then
    raise exception 'A username is 3 to 24 characters: letters, numbers, dot, dash or underscore.';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Give the volunteer a password of at least six characters.';
  end if;
  if p_role not in ('gate', 'food', 'arena', 'spot') then
    raise exception 'Pick one role: gate, food, arena or spot.';
  end if;

  v_email := v_username || '@volunteers.yuktitsm.com';

  if exists (select 1 from public.volunteer_logins where username = v_username) then
    raise exception 'That username is already taken.';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'That username already has an account.';
  end if;

  -- instance_id and the token columns are what GoTrue looks a user up by: a row
  -- with instance_id NULL or the tokens NULL is refused as "invalid credentials".
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token,
    created_at, updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('volunteer_username', v_username, 'volunteer_role', p_role),
    '', '', '', '', '', '', '', '',
    now(), now()
  );

  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  insert into public.volunteer_logins (username, email, password_plain, role, auth_user_id, created_by)
  values (v_username, v_email, p_password, p_role, v_id, v_actor);

  return jsonb_build_object('ok', true, 'username', v_username, 'email', v_email, 'role', p_role);
end;
$function$;

/* The list. Super admin sees the passwords; President and VP see everything else. */
create or replace function public.volunteer_logins_list()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_role text := public.volunteer_caller_role();
begin
  if v_role not in ('super_admin', 'president', 'vice_president') then
    raise exception 'Only the super admin, the President and the Vice President can see volunteer logins.';
  end if;

  return jsonb_build_object('ok', true, 'can_edit', v_role = 'super_admin', 'logins',
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'username', v.username,
        'role', v.role,
        'active', v.active,
        'created_at', v.created_at,
        'created_by', v.created_by,
        'password', case when v_role = 'super_admin' then v.password_plain else null end
      ) order by v.created_at)
      from public.volunteer_logins v
    ), '[]'::jsonb));
end;
$function$;

/* Change a password. Super admin, or the volunteer changing their own. */
create or replace function public.set_volunteer_password(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_row public.volunteer_logins;
  v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Use at least six characters.';
  end if;
  select * into v_row from public.volunteer_logins where username = v_username;
  if not found then raise exception 'No such volunteer login.'; end if;

  if not public.volunteer_is_super_admin() and v_me <> v_row.email then
    raise exception 'You can only change your own password.';
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = v_row.auth_user_id;

  update public.volunteer_logins
     set password_plain = p_password,
         updated_at = now()
   where username = v_username;

  return jsonb_build_object('ok', true, 'username', v_username);
end;
$function$;

/* Change a role. Super admin only. */
create or replace function public.set_volunteer_role(p_username text, p_role text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
begin
  if not public.volunteer_is_super_admin() then
    raise exception 'Only the super admin can change a role.';
  end if;
  if p_role not in ('gate', 'food', 'arena', 'spot') then
    raise exception 'Pick one role: gate, food, arena or spot.';
  end if;
  update public.volunteer_logins
     set role = p_role, updated_at = now()
   where username = v_username;
  if not found then raise exception 'No such volunteer login.'; end if;
  return jsonb_build_object('ok', true, 'username', v_username, 'role', p_role);
end;
$function$;

/* One live session: called on sign-in, returns the id the desk must send back. */
create or replace function public.volunteer_start_session(p_username text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_row public.volunteer_logins;
  v_sid text := replace(gen_random_uuid()::text, '-', '');
  v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  select * into v_row from public.volunteer_logins where username = v_username;
  if not found then raise exception 'No such volunteer login.'; end if;
  if v_me <> v_row.email then
    raise exception 'That is not your login.';
  end if;
  if not v_row.active then
    raise exception 'This login has been switched off.';
  end if;

  update public.volunteer_logins
     set session_id = v_sid,
         session_started_at = now(),
         updated_at = now()
   where username = v_username;

  return jsonb_build_object('ok', true, 'username', v_username, 'role', v_row.role, 'session', v_sid);
end;
$function$;

/* Does this token still hold the only live session for that login? */
create or replace function public.volunteer_session_ok(p_username text, p_session text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1 from public.volunteer_logins v
     where v.username = lower(btrim(coalesce(p_username, '')))
       and v.active
       and v.session_id is not null
       and v.session_id = coalesce(p_session, '')
  );
$function$;

revoke all on function public.create_volunteer_login(text, text, text) from public;
revoke all on function public.volunteer_logins_list() from public;
revoke all on function public.set_volunteer_password(text, text) from public;
revoke all on function public.set_volunteer_role(text, text) from public;
revoke all on function public.volunteer_start_session(text) from public;
revoke all on function public.volunteer_session_ok(text, text) from public;
revoke all on function public.volunteer_caller_role() from public;
revoke all on function public.volunteer_is_super_admin() from public;

grant execute on function public.create_volunteer_login(text, text, text) to authenticated;
grant execute on function public.volunteer_logins_list() to authenticated;
grant execute on function public.set_volunteer_password(text, text) to authenticated;
grant execute on function public.set_volunteer_role(text, text) to authenticated;
grant execute on function public.volunteer_start_session(text) to authenticated;
grant execute on function public.volunteer_session_ok(text, text) to authenticated, anon;
grant execute on function public.volunteer_caller_role() to authenticated;
grant execute on function public.volunteer_is_super_admin() to authenticated;
