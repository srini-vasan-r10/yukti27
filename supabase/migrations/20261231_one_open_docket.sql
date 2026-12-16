-- ====================================================================
-- YUKTI '27 — one open docket per delegate
--
-- The family rule (20261230) keeps a delegate to one unpaid docket inside a
-- family, but a plain double submit makes two families, each rooted at itself,
-- so nothing saw it. This adds the delegate-level guard: a new docket is
-- refused while the same email already has one waiting for payment.
--
-- No unique index on the email: two real dockets already sit unpaid on one
-- account, and an index would refuse to build until those are settled. The
-- writer is the only path that creates dockets, so the guard is enough.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.submit_registration(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_reg    text := nullif(trim(coalesce(p->>'reg_id','')), '');
  v_root   text := nullif(trim(coalesce(p->>'root_reg_id','')), '');
  v_items  jsonb := case when jsonb_typeof(p->'items') = 'array' then p->'items' else '[]'::jsonb end;
  v_count  integer := jsonb_array_length(v_items);
  v_total  numeric := 0;
  v_status text := coalesce(nullif(trim(p->>'status'),''), 'Pending Payment');
  v_root_status text;
  v_root_paid   boolean;
  v_root_email  text;
  v_open        text;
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

  -- adding to an existing docket: same delegate, paid, nothing open, no repeats
  if v_root is not null and v_root <> v_reg then
    select coalesce(r.status, ''),
           public.docket_is_paid(r.status, r.paid_at),
           lower(coalesce(r.email, ''))
      into v_root_status, v_root_paid, v_root_email
      from public.registrations r
     where r.reg_id = v_root;

    if not found then raise exception 'that docket does not exist'; end if;
    if v_root_status = 'Cancelled' then raise exception 'that docket was cancelled'; end if;
    if v_root_email <> lower(trim(coalesce(p->>'email', ''))) then
      raise exception 'you can only add events to your own docket';
    end if;
    if not v_root_paid then
      raise exception 'that docket is not paid yet; finish its payment first';
    end if;
    if exists (
      select 1 from public.registrations o
       where coalesce(o.root_reg_id, o.reg_id) = v_root
         and o.reg_id <> v_reg
         and o.status in ('Pending Payment', 'Payment Submitted')
    ) then
      raise exception 'you already have a docket waiting for payment; finish or cancel it first';
    end if;
    if exists (
      select 1
        from public.registration_items i
        join public.registrations d on d.reg_id = i.reg_id
       where coalesce(d.root_reg_id, d.reg_id) = v_root
         and d.reg_id <> v_reg
         and coalesce(d.status, '') <> 'Cancelled'
         and i.event_id in (select item->>'event_id' from jsonb_array_elements(v_items) item)
    ) then
      raise exception 'that arena is already on your pass';
    end if;
  end if;

  -- One open docket per delegate account. Two submits a minute apart used to
  -- make two dockets, each the root of its own family, and the family rule
  -- never saw them. This catches that: a new docket is refused while the same
  -- account already has one waiting for payment.
  if not exists (select 1 from public.registrations e where e.reg_id = v_reg) then
    select o.reg_id into v_open
      from public.registrations o
     where lower(coalesce(o.email, '')) = lower(trim(coalesce(p->>'email', '')))
       and o.status in ('Pending Payment', 'Payment Submitted')
     order by o.created_at
     limit 1;
    if v_open is not null then
      raise exception 'You already have docket % waiting for payment. Pay it, or cancel it from your docket list, before starting another.', v_open;
    end if;
  end if;

  insert into public.registrations (
    reg_id, root_reg_id, event_id, event_title, fee_amount, payable_amount, participants,
    event_count, total_amount,
    lead_name, email, phone, college, academic_year, delegation_type,
    team_name, team_members, special_requirements, payment_method,
    transaction_ref, status
  ) values (
    v_reg,
    coalesce(v_root, v_reg),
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

  return jsonb_build_object('ok', true, 'reg_id', v_reg, 'root_reg_id', coalesce(v_root, v_reg),
                            'total', v_total, 'events', v_count);
end;
$function$;

revoke all on function public.submit_registration(jsonb) from public;
grant execute on function public.submit_registration(jsonb) to anon, authenticated;
