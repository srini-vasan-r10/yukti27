-- YUKTI '27 — the payment queue belongs to the verification desk too.
CREATE OR REPLACE FUNCTION public.list_pending_payments()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rows jsonb;
begin
  if not (public.is_volunteer() or public.is_verifier()) then
    raise exception 'only a desk or verification volunteer can open the payment queue';
  end if;

  select coalesce(jsonb_agg(row order by row ->> 'submitted_at' desc), '[]'::jsonb)
    into v_rows
    from (
      select jsonb_build_object(
               'reg_id', r.reg_id,
               'code', r.payment_code,
               'name', r.lead_name,
               'email', r.email,
               'phone', r.phone,
               'college', r.college,
               'team_name', r.team_name,
               'event_title', r.event_title,
               'participants', r.participants,
               'amount', r.payable_amount,
               'method', r.payment_method,
               'utr', r.utr,
               'paid_to_handle', r.paid_to_handle,
               'paid_to_member', r.paid_to_member,
               'proof_path', r.payment_proof_path,
               'submitted_at', coalesce(r.payment_proof_uploaded_at, r.updated_at, r.created_at),
               'arenas', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'title', i.event_title,
                          'quantity', i.quantity,
                          'fee', i.fee_amount,
                          'members', i.team_members) order by i.event_title)
                   from public.registration_items i
                  where i.reg_id = r.reg_id
               ), '[]'::jsonb)
             ) as row
        from public.registrations r
       where r.status = 'Payment Submitted'
         and coalesce(r.payment_proof_path, '') <> ''
    ) q;

  return v_rows;
end;
$function$

