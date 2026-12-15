-- ====================================================================
-- YUKTI '27 — a delegate who has paid can add more arenas
--
-- One delegate, one identity, several payments. The first docket a delegate
-- books becomes the root of a family; every later docket points at it with
-- root_reg_id and keeps its own payment code, UTR, receipt and verification.
-- The pass, the gate and the console read the family through the root, so a
-- delegate who adds an arena never becomes two people at the door.
--
-- Safe to run twice: every object is created or replaced only when missing.
-- ====================================================================

-- 1. the root ---------------------------------------------------------
alter table public.registrations add column if not exists root_reg_id text;

update public.registrations
   set root_reg_id = reg_id
 where root_reg_id is null;

create or replace function public.docket_keep_root()
returns trigger
language plpgsql
as $function$
begin
  if tg_op = 'INSERT' then
    new.root_reg_id := coalesce(nullif(trim(new.root_reg_id), ''), new.reg_id);
  else
    -- the root is set once and never moves: a printed pass must keep working
    new.root_reg_id := coalesce(nullif(trim(old.root_reg_id), ''), old.reg_id);
  end if;
  return new;
end;
$function$;

drop trigger if exists docket_keep_root on public.registrations;
create trigger docket_keep_root
  before insert or update on public.registrations
  for each row execute function public.docket_keep_root();

create index if not exists registrations_root_idx
  on public.registrations (root_reg_id);

-- A delegate may hold one docket waiting for payment at a time, not two.
create unique index if not exists registrations_one_open_per_root
  on public.registrations (root_reg_id)
  where status in ('Pending Payment', 'Payment Submitted');

-- 2. helpers ----------------------------------------------------------
create or replace function public.docket_root(p_reg_id text)
returns text
language sql
stable
security definer
set search_path = public
as $function$
  select coalesce(nullif(trim(r.root_reg_id), ''), r.reg_id)
    from public.registrations r
   where r.reg_id = p_reg_id
   limit 1;
$function$;

grant execute on function public.docket_root(text) to anon, authenticated;

create or replace function public.docket_is_paid(p_status text, p_paid_at timestamptz)
returns boolean
language sql
immutable
as $function$
  select coalesce(p_status, '') = 'Payment Verified & Confirmed' or p_paid_at is not null;
$function$;

grant execute on function public.docket_is_paid(text, timestamptz) to anon, authenticated;

-- 3. the writer learns about families --------------------------------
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

