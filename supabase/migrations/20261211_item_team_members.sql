-- ====================================================================
-- YUKTI '27 — every arena keeps its own team roster
--
-- A delegate can enter several team arenas with a different team in each,
-- so the roster belongs to the line item, not to the docket. Safe to run
-- twice; it only adds the column and replaces the writer.
-- ====================================================================

alter table public.registration_items
  add column if not exists team_members text;

create or replace function public.submit_registration(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_reg   text := nullif(trim(coalesce(p->>'reg_id','')), '');
  v_items jsonb := case when jsonb_typeof(p->'items') = 'array' then p->'items' else '[]'::jsonb end;
  v_count integer := jsonb_array_length(v_items);
  v_total numeric := 0;
  v_status text := coalesce(nullif(trim(p->>'status'),''), 'Pending Payment');
begin
  if v_reg is null then raise exception 'reg_id is required'; end if;
  if coalesce(trim(p->>'lead_name'),'') = '' then raise exception 'lead_name is required'; end if;
  if coalesce(trim(p->>'email'),'') = '' then raise exception 'email is required'; end if;
  if v_count = 0 then raise exception 'at least one event is required'; end if;

  select coalesce(sum(coalesce((item->>'fee_amount')::numeric, 0) * coalesce((item->>'quantity')::int, 1)), 0)
    into v_total
    from jsonb_array_elements(v_items) as item;

  -- a browser may not certify its own payment
  if v_status not in ('Pending Payment','Payment Submitted') then
    v_status := 'Payment Submitted';
  end if;

  insert into public.registrations (
    reg_id, event_id, event_title, fee_amount, payable_amount, participants,
    event_count, total_amount,
    lead_name, email, phone, college, academic_year, delegation_type,
    team_name, team_members, special_requirements, payment_method,
    transaction_ref, status
  ) values (
    v_reg,
    nullif(v_items->0->>'event_id',''),
    coalesce(v_items->0->>'event_title',''),
    v_total, v_total,
    coalesce(nullif(p->>'participants','')::int, 1),
    v_count, v_total,
    p->>'lead_name',
    p->>'email',
    coalesce(p->>'phone',''),
    coalesce(p->>'college',''),
    nullif(p->>'academic_year',''),
    nullif(p->>'delegation_type',''),
    nullif(p->>'team_name',''),
    nullif(p->>'team_members',''),
    nullif(p->>'special_requirements',''),
    nullif(p->>'payment_method',''),
    coalesce(p->>'transaction_ref',''),
    v_status
  )
  on conflict (reg_id) do update set
    event_id             = excluded.event_id,
    event_title          = excluded.event_title,
    fee_amount           = excluded.fee_amount,
    payable_amount       = coalesce(excluded.payable_amount, public.registrations.payable_amount),
    total_amount         = coalesce(excluded.total_amount, public.registrations.total_amount),
    event_count          = excluded.event_count,
    participants         = excluded.participants,
    phone                = coalesce(nullif(excluded.phone,''), public.registrations.phone),
    college              = coalesce(nullif(excluded.college,''), public.registrations.college),
    team_name            = coalesce(nullif(excluded.team_name,''), public.registrations.team_name),
    team_members         = coalesce(nullif(excluded.team_members,''), public.registrations.team_members),
    special_requirements = coalesce(nullif(excluded.special_requirements,''), public.registrations.special_requirements),
    payment_method       = coalesce(nullif(excluded.payment_method,''), public.registrations.payment_method),
    transaction_ref      = coalesce(nullif(excluded.transaction_ref,''), public.registrations.transaction_ref),
    status               = case
                             when public.registrations.status = 'Payment Verified & Confirmed'
                               then public.registrations.status
                             else excluded.status
                           end,
    updated_at           = now();

  delete from public.registration_items where reg_id = v_reg;

  insert into public.registration_items (reg_id, event_id, event_title, fee_amount, quantity, team_members)
  select v_reg,
         coalesce(item->>'event_id',''),
         coalesce(item->>'event_title',''),
         coalesce((item->>'fee_amount')::numeric, 0),
         coalesce((item->>'quantity')::int, 1),
         nullif(item->>'team_members','')
    from jsonb_array_elements(v_items) as item;

  return jsonb_build_object('ok', true, 'reg_id', v_reg, 'total', v_total, 'events', v_count);
end;
$function$;

-- Only the API roles may call the writer, and only with a single jsonb.
revoke all on function public.submit_registration(jsonb) from public;
grant execute on function public.submit_registration(jsonb) to anon, authenticated;

-- 5. What the committee console reads --------------------------------
-- Convenience view: one row per docket with its events folded into a
-- single readable line. Security invoker keeps RLS in charge.
create or replace view public.docket_overview
with (security_invoker = true) as
select
  r.reg_id,
  r.created_at,
  r.lead_name,
  r.email,
  r.phone,
  r.college,
  r.team_name,
  r.team_members,
  r.participants,
  r.payable_amount,
  r.total_amount,
  r.event_count,
  r.payment_method,
  r.transaction_ref,
  r.status,
  r.razorpay_order_id,
  r.razorpay_payment_id,
  r.paid_at,
  coalesce(
    (select string_agg(i.event_title, ' · ' order by i.created_at)
       from public.registration_items i
      where i.reg_id = r.reg_id),
    r.event_title
  ) as event_titles
from public.registrations r;
