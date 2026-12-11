-- YUKTI '27 — verification returns the screenshot path instead of deleting it
--
-- Supabase refuses a direct delete on storage.objects ("Direct deletion from
-- storage tables is not allowed"), so verify_payment() no longer tries. It
-- returns proof_path and the console deletes the file through the Storage API.
-- Attaching a proof now also records the method as UPI.

create or replace function public.verify_payment(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_path  text;
  v_ok    boolean;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active and r.role in ('super_admin','finance')
  ) into v_ok;
  if not v_ok then raise exception 'only the treasurer and the super admin can verify a payment'; end if;

  select payment_proof_path into v_path from public.registrations where reg_id = p_reg_id;

  update public.registrations
     set status = 'Payment Verified & Confirmed',
         paid_at = coalesce(paid_at, now()),
         verified_by = v_email,
         verified_at = now(),
         payment_proof_path = null,
         updated_at = now()
   where reg_id = p_reg_id;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id,
                            'status', 'Payment Verified & Confirmed',
                            'proof_path', v_path);
end;
$function$;

create or replace function public.attach_payment_proof(p_reg_id text, p_path text, p_utr text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_rows  integer;
begin
  if v_email = '' then raise exception 'sign in first'; end if;
  if coalesce(trim(p_utr), '') = '' then raise exception 'the UTR is required'; end if;
  if coalesce(trim(p_path), '') = '' then raise exception 'the screenshot is required'; end if;

  update public.registrations
     set utr = trim(p_utr),
         payment_proof_path = p_path,
         payment_proof_uploaded_at = now(),
         payment_method = 'UPI',
         status = 'Payment Submitted',
         updated_at = now()
   where reg_id = p_reg_id
     and lower(coalesce(email, '')) = v_email
     and status in ('Pending Payment', 'Payment Submitted');

  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'no pending docket found for this account'; end if;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'status', 'Payment Submitted');
end;
$function$;
