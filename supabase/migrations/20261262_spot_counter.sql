-- ====================================================================
-- YUKTI '27 — the spot registration counter
--
-- A walk-in pays at the counter, and only then does the team enter them. So the
-- counter does the whole thing in one step: it takes the money, records the
-- docket as paid with the volunteer's own login on it, issues the pass, and the
-- browser mails the receipt. The docket then reads exactly like a payment the
-- console verified, so the console list and the finance CSV reconcile.
--
-- Only a login whose role is 'spot' may run this, and only while that login is
-- active. Nothing here trusts the page: the amount, the method and the UTR are
-- checked here too.
--
-- Safe to run twice.
-- ====================================================================

alter table public.registrations add column if not exists spot_receipt_no text;
alter table public.registrations add column if not exists spot_counter    text;

comment on column public.registrations.spot_receipt_no is
  'Receipt number the spot counter wrote on the walk-in''s slip.';
comment on column public.registrations.spot_counter is
  'The volunteer login that took the money at the spot counter.';

create or replace function public.spot_new_reg_id()
returns text
language sql
volatile
as $$
  select 'YK27-SPOT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
$$;

create or replace function public.spot_register(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_email    text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_login    public.volunteer_logins;
  v_name     text := nullif(trim(coalesce(p->>'lead_name', '')), '');
  v_phone    text := nullif(trim(coalesce(p->>'phone', '')), '');
  v_email_in text := lower(nullif(trim(coalesce(p->>'email', '')), ''));
  v_college  text := nullif(trim(coalesce(p->>'college', '')), '');
  v_level    text := nullif(trim(coalesce(p->>'level', '')), '');
  v_stream   text := nullif(trim(coalesce(p->>'stream', '')), '');
  v_course   text := nullif(trim(coalesce(p->>'course', '')), '');
  v_people   integer := greatest(1, coalesce((p->>'participants')::int, 1));
  v_amount   numeric := coalesce((p->>'amount')::numeric, 0);
  v_method   text := initcap(lower(coalesce(p->>'method', '')));
  v_utr      text := nullif(regexp_replace(coalesce(p->>'utr', ''), '[^0-9A-Za-z]', '', 'g'), '');
  v_note     text := nullif(trim(coalesce(p->>'note', '')), '');
  v_items    jsonb := case when jsonb_typeof(p->'items') = 'array' then p->'items' else '[]'::jsonb end;
  v_reg      text;
  v_receipt  text;
  v_pass     jsonb;
  v_dupes    text;
begin
  -- Who is at the counter.
  select * into v_login
    from public.volunteer_logins v
   where lower(v.email) = v_email and v.active
   limit 1;
  if not found or v_login.role <> 'spot' then
    raise exception 'only the spot registration counter can do this';
  end if;

  if v_name is null then raise exception 'the walk-in needs a name'; end if;
  if v_phone is null and v_email_in is null then
    raise exception 'a phone number or an email is needed for the receipt';
  end if;
  if v_email_in is not null and v_email_in !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'that email address does not look right';
  end if;
  if jsonb_array_length(v_items) = 0 then raise exception 'pick at least one arena'; end if;
  if v_amount <= 0 then raise exception 'the amount taken has to be more than zero'; end if;
  -- UPI only: the site takes no cash, the spot counter included.
  if v_method <> 'Upi' then raise exception 'the spot counter takes UPI only'; end if;
  if v_utr is null or length(v_utr) < 6 then raise exception 'a UPI payment needs its UTR'; end if;

  -- The same person already holding one of these arenas is the mistake this
  -- counter makes most often, so it is refused here, by phone or by email.
  select string_agg(distinct i.event_id, ', ')
    into v_dupes
    from public.registrations r
    join public.registration_items i on i.reg_id = r.reg_id
   where coalesce(r.status, '') not in ('Cancelled', 'Voided')
     and i.event_id in (select item->>'event_id' from jsonb_array_elements(v_items) item)
     and (
          (v_phone is not null and regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g') = regexp_replace(v_phone, '[^0-9]', '', 'g'))
       or (v_email_in is not null and lower(coalesce(r.email, '')) = v_email_in)
     );
  if v_dupes is not null then
    raise exception 'this person is already registered for: %', v_dupes;
  end if;

  v_reg := public.spot_new_reg_id();
  -- The slip the volunteer wrote on wins; otherwise one is made here.
  v_receipt := coalesce(
    nullif(left(trim(coalesce(p->>'receipt_ref', '')), 40), ''),
    'SPOT-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4))
  );

  insert into public.registrations (
    reg_id, event_id, event_title, fee_amount, payable_amount, participants,
    lead_name, email, phone, college, level, stream, course,
    status, paid_at, payment_method, transaction_ref, utr,
    verified_by, verified_at, reviewed_by, reviewed_by_name, reviewed_at, review_note,
    spot_receipt_no, spot_counter, created_at, updated_at
  ) values (
    v_reg,
    (v_items->0->>'event_id'),
    (select string_agg(item->>'event_title', ' ' || chr(183) || ' ') from jsonb_array_elements(v_items) item),
    v_amount, v_amount, v_people,
    v_name, coalesce(v_email_in, ''), coalesce(v_phone, ''), coalesce(v_college, ''),
    v_level, v_stream, v_course,
    'Payment Verified & Confirmed', now(), v_method,
    coalesce(v_utr, v_receipt), v_utr,
    v_login.username, now(), v_email, v_login.username, now(),
    coalesce(v_note, 'spot counter'),
    v_receipt, v_login.username, now(), now()
  );

  insert into public.registration_items (reg_id, event_id, event_title, fee_amount, quantity)
  select v_reg,
         item->>'event_id',
         item->>'event_title',
         coalesce((item->>'fee_amount')::numeric, 0),
         greatest(1, coalesce((item->>'quantity')::int, 1))
    from jsonb_array_elements(v_items) item;

  v_pass := public.mint_pass(v_reg);

  return jsonb_build_object(
    'ok', true,
    'reg_id', v_reg,
    'receipt_no', v_receipt,
    'code', v_pass ->> 'code',
    'amount', v_amount,
    'method', v_method,
    'counter', v_login.username,
    'issued_at', v_pass -> 'issued_at'
  );
end;
$$;

grant execute on function public.spot_register(jsonb) to authenticated;

comment on function public.spot_register(jsonb) is
  'Spot counter: takes a walk-in''s money, files the docket as paid with the volunteer''s login on it, and issues the pass. Only a login with the spot role.';

-- The counter also mails the pass, so claiming the send is opened to it.
create or replace function public.claim_pass_send(p_reg_id text, p_to text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok    boolean;
  v_rows  integer;
  v_sent  timestamptz;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','treasurer','joint_treasurer','events','operations','volunteer')
  ) into v_ok;
  if not v_ok then
    -- the spot counter hands the walk-in their pass the moment it takes the money
    select exists (
      select 1 from public.volunteer_logins v
       where lower(v.email) = v_email and v.active and v.role = 'spot'
    ) into v_ok;
  end if;
  if not v_ok then raise exception 'only committee accounts and volunteers can send a pass'; end if;

  update public.registrations
     set pass_sent_at = now(),
         pass_sent_to = trim(coalesce(p_to, email, '')),
         pass_issued_at = coalesce(pass_issued_at, now()),
         updated_at = now()
   where reg_id = p_reg_id
     and pass_sent_at is null
  returning pass_sent_at into v_sent;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('sent', false, 'already', true, 'reg_id', p_reg_id);
  end if;
  return jsonb_build_object('sent', true, 'already', false, 'reg_id', p_reg_id, 'sent_at', v_sent);
end;
$$;
