-- ====================================================================
-- YUKTI '27 — the UTR the screenshot reader finds goes on the docket
--
-- The delegate only uploads a screenshot; the OCR in the browser reads the
-- UTR out of it and sends it with the proof. Until now p_utr was accepted and
-- ignored, so the number was thrown away. It is written here, and never
-- overwritten with a blank: a later send without a read keeps what is there.
--
-- A read that finds nothing is not an error: the proof still attaches, and the
-- console says plainly that no UTR was read, so it is never mistaken for a
-- matched payment.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.attach_payment_proof(p_reg_id text, p_path text, p_utr text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_rows  integer;
begin
  if v_email = '' then raise exception 'sign in first'; end if;
  if coalesce(trim(p_path), '') = '' then raise exception 'the screenshot is required'; end if;

  update public.registrations
     set payment_proof_path = p_path,
         payment_proof_uploaded_at = now(),
         utr = coalesce(nullif(regexp_replace(coalesce(p_utr, ''), '\D', '', 'g'), ''), utr),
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

revoke all on function public.attach_payment_proof(text, text, text) from public;
grant execute on function public.attach_payment_proof(text, text, text) to authenticated;
