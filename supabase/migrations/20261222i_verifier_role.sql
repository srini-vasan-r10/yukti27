-- YUKTI '27 — two kinds of volunteer, two counters. Safe to run twice.

create or replace function public.is_verifier()
returns boolean
language sql
stable
security definer
set search_path = 'public'
as $function$
  select exists (
    select 1 from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and r.role in ('verifier', 'super_admin', 'treasurer', 'joint_treasurer')
  );
$function$;

revoke all on function public.is_verifier() from public;
grant execute on function public.is_verifier() to authenticated;

create or replace function public.verify_payment(p_reg_id text, p_note text default null, p_name text default null, p_regno text default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_path  text;
  v_at    timestamptz := now();
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
  v_regno text := nullif(trim(coalesce(p_regno, '')), '');
  v_who   text;
  v_pass  jsonb;
begin
  if not public.is_verifier() then
    raise exception 'only a verification volunteer, a treasurer or the super admin can verify a payment';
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
