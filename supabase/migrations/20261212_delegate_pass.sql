-- YUKTI '27 — the delegate pass, issued when a human verifies the payment
--
-- Verifying a payment is the moment the pass exists. The pass carries the
-- delegate's name, arenas, team name, the payment code and a QR that the desk
-- scans. Issuing and sending are separate: issuing is idempotent, and sending
-- is claimed in the database first, so two committee members pressing the
-- button at once cannot mail the same delegate twice.

alter table public.registrations
  add column if not exists pass_issued_at timestamptz,
  add column if not exists pass_sent_at timestamptz,
  add column if not exists pass_sent_to text,
  add column if not exists checked_in_at timestamptz;

/* ── the payload a pass shows ─────────────────────────────────── */

create or replace function public.pass_payload(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_row   public.registrations%rowtype;
  v_arenas jsonb;
begin
  select * into v_row from public.registrations where reg_id = p_reg_id;
  if not found then raise exception 'no such docket'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'event_id', i.event_id,
           'title', i.event_title,
           'members', coalesce(i.team_members, '')
         ) order by i.event_title), '[]'::jsonb)
    into v_arenas
    from public.registration_items i
   where i.reg_id = p_reg_id;

  if v_arenas = '[]'::jsonb and coalesce(v_row.event_title, '') <> '' then
    v_arenas := jsonb_build_array(jsonb_build_object(
      'event_id', v_row.event_id,
      'title', v_row.event_title,
      'members', coalesce(v_row.team_members, '')
    ));
  end if;

  return jsonb_build_object(
    'reg_id', v_row.reg_id,
    'code', v_row.payment_code,
    'name', v_row.lead_name,
    'email', v_row.email,
    'phone', v_row.phone,
    'college', v_row.college,
    'team_name', v_row.team_name,
    'participants', v_row.participants,
    'amount', v_row.payable_amount,
    'status', v_row.status,
    'verified', (v_row.status = 'Payment Verified & Confirmed' or v_row.paid_at is not null),
    'issued_at', v_row.pass_issued_at,
    'sent_at', v_row.pass_sent_at,
    'checked_in_at', v_row.checked_in_at,
    'arenas', v_arenas
  );
end;
$function$;

revoke all on function public.pass_payload(text) from public;

/* ── the console issues a pass once the money is verified ─────── */

create or replace function public.issue_pass(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
  v_code  text;
  v_try   integer := 0;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','finance','events','operations')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts can issue a pass'; end if;

  select payment_code into v_code from public.registrations where reg_id = p_reg_id;
  if v_code is null or v_code = '' then
    loop
      v_try := v_try + 1;
      v_code := 'YKT-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
      begin
        update public.registrations set payment_code = v_code, updated_at = now() where reg_id = p_reg_id;
        exit;
      exception when unique_violation then
        if v_try > 8 then raise; end if;
      end;
    end loop;
  end if;

  update public.registrations
     set pass_issued_at = coalesce(pass_issued_at, now()), updated_at = now()
   where reg_id = p_reg_id;

  return public.pass_payload(p_reg_id);
end;
$function$;

revoke all on function public.issue_pass(text) from public;
grant execute on function public.issue_pass(text) to authenticated;

/* ── the pass itself, by code, for the desk and the delegate ──── */

create or replace function public.get_pass_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_id text;
begin
  select reg_id into v_id
    from public.registrations
   where upper(coalesce(payment_code, '')) = upper(trim(coalesce(p_code, '')))
   limit 1;
  if v_id is null then return null; end if;
  return public.pass_payload(v_id);
end;
$function$;

revoke all on function public.get_pass_by_code(text) from public;
grant execute on function public.get_pass_by_code(text) to anon, authenticated;

/* ── sending is claimed first, so a pass is never mailed twice ── */

create or replace function public.claim_pass_send(p_reg_id text, p_to text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
  v_rows  integer;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','finance','events','operations')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts can send a pass'; end if;

  update public.registrations
     set pass_sent_at = now(),
         pass_sent_to = trim(coalesce(p_to, email, '')),
         pass_issued_at = coalesce(pass_issued_at, now()),
         updated_at = now()
   where reg_id = p_reg_id
     and pass_sent_at is null;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('sent', false, 'already', true, 'reg_id', p_reg_id);
  end if;
  return jsonb_build_object('sent', true, 'already', false, 'reg_id', p_reg_id);
end;
$function$;

revoke all on function public.claim_pass_send(text, text) from public;
grant execute on function public.claim_pass_send(text, text) to authenticated;

-- A send that failed after the claim gives the claim back, so the button works
-- again instead of the pass looking sent when nothing left the building.
create or replace function public.release_pass_send(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','finance','events','operations')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts can change a pass'; end if;

  update public.registrations
     set pass_sent_at = null, pass_sent_to = null, updated_at = now()
   where reg_id = p_reg_id;
  return jsonb_build_object('ok', true, 'reg_id', p_reg_id);
end;
$function$;

revoke all on function public.release_pass_send(text) from public;
grant execute on function public.release_pass_send(text) to authenticated;

/* ── the desk scans the QR and checks the delegate in ─────────── */

create or replace function public.check_in_pass(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
  v_id    text;
  v_rows  integer;
  v_name  text;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','events','operations')
  ) into v_ok;
  if not v_ok then raise exception 'only the desk team can check a delegate in'; end if;

  select reg_id, lead_name into v_id, v_name
    from public.registrations
   where upper(coalesce(payment_code, '')) = upper(trim(coalesce(p_code, '')))
   limit 1;
  if v_id is null then raise exception 'no pass with that code'; end if;

  update public.registrations
     set checked_in_at = now(), updated_at = now()
   where reg_id = v_id and checked_in_at is null;

  get diagnostics v_rows = row_count;
  return jsonb_build_object('ok', true, 'reg_id', v_id, 'name', v_name,
                            'already', v_rows = 0, 'checked_in_at', now());
end;
$function$;

revoke all on function public.check_in_pass(text) from public;
grant execute on function public.check_in_pass(text) to authenticated;

/* ── one config value holds the mail provider key ─────────────── */

insert into public.site_config (key, value) values
  ('pass_mail_endpoint', ''),
  ('pass_mail_key', ''),
  ('pass_base_url', 'https://www.yuktitsm.com/p/')
on conflict (key) do nothing;
