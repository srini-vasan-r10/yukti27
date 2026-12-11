-- YUKTI '27 — a volunteer's approval runs the whole chain
--
-- The volunteer page approves, copies the proof to Drive, writes the sheet row
-- and mails the pass in one press. Issuing and claiming the send were limited to
-- committee roles, so a volunteer's approval would have stopped at the pass.
-- Both now include the volunteer role; the claim is still the only thing that
-- can mail a pass, so nothing can be mailed twice.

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
       and r.role in ('super_admin','president','vice_president','finance','events','operations','volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts and volunteers can issue a pass'; end if;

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
     set pass_issued_at = coalesce(pass_issued_at, now()),
         updated_at = now()
   where reg_id = p_reg_id;

  return (
    select jsonb_build_object(
             'reg_id', r.reg_id, 'code', r.payment_code, 'name', r.lead_name,
             'email', r.email, 'team_name', r.team_name, 'verified', r.status = 'Payment Verified & Confirmed',
             'issued_at', r.pass_issued_at, 'participants', r.participants, 'amount', r.payable_amount,
             'arenas', coalesce((
               select jsonb_agg(jsonb_build_object('title', i.event_title, 'members', i.team_members) order by i.event_title)
                 from public.registration_items i where i.reg_id = r.reg_id), '[]'::jsonb))
      from public.registrations r where r.reg_id = p_reg_id
  );
end;
$function$;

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
  v_sent  timestamptz;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','finance','events','operations','volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts and volunteers can send a pass'; end if;

  update public.registrations
     set pass_sent_at = now(),
         pass_sent_to = trim(coalesce(p_to, email, '')),
         pass_issued_at = coalesce(pass_issued_at, now()),
         updated_at = now()
   where reg_id = p_reg_id
     and pass_sent_at is null
  returning pass_sent_at into v_sent;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('sent', false, 'already', true, 'reg_id', p_reg_id);
  end if;
  return jsonb_build_object('sent', true, 'already', false, 'reg_id', p_reg_id, 'sent_at', v_sent);
end;
$function$;

-- The approval timestamp comes back with the result, so the sheet row a
-- volunteer writes carries the database's clock, not the browser's.
create or replace function public.verify_payment(p_reg_id text, p_note text default null)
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
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin', 'finance', 'volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only a volunteer, the treasurer or the super admin can verify a payment'; end if;

  select payment_proof_path into v_path from public.registrations where reg_id = p_reg_id;

  update public.registrations
     set status = 'Payment Verified & Confirmed',
         paid_at = coalesce(paid_at, v_at),
         verified_by = v_email,
         verified_at = v_at,
         reviewed_by = v_email,
         reviewed_at = v_at,
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         payment_proof_path = null,
         updated_at = v_at
   where reg_id = p_reg_id;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id,
                            'status', 'Payment Verified & Confirmed',
                            'verified_by', v_email, 'verified_at', v_at,
                            'proof_path', v_path);
end;
$function$;
