-- ====================================================================
-- YUKTI '27 — a dead docket cannot walk through the gate or be verified.
--
-- 1. record_arena_entry() now says which kind of dead docket it is: a voided
--    docket is denied with reason 'voided', a cancelled one with 'cancelled',
--    instead of the catch-all 'unpaid'. The gate still refuses them; the record
--    now explains why.
-- 2. verify_payment() and issue_pass() refuse a voided or cancelled docket
--    outright. Before this, the console could verify a cancelled docket and mint
--    its pass.
-- 3. The old one-argument verify_payment(text) - which skipped the verifier
--    check altogether - is dropped.
-- 4. pass_state(code) gives the pass page the truth about a code: found, status,
--    verified, voided, cancelled, amount and arenas. The pass page used to draw
--    "PAID & VERIFIED" for any code at all, from URL parameters.
--
-- The function bodies for 1-3 were patched in place against the live database
-- (see the notes in the commit); this file records the pass_state addition and
-- the guard text so a fresh database ends up in the same shape.
-- ====================================================================

create or replace function public.pass_state(p_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_code   text := public.gate_code(p_code);
  v_row    public.registrations;
  v_arenas jsonb;
begin
  if v_code is null then
    return jsonb_build_object('found', false);
  end if;

  select * into v_row from public.registrations
   where upper(coalesce(payment_code, '')) = v_code
   limit 1;
  if not found then
    return jsonb_build_object('found', false, 'code', v_code);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('event_id', i.event_id, 'title', i.event_title) order by i.event_title), '[]'::jsonb)
    into v_arenas
    from public.registration_items i
   where i.reg_id = v_row.reg_id;

  return jsonb_build_object(
    'found', true,
    'code', v_code,
    'reg_id', v_row.reg_id,
    'name', v_row.lead_name,
    'college', v_row.college,
    'team_name', v_row.team_name,
    'status', v_row.status,
    'verified', public.docket_is_paid(v_row.status, v_row.paid_at),
    'voided', lower(coalesce(v_row.status, '')) = 'voided',
    'cancelled', lower(coalesce(v_row.status, '')) = 'cancelled',
    'amount', coalesce(v_row.payable_amount, v_row.total_amount, 0),
    'arenas', v_arenas
  );
end;
$function$;

revoke all on function public.pass_state(text) from public;
grant execute on function public.pass_state(text) to anon, authenticated;
