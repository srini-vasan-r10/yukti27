-- ====================================================================
-- YUKTI '27 — the delegate's profile fields, and the team name window
--
-- Two changes the owner asked for on 29 December 2026:
--
-- 1. The profile step asks for a level, then a stream, then a course (each one
--    narrowing the next). Those three values belong on the docket, so the
--    console and the exports can see them. Until now the only study field the
--    docket carried was academic_year.
--
-- 2. A team's name stays editable from the delegate's own docket until 23:59
--    on the night before that team's first event day, then it locks. The
--    browser hides the button after that, but the rule is enforced here, in
--    set_team_name(), so a stale tab cannot slip a name in late.
--
-- submit_registration() is replaced with the live definition from
-- 20261231_one_open_docket.sql plus the three new columns. Nothing else in it
-- changes.
--
-- Safe to run twice.
-- ====================================================================

alter table public.registrations add column if not exists level  text;
alter table public.registrations add column if not exists stream text;
alter table public.registrations add column if not exists course text;

comment on column public.registrations.level  is 'Undergraduate / Postgraduate, as picked in the profile step';
comment on column public.registrations.stream is 'The stream under that level, e.g. Engineering, Management';
comment on column public.registrations.course is 'The course under that stream, e.g. B.E. / B.Tech, MBA';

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
    level, stream, course,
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
    nullif(p->>'level',''),
    nullif(p->>'stream',''),
    nullif(p->>'course',''),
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
    level                = coalesce(nullif(excluded.level,''), public.registrations.level),
    stream               = coalesce(nullif(excluded.stream,''), public.registrations.stream),
    course               = coalesce(nullif(excluded.course,''), public.registrations.course),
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

-- --------------------------------------------------------------------
-- The team name window.
--
-- A delegate may rename their own team until 23:59 on the night before the
-- team's first event day. The first event day is the earliest event_date among
-- the arenas on that docket; when no arena carries a date yet, the fest's own
-- first day (28 Jan 2027) is used, so the window is never accidentally open
-- forever. The team_enters_once trigger still refuses a name another docket
-- already holds.
-- --------------------------------------------------------------------
create or replace function public.set_team_name(p_reg_id text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt()->>'email', ''));
  v_name  text := btrim(coalesce(p_name, ''));
  v_row   public.registrations;
  v_day   date;
  v_cut   timestamptz;
begin
  if v_email = '' then
    raise exception 'Sign in to change a team name.';
  end if;
  if length(v_name) < 2 then
    raise exception 'A team name needs at least two characters.';
  end if;
  if length(v_name) > 40 then
    raise exception 'Keep the team name to 40 characters.';
  end if;

  select * into v_row from public.registrations where reg_id = p_reg_id;
  if not found then
    raise exception 'That docket does not exist.';
  end if;
  if lower(coalesce(v_row.email, '')) <> v_email then
    raise exception 'You can only change your own team name.';
  end if;
  if coalesce(v_row.status, '') = 'Cancelled' then
    raise exception 'That docket was cancelled.';
  end if;

  select min(e.event_date)
    into v_day
    from public.registration_items i
    join public.events e on e.id = i.event_id
   where i.reg_id = p_reg_id;
  v_day := coalesce(v_day, date '2027-01-28');
  v_cut := ((v_day::timestamp - interval '1 second') at time zone 'Asia/Kolkata');

  if now() >= v_cut then
    raise exception 'The team name locks at 11:59 pm on the night before your event day (% IST).',
      to_char(v_day, 'DD Mon YYYY');
  end if;

  update public.registrations
     set team_name = v_name,
         updated_at = now()
   where reg_id = p_reg_id;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'team_name', v_name,
                            'event_day', v_day, 'locks_at', v_cut);
end;
$function$;

revoke all on function public.set_team_name(text, text) from public;
grant execute on function public.set_team_name(text, text) to authenticated;

-- --------------------------------------------------------------------
-- The console reads the view, not the table, so the three new columns have to
-- be on it too. Appended at the end, which is the only change create or
-- replace view allows.
-- --------------------------------------------------------------------
create or replace view public.console_dockets as
 SELECT id,
    created_at,
    updated_at,
    reg_id,
    event_id,
    event_title,
    fee_amount,
        CASE
            WHEN can_read_finance() THEN payable_amount
            ELSE NULL::numeric
        END AS payable_amount,
    participants,
    lead_name,
    email,
    phone,
    college,
    academic_year,
    delegation_type,
    team_name,
    team_members,
    special_requirements,
        CASE
            WHEN can_read_finance() THEN payment_method
            ELSE NULL::text
        END AS payment_method,
        CASE
            WHEN can_read_finance() THEN transaction_ref
            ELSE NULL::text
        END AS transaction_ref,
    status,
        CASE
            WHEN can_read_finance() THEN verified_by
            ELSE NULL::text
        END AS verified_by,
        CASE
            WHEN can_read_finance() THEN verified_at
            ELSE NULL::timestamp with time zone
        END AS verified_at,
    event_count,
        CASE
            WHEN can_read_finance() THEN total_amount
            ELSE NULL::numeric
        END AS total_amount,
        CASE
            WHEN can_read_finance() THEN razorpay_order_id
            ELSE NULL::text
        END AS razorpay_order_id,
        CASE
            WHEN can_read_finance() THEN razorpay_payment_id
            ELSE NULL::text
        END AS razorpay_payment_id,
        CASE
            WHEN can_read_finance() THEN paid_at
            ELSE NULL::timestamp with time zone
        END AS paid_at,
        CASE
            WHEN can_read_finance() THEN payment_code
            ELSE NULL::text
        END AS payment_code,
        CASE
            WHEN can_read_finance() THEN utr
            ELSE NULL::text
        END AS utr,
        CASE
            WHEN can_read_finance() THEN payment_proof_path
            ELSE NULL::text
        END AS payment_proof_path,
        CASE
            WHEN can_read_finance() THEN payment_proof_uploaded_at
            ELSE NULL::timestamp with time zone
        END AS payment_proof_uploaded_at,
    pass_issued_at,
    pass_sent_at,
    pass_sent_to,
    checked_in_at,
        CASE
            WHEN can_read_finance() THEN review_note
            ELSE NULL::text
        END AS review_note,
        CASE
            WHEN can_read_finance() THEN reviewed_by
            ELSE NULL::text
        END AS reviewed_by,
        CASE
            WHEN can_read_finance() THEN reviewed_at
            ELSE NULL::timestamp with time zone
        END AS reviewed_at,
        CASE
            WHEN can_read_finance() THEN rejected_by
            ELSE NULL::text
        END AS rejected_by,
        CASE
            WHEN can_read_finance() THEN rejected_at
            ELSE NULL::timestamp with time zone
        END AS rejected_at,
        CASE
            WHEN can_read_finance() THEN reject_reason
            ELSE NULL::text
        END AS reject_reason,
        CASE
            WHEN can_read_finance() THEN paid_to_handle
            ELSE NULL::text
        END AS paid_to_handle,
        CASE
            WHEN can_read_finance() THEN paid_to_member
            ELSE NULL::text
        END AS paid_to_member,
        CASE
            WHEN can_read_finance() THEN reviewed_by_name
            ELSE NULL::text
        END AS reviewed_by_name,
        CASE
            WHEN can_read_finance() THEN reviewed_by_regno
            ELSE NULL::text
        END AS reviewed_by_regno,
    root_reg_id,
    voided_at,
    voided_by,
    voided_by_name,
    void_reason,
    handle_stamped_at,
    level,
    stream,
    course
   FROM registrations r
  WHERE is_console_member();