-- 4. the pass speaks for the whole family ----------------------------
create or replace function public.pass_payload(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_root    text;
  v_row     public.registrations%rowtype;
  v_arenas  jsonb;
  v_pending jsonb;
  v_amount  numeric := 0;
  v_family  jsonb;
begin
  v_root := public.docket_root(p_reg_id);
  if v_root is null then raise exception 'no such docket'; end if;

  select * into v_row from public.registrations where reg_id = v_root;

  select coalesce(jsonb_agg(a order by a->>'title'), '[]'::jsonb)
    into v_arenas
    from (
      select distinct jsonb_build_object(
               'event_id', i.event_id,
               'title', i.event_title,
               'members', coalesce(i.team_members, '')
             ) as a
        from public.registration_items i
        join public.registrations d on d.reg_id = i.reg_id
       where coalesce(d.root_reg_id, d.reg_id) = v_root
         and coalesce(d.status, '') <> 'Cancelled'
         and public.docket_is_paid(d.status, d.paid_at)
    ) s;

  select coalesce(jsonb_agg(a order by a->>'title'), '[]'::jsonb)
    into v_pending
    from (
      select distinct jsonb_build_object(
               'event_id', i.event_id,
               'title', i.event_title,
               'members', coalesce(i.team_members, '')
             ) as a
        from public.registration_items i
        join public.registrations d on d.reg_id = i.reg_id
       where coalesce(d.root_reg_id, d.reg_id) = v_root
         and coalesce(d.status, '') <> 'Cancelled'
         and not public.docket_is_paid(d.status, d.paid_at)
    ) s;

  if v_arenas = '[]'::jsonb and coalesce(v_row.event_title, '') <> '' then
    v_arenas := jsonb_build_array(jsonb_build_object(
      'event_id', v_row.event_id,
      'title', v_row.event_title,
      'members', coalesce(v_row.team_members, '')
    ));
  end if;

  select coalesce(sum(coalesce(d.payable_amount, d.total_amount, 0)), 0)
    into v_amount
    from public.registrations d
   where coalesce(d.root_reg_id, d.reg_id) = v_root
     and coalesce(d.status, '') <> 'Cancelled'
     and public.docket_is_paid(d.status, d.paid_at);

  select coalesce(jsonb_agg(jsonb_build_object(
           'reg_id', d.reg_id,
           'code', d.payment_code,
           'status', d.status,
           'amount', coalesce(d.payable_amount, d.total_amount, 0),
           'arenas', (select count(*) from public.registration_items i where i.reg_id = d.reg_id)
         ) order by d.created_at), '[]'::jsonb)
    into v_family
    from public.registrations d
   where coalesce(d.root_reg_id, d.reg_id) = v_root;

  return jsonb_build_object(
    'reg_id', v_row.reg_id,
    'code', v_row.payment_code,
    'name', v_row.lead_name,
    'email', v_row.email,
    'phone', v_row.phone,
    'college', v_row.college,
    'team_name', v_row.team_name,
    'participants', v_row.participants,
    'amount', v_amount,
    'status', v_row.status,
    'verified', public.docket_is_paid(v_row.status, v_row.paid_at),
    'issued_at', v_row.pass_issued_at,
    'sent_at', v_row.pass_sent_at,
    'checked_in_at', v_row.checked_in_at,
    'arenas', v_arenas,
    'pending_arenas', v_pending,
    'family', v_family
  );
end;
$function$;

revoke all on function public.pass_payload(text) from public;
grant execute on function public.pass_payload(text) to anon, authenticated;

create or replace function public.get_pass_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_id text;
begin
  select coalesce(r.root_reg_id, r.reg_id) into v_id
    from public.registrations r
   where upper(coalesce(r.payment_code, '')) = upper(trim(coalesce(p_code, '')))
   limit 1;
  if v_id is null then return null; end if;
  return public.pass_payload(v_id);
end;
$function$;

revoke all on function public.get_pass_by_code(text) from public;
grant execute on function public.get_pass_by_code(text) to anon, authenticated;

-- 5. the gate reads and writes the family ----------------------------
create or replace function public.desk_lookup_pass(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_code      text := public.gate_code(p_code);
  v_id        text;
  v_root_code text;
  v_day       date := public.gate_day();
  v_pass      jsonb;
  v_today     jsonb;
  v_days      jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can scan a pass at the gate';
  end if;
  if v_code is null then
    return null;
  end if;

  select coalesce(r.root_reg_id, r.reg_id) into v_id
    from public.registrations r
   where upper(coalesce(r.payment_code, '')) = v_code
   limit 1;
  if v_id is null then
    return null;
  end if;

  select upper(coalesce(payment_code, '')) into v_root_code
    from public.registrations where reg_id = v_id;

  v_pass := public.pass_payload(v_id);

  select jsonb_build_object(
           'at', g.created_at,
           'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email),
           'email', g.volunteer_email
         )
    into v_today
    from public.gate_entries g
   where upper(coalesce(g.pass_code, '')) = v_root_code
     and g.event_day = v_day
     and g.decision = 'allow'
   order by g.created_at
   limit 1;

  select coalesce(jsonb_agg(day order by day), '[]'::jsonb)
    into v_days
    from (
      select distinct g.event_day as day
        from public.gate_entries g
       where upper(coalesce(g.pass_code, '')) = v_root_code
         and g.decision = 'allow'
    ) d;

  return v_pass || jsonb_build_object(
    'code', v_root_code,
    'scanned_code', v_code,
    'day', v_day,
    'entered_today', v_today,
    'entry_days', v_days
  );
end;
$function$;

revoke all on function public.desk_lookup_pass(text) from public;
grant execute on function public.desk_lookup_pass(text) to authenticated;

create or replace function public.record_gate_entry(
  p_code text,
  p_decision text,
  p_reason text default null,
  p_note text default null,
  p_name text default null,
  p_regno text default null,
  p_scanned text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email     text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_code      text := public.gate_code(p_code);
  v_root_code text;
  v_decision  text := lower(trim(coalesce(p_decision, '')));
  v_reason    text := nullif(lower(trim(coalesce(p_reason, ''))), '');
  v_note      text := nullif(trim(coalesce(p_note, '')), '');
  v_day       date := public.gate_day();
  v_id        text;
  v_name      text;
  v_verified  boolean := false;
  v_row       uuid;
  v_entry     jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can record a scan at the gate';
  end if;
  if v_decision not in ('allow', 'deny') then
    raise exception 'a scan is either allow or deny';
  end if;

  if v_code is not null then
    select coalesce(r.root_reg_id, r.reg_id) into v_id
      from public.registrations r
     where upper(coalesce(r.payment_code, '')) = v_code
     limit 1;

    if v_id is not null then
      select lead_name,
             public.docket_is_paid(status, paid_at),
             upper(coalesce(payment_code, ''))
        into v_name, v_verified, v_root_code
        from public.registrations
       where reg_id = v_id;

      -- the entry belongs to the delegate, not to whichever code was scanned
      v_code := v_root_code;
    end if;
  end if;

  if v_decision = 'allow' then
    if v_id is null then
      raise exception 'no pass carries that code';
    end if;
    if not v_verified then
      raise exception 'that pass is not paid yet — deny it as unpaid';
    end if;
  else
    if v_reason is null then
      raise exception 'say why the delegate is being denied';
    end if;
    if v_reason not in ('wrong_code', 'unpaid', 'not_a_delegate', 'other') then
      raise exception 'that is not one of the denial reasons';
    end if;
  end if;

  begin
    insert into public.gate_entries (
      pass_code, reg_id, event_day, decision, deny_reason, note,
      volunteer_email, volunteer_name, volunteer_regno, scanned_value
    ) values (
      v_code, v_id, v_day, v_decision,
      case when v_decision = 'deny' then v_reason end,
      v_note, v_email,
      nullif(trim(coalesce(p_name, '')), ''),
      nullif(trim(coalesce(p_regno, '')), ''),
      nullif(trim(coalesce(p_scanned, '')), '')
    )
    returning id into v_row;
  exception when unique_violation then
    v_row := null;
  end;

  if v_decision = 'allow' then
    if v_row is not null then
      update public.registrations
         set checked_in_at = coalesce(checked_in_at, now()),
             updated_at = now()
       where reg_id = v_id;
    end if;

    select jsonb_build_object(
             'at', g.created_at,
             'volunteer', coalesce(nullif(g.volunteer_name, ''), g.volunteer_email),
             'email', g.volunteer_email
           )
      into v_entry
      from public.gate_entries g
     where upper(coalesce(g.pass_code, '')) = v_code
       and g.event_day = v_day
       and g.decision = 'allow'
     order by g.created_at
     limit 1;

    return jsonb_build_object(
      'ok', true, 'decision', 'allow', 'day', v_day,
      'already', v_row is null, 'entry', v_entry,
      'reg_id', v_id, 'name', v_name
    );
  end if;

  return jsonb_build_object(
    'ok', true, 'decision', 'deny', 'day', v_day,
    'reason', v_reason, 'id', v_row,
    'reg_id', v_id, 'name', v_name
  );
end;
$function$;

revoke all on function public.record_gate_entry(text, text, text, text, text, text, text) from public;
grant execute on function public.record_gate_entry(text, text, text, text, text, text, text) to authenticated;

-- 6. the console sees one person with several payments ----------------
do $build$
declare
  cols text;
begin
  select string_agg(
           case
             when c.column_name in (
               'payable_amount', 'total_amount', 'payment_method', 'transaction_ref',
               'utr', 'payment_code', 'payment_proof_path', 'payment_proof_uploaded_at',
               'paid_to_handle', 'paid_to_member', 'razorpay_order_id', 'razorpay_payment_id',
               'paid_at', 'verified_by', 'verified_at', 'reviewed_by', 'reviewed_by_name',
               'reviewed_by_regno', 'reviewed_at', 'review_note', 'rejected_by',
               'rejected_at', 'reject_reason'
             )
             then format('case when public.can_read_finance() then r.%I end as %I', c.column_name, c.column_name)
             else format('r.%I', c.column_name)
           end, ', ' order by c.ordinal_position)
    into cols
    from information_schema.columns c
   where c.table_schema = 'public'
     and c.table_name = 'registrations';

  execute 'create or replace view public.console_dockets as select ' || cols
          || ', (select count(*) from public.registrations f'
          || ' where coalesce(f.root_reg_id, f.reg_id) = coalesce(r.root_reg_id, r.reg_id)) as family_size'
          || ' from public.registrations r where public.is_console_member()';
end
$build$;

grant select on public.console_dockets to authenticated;
