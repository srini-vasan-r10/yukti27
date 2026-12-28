-- YUKTI '27 — the payment proof is the screenshot alone.
--
-- A delegate used to type the UTR as well as sending the screenshot, and this
-- function refused a proof that had no UTR. The delegate now sends only the
-- screenshot: a committee member reads the payment off that screenshot and
-- matches it to the bank credit on the amount and the docket reference in the
-- UPI note.
--
-- p_utr stays in the signature, optional and unused, so a tab still running the
-- old payment panel (which posts it) is not refused on a missing argument. The
-- column registrations.utr stays in place, empty, so nothing that already reads
-- the table breaks; nothing writes it any more.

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
