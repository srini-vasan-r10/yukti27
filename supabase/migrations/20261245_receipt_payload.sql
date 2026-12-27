-- ====================================================================
-- YUKTI '27 — everything a receipt needs, in one call
--
-- The receipt is now a PDF drawn on the server, so the numbers come from
-- the database and not from whatever the browser last had in memory.
-- Safe to run twice.
-- ====================================================================

create or replace function public.receipt_payload(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $function$
declare
  v_row     public.registrations%rowtype;
  v_arenas  jsonb;
  v_pays    jsonb;
  v_paid    numeric;
  v_payable numeric;
begin
  select * into v_row from public.registrations where reg_id = p_reg_id;
  if not found then raise exception 'no such docket'; end if;

  select coalesce(jsonb_agg(i.event_title order by i.event_title), '[]'::jsonb)
    into v_arenas
    from public.registration_items i
   where i.reg_id = p_reg_id;
  if v_arenas = '[]'::jsonb and coalesce(v_row.event_title, '') <> '' then
    v_arenas := jsonb_build_array(v_row.event_title);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'amount', p.amount,
           'method', p.method,
           'utr',    coalesce(p.utr, ''),
           'status', p.status,
           'at',     coalesce(p.verified_at, p.submitted_at, p.created_at)
         ) order by coalesce(p.verified_at, p.submitted_at, p.created_at)), '[]'::jsonb)
    into v_pays
    from public.payments p
   where p.reg_id = p_reg_id;

  v_paid    := public.docket_paid_amount(p_reg_id);
  v_payable := coalesce(v_row.payable_amount, 0);

  return jsonb_build_object(
    'reg_id',    v_row.reg_id,
    'code',      coalesce(nullif(v_row.payment_code, ''), v_row.reg_id),
    'name',      coalesce(v_row.lead_name, ''),
    'email',     coalesce(v_row.email, ''),
    'phone',     coalesce(v_row.phone, ''),
    'college',   coalesce(v_row.college, ''),
    'team_name', coalesce(v_row.team_name, ''),
    'arenas',    v_arenas,
    'payable',   v_payable,
    'paid',      v_paid,
    'balance',   greatest(v_payable - v_paid, 0),
    'status',    coalesce(v_row.status, ''),
    'verified',  (v_row.status = 'Payment Verified & Confirmed' or v_row.paid_at is not null),
    'issued_at', now(),
    'payments',  v_pays
  );
end;
$function$;

revoke all on function public.receipt_payload(text) from public, anon;
grant execute on function public.receipt_payload(text) to authenticated, service_role;
