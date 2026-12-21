-- ====================================================================
-- YUKTI '27 — fixes from the security and defect scan
--
-- 1. A pass code could be guessed without limit: get_pass_by_code was open to
--    anon with no throttle, so anyone could walk the code space and read
--    delegates' names, colleges, teams and arenas. The lookup now goes through
--    pass_by_code(), which logs each attempt and stops a caller that tries too
--    many codes, and pass_payload / get_pass_by_code are no longer callable by
--    anon at all.
-- 2. Verifying a payment without mailing the pass left pass_issued_at empty, so
--    the console showed the pass as not issued. Verification now mints the code
--    and stamps pass_issued_at, the same way issuing does.
--
-- Safe to run twice.
-- ====================================================================

/* ── 1. the pass code is minted in one place ──────────────────── */

create or replace function public.mint_pass(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_root   text;
  v_name   text;
  v_team   boolean;
  v_prefix text;
  v_code   text;
  v_try    integer := 0;
begin
  select coalesce(nullif(r.root_reg_id, ''), r.reg_id),
         coalesce(nullif(trim(r.lead_name), ''), 'DELEGATE'),
         (coalesce(r.participants, 1) > 1 or coalesce(nullif(trim(r.team_members), ''), '') <> '')
    into v_root, v_name, v_team
    from public.registrations r
   where r.reg_id = p_reg_id;

  if v_root is null then raise exception 'no such docket'; end if;

  select payment_code into v_code from public.registrations where reg_id = v_root;

  if v_code is null or v_code = '' then
    v_prefix := upper(regexp_replace(v_name, '[^A-Za-z]+', '-', 'g'));
    v_prefix := trim(both '-' from v_prefix);
    if v_prefix = '' then v_prefix := 'DELEGATE'; end if;
    if length(v_prefix) > 18 then v_prefix := left(v_prefix, 18); v_prefix := trim(both '-' from v_prefix); end if;
    if v_team then v_prefix := v_prefix || '-TEAM'; end if;

    loop
      v_try := v_try + 1;
      v_code := v_prefix || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
      begin
        update public.registrations set payment_code = v_code, updated_at = now() where reg_id = v_root;
        exit;
      exception when unique_violation then
        if v_try > 8 then raise; end if;
      end;
    end loop;
  end if;

  update public.registrations
     set pass_issued_at = coalesce(pass_issued_at, now()),
         updated_at = now()
   where reg_id = p_reg_id;

  return (
    select jsonb_build_object(
             'reg_id', r.reg_id, 'code', v_code, 'name', r.lead_name,
             'issued_at', r.pass_issued_at, 'status', r.status)
      from public.registrations r where r.reg_id = p_reg_id
  );
end;
$function$;

revoke all on function public.mint_pass(text) from public;
grant execute on function public.mint_pass(text) to authenticated;

create or replace function public.issue_pass(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','treasurer','joint_treasurer','events','operations','volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts and volunteers can issue a pass'; end if;

  return public.mint_pass(p_reg_id);
end;
$function$;

revoke all on function public.issue_pass(text) from public;
grant execute on function public.issue_pass(text) to authenticated;

/* ── 2. verifying a payment issues the pass ───────────────────── */

create or replace function public.verify_payment(p_reg_id text, p_note text default null, p_name text default null, p_regno text default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_path  text;
  v_ok    boolean;
  v_at    timestamptz := now();
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
  v_regno text := nullif(trim(coalesce(p_regno, '')), '');
  v_who   text;
  v_pass  jsonb;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin', 'treasurer', 'joint_treasurer', 'volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only a volunteer, a treasurer or the super admin can verify a payment'; end if;

  if exists (select 1 from public.roles r where lower(r.email) = v_email and r.role = 'volunteer')
     and v_name is null then
    raise exception 'put your name in before approving';
  end if;

  v_who := coalesce(v_name || case when v_regno is null then '' else ' (' || v_regno || ')' end, v_email);

  select payment_proof_path into v_path from public.registrations where reg_id = p_reg_id;

  update public.registrations
     set status = 'Payment Verified & Confirmed',
         paid_at = coalesce(paid_at, v_at),
         verified_by = v_who,
         verified_at = v_at,
         reviewed_by = v_email,
         reviewed_by_name = v_name,
         reviewed_by_regno = v_regno,
         reviewed_at = v_at,
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         payment_proof_path = null,
         updated_at = v_at
   where reg_id = p_reg_id;

  -- The pass is real the moment the money is: mint the code and stamp the
  -- issue date here, so verifying without mailing still issues a pass.
  v_pass := public.mint_pass(p_reg_id);

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id,
                            'status', 'Payment Verified & Confirmed',
                            'verified_by', v_who, 'verified_at', v_at,
                            'proof_path', v_path,
                            'code', v_pass ->> 'code',
                            'issued_at', v_pass -> 'issued_at');
end;
$function$;

revoke all on function public.verify_payment(text, text, text, text) from public;
grant execute on function public.verify_payment(text, text, text, text) to authenticated;

/* ── 3. a pass code cannot be walked ──────────────────────────── */

create table if not exists public.pass_lookup_log (
  id bigserial primary key,
  ip text,
  code text,
  at timestamptz not null default now()
);

comment on table public.pass_lookup_log is
  'One row per attempt to open a pass by its code. Used to throttle guessing; pruned to the last day.';

create index if not exists pass_lookup_log_ip_idx on public.pass_lookup_log (ip, at desc);
create index if not exists pass_lookup_log_code_idx on public.pass_lookup_log (code, at desc);

alter table public.pass_lookup_log enable row level security;

create or replace function public.pass_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_headers jsonb;
  v_ip      text;
  v_code    text := upper(trim(coalesce(p_code, '')));
  v_hits    integer;
  v_id      text;
begin
  if v_code = '' or length(v_code) > 40 then
    return null;
  end if;

  begin
    v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;
  v_ip := nullif(trim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');

  delete from public.pass_lookup_log where at < now() - interval '1 day';

  select count(*) into v_hits
    from public.pass_lookup_log l
   where l.ip is not distinct from v_ip
     and l.at > now() - interval '10 minutes';
  if v_hits >= 40 then
    raise exception 'too many pass lookups from this connection; wait a minute' using errcode = 'P0001';
  end if;

  select count(*) into v_hits
    from public.pass_lookup_log l
   where l.ip is not distinct from v_ip
     and l.code = v_code
     and l.at > now() - interval '10 minutes';
  if v_hits >= 12 then
    return null;
  end if;

  insert into public.pass_lookup_log (ip, code) values (v_ip, v_code);

  select coalesce(r.root_reg_id, r.reg_id) into v_id
    from public.registrations r
   where upper(coalesce(r.payment_code, '')) = v_code
   limit 1;

  if v_id is null then
    return null;
  end if;

  return public.pass_payload(v_id);
end;
$function$;

revoke all on function public.pass_by_code(text) from public;
grant execute on function public.pass_by_code(text) to anon, authenticated;

revoke execute on function public.pass_payload(text) from anon;
revoke execute on function public.get_pass_by_code(text) from anon;
grant execute on function public.pass_payload(text) to authenticated;
grant execute on function public.get_pass_by_code(text) to authenticated;
