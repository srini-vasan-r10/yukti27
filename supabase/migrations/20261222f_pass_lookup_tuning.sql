-- YUKTI '27 — the pass lookup, tuned for a campus full of phones
--
-- The first throttle counted every lookup from an IP. On the college network
-- hundreds of delegates share one address, so forty lookups in ten minutes
-- would have locked out the whole venue. Enumeration does not look like that:
-- it looks like one address asking for many different codes.
--
-- So: the same code is limited per address (a person reloading a page), and a
-- wide net is only thrown when one address asks about many different codes.
-- The public answer also stops carrying the delegate's email and phone: the
-- pass page never showed them, and the QR holder does not need them.
--
-- Safe to run twice.

create or replace function public.pass_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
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

  select coalesce(r.root_reg_id, r.reg_id) into v_id
    from public.registrations r
   where upper(coalesce(r.payment_code, '')) = v_code
   limit 1;

  if v_id is null then
    return null;
  end if;

  v_pass := public.pass_payload(v_id);

  return v_pass - 'email' - 'phone';
end;
$function$;

revoke all on function public.pass_by_code(text) from public;
grant execute on function public.pass_by_code(text) to anon, authenticated;
