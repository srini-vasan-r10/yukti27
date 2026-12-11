-- ====================================================================
-- YUKTI '27 — multi-event registration
--
-- One docket (public.registrations) now carries many event line items
-- (public.registration_items) and a single payment for the total.
--
-- Run this in the Supabase SQL editor (project ospfuodcoyybtdgxbhar).
-- It is written to be safe to run twice: every object is created or
-- replaced only when it is missing, and submit_registration() is
-- replaced outright.
-- ====================================================================

-- 1. One row per event inside a docket --------------------------------
create table if not exists public.registration_items (
  id uuid primary key default gen_random_uuid(),
  reg_id text not null references public.registrations(reg_id) on delete cascade,
  event_id text not null,
  event_title text not null default '',
  fee_amount numeric not null default 0,
  quantity integer not null default 1,
  created_at timestamptz not null default now()
);

create index if not exists registration_items_reg_id_idx
  on public.registration_items (reg_id);

-- 2. Docket level facts for the new flow ------------------------------
alter table public.registrations
  add column if not exists event_count integer not null default 1,
  add column if not exists total_amount numeric,
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text,
  add column if not exists paid_at timestamptz;

create index if not exists registrations_razorpay_order_idx
  on public.registrations (razorpay_order_id);

-- 3. Row level security ----------------------------------------------
-- The public key may never read a docket or a line item. Committee
-- accounts (a row in public.roles) read them; writes happen only
-- through submit_registration() and the Razorpay edge function, both
-- of which run as the table owner and bypass RLS.
alter table public.registration_items enable row level security;

drop policy if exists registration_items_console_select on public.registration_items;
create policy registration_items_console_select on public.registration_items
  for select to authenticated
  using (public.is_console_member());

-- 4. The writer ------------------------------------------------------
-- p is the docket as before, plus "items": a JSON array of
--   { event_id, event_title, fee_amount, quantity }
-- The docket row and its line items are written in one transaction.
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

  insert into public.registration_items (reg_id, event_id, event_title, fee_amount, quantity)
  select v_reg,
         coalesce(item->>'event_id',''),
         coalesce(item->>'event_title',''),
         coalesce((item->>'fee_amount')::numeric, 0),
         coalesce((item->>'quantity')::int, 1)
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
