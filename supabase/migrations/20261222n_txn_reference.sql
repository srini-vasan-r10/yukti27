-- YUKTI '27 — the delegate's reference is his own transaction id.
--
-- 1. pass_payload carries the TXN so the pass, the PDF and the mail can show it.
-- 2. pass_by_code also finds a docket by that TXN, so /pass can be looked up
--    with the reference the delegate actually holds.
-- 3. One TXN cannot clear two dockets: a second docket carrying a TXN already
--    used elsewhere is refused at the write. A correction on the same docket
--    family is still allowed, and a cancelled docket releases its TXN.
--
-- Safe to run twice.

CREATE OR REPLACE FUNCTION public.pass_payload(p_reg_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'utr', coalesce(
      nullif(trim(coalesce(v_row.utr, '')), ''),
      (select nullif(trim(coalesce(p.utr, '')), '')
         from public.payments p
         join public.registrations d on d.reg_id = p.reg_id
        where coalesce(d.root_reg_id, d.reg_id) = v_root
        order by p.submitted_at desc nulls last
        limit 1)
    ),
    'arenas', v_arenas,
    'pending_arenas', v_pending,
    'family', v_family
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.pass_by_code(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_headers jsonb;
  v_ip      text;
  v_code    text := upper(trim(coalesce(p_code, '')));
  v_same    integer;
  v_spread  integer;
  v_id      text;
  v_pass    jsonb;
begin
  if v_code = '' or length(v_code) > 40 then
    return null;
  end if;

  begin
    v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;
  v_ip := nullif(trim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');

  delete from public.pass_lookup_log where at < now() - interval '1 day';

  select count(*) into v_same
    from public.pass_lookup_log l
   where l.ip is not distinct from v_ip
     and l.code = v_code
     and l.at > now() - interval '10 minutes';
  if v_same >= 12 then
    return null;
  end if;

  select count(distinct l.code) into v_spread
    from public.pass_lookup_log l
   where l.ip is not distinct from v_ip
     and l.at > now() - interval '10 minutes';
  if v_spread >= 60 then
    raise exception 'too many pass lookups from this connection; wait a minute' using errcode = 'P0001';
  end if;

  insert into public.pass_lookup_log (ip, code) values (v_ip, v_code);

  -- the delegate's own reference is the transaction id he typed; the pass code
  -- also works, for the printed pass and the gate
  select coalesce(r.root_reg_id, r.reg_id) into v_id
    from public.registrations r
   where upper(coalesce(r.payment_code, '')) = v_code
      or upper(trim(coalesce(r.utr, ''))) = v_code
   order by (upper(coalesce(r.payment_code, '')) = v_code) desc
   limit 1;

  if v_id is null then
    return null;
  end if;

  v_pass := public.pass_payload(v_id);

  return v_pass - 'email' - 'phone';
end;
$function$;

create or replace function public.txn_used_once()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_txn   text := upper(trim(coalesce(new.utr, '')));
  v_other text;
begin
  if v_txn = '' then
    return new;
  end if;

  select r.reg_id
    into v_other
    from public.registrations r
   where r.reg_id <> new.reg_id
     and upper(trim(coalesce(r.utr, ''))) = v_txn
     and coalesce(r.status, '') not in ('Cancelled', 'Voided')
     -- the same docket family may carry the same reference: that is a correction
     and coalesce(r.root_reg_id, r.reg_id) <> coalesce(new.root_reg_id, new.reg_id)
   order by r.created_at
   limit 1;

  if v_other is not null then
    raise exception
      'That transaction ID is already on docket %. One payment cannot cover two dockets: check the ID, or pay the second booking separately.',
      v_other
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

drop trigger if exists txn_used_once on public.registrations;
create trigger txn_used_once
  before insert or update of utr on public.registrations
  for each row execute function public.txn_used_once();

revoke all on function public.txn_used_once() from public;
