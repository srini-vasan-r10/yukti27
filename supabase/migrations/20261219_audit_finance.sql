-- YUKTI '27 — who approved what, and where the money stands
--
-- Two read-only summaries for the console. The audit one answers "how many did
-- each person approve, and which dockets" by name and register number, because
-- the volunteer logins are shared between shifts. The finance one answers "how
-- much has come in, how much is still pending, and split by arena, handle and
-- day". Both are committee-only; a volunteer only ever sees the queue.

create or replace function public.audit_summary(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_people jsonb;
  v_recent jsonb;
begin
  if not public.is_console_member() then
    raise exception 'only the committee can read the audit';
  end if;

  select coalesce(jsonb_agg(row order by (row ->> 'approved')::int desc, row ->> 'person'), '[]'::jsonb)
    into v_people
    from (
      select jsonb_build_object(
               'person', coalesce(nullif(r.reviewed_by_name, ''), r.verified_by, r.reviewed_by, 'unknown'),
               'regno', coalesce(r.reviewed_by_regno, ''),
               'login', coalesce(r.reviewed_by, ''),
               'approved', count(*) filter (where r.status = 'Payment Verified & Confirmed'),
               'rejected', count(*) filter (where r.status = 'Payment Rejected'),
               'amount', coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Verified & Confirmed'), 0)
             ) as row
        from public.registrations r
       where r.reviewed_at is not null
         and r.reviewed_at >= p_from
         and r.reviewed_at < p_to
       group by 1
    ) q;

  select coalesce(jsonb_agg(row order by row ->> 'at' desc), '[]'::jsonb)
    into v_recent
    from (
      select jsonb_build_object(
               'reg_id', r.reg_id,
               'code', r.payment_code,
               'delegate', r.lead_name,
               'team', r.team_name,
               'arena', r.event_title,
               'amount', r.payable_amount,
               'status', r.status,
               'person', coalesce(nullif(r.reviewed_by_name, ''), r.verified_by, r.reviewed_by, ''),
               'regno', coalesce(r.reviewed_by_regno, ''),
               'login', coalesce(r.reviewed_by, ''),
               'note', coalesce(r.review_note, ''),
               'at', r.reviewed_at
             ) as row
        from public.registrations r
       where r.reviewed_at is not null
         and r.reviewed_at >= p_from
         and r.reviewed_at < p_to
       order by r.reviewed_at desc
       limit 200
    ) q;

  return jsonb_build_object('people', v_people, 'recent', v_recent);
end;
$function$;

revoke all on function public.audit_summary(timestamptz, timestamptz) from public;
grant execute on function public.audit_summary(timestamptz, timestamptz) to authenticated;

create or replace function public.finance_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_totals jsonb;
  v_arena jsonb;
  v_handle jsonb;
  v_day jsonb;
begin
  if not public.is_console_member() then
    raise exception 'only the committee can read the money';
  end if;

  select jsonb_build_object(
           'collected', coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Verified & Confirmed'), 0),
           'pending', coalesce(sum(r.payable_amount) filter (where r.status in ('Payment Submitted', 'Pending Payment')), 0),
           'rejected', coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Rejected'), 0),
           'verified_count', count(*) filter (where r.status = 'Payment Verified & Confirmed'),
           'pending_count', count(*) filter (where r.status in ('Payment Submitted', 'Pending Payment')),
           'dockets', count(*)
         )
    into v_totals
    from public.registrations r;

  select coalesce(jsonb_agg(row order by (row ->> 'collected')::numeric desc), '[]'::jsonb)
    into v_arena
    from (
      select jsonb_build_object(
               'arena', coalesce(i.event_title, 'Unassigned'),
               'collected', coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end), 0),
               'pending', coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment') then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end), 0)
             ) as row
        from public.registration_items i
        join public.registrations r on r.reg_id = i.reg_id
       group by 1
    ) q;

  select coalesce(jsonb_agg(row order by (row ->> 'collected')::numeric desc), '[]'::jsonb)
    into v_handle
    from (
      select jsonb_build_object(
               'handle', coalesce(nullif(r.paid_to_handle, ''), 'not assigned yet'),
               'member', coalesce(max(r.paid_to_member), ''),
               'collected', coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end), 0),
               'pending', coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment') then r.payable_amount else 0 end), 0),
               'count', count(*) filter (where r.status = 'Payment Verified & Confirmed')
             ) as row
        from public.registrations r
       group by 1
    ) q;

  select coalesce(jsonb_agg(row order by row ->> 'day'), '[]'::jsonb)
    into v_day
    from (
      select jsonb_build_object(
               'day', to_char(date_trunc('day', coalesce(r.verified_at, r.created_at)), 'YYYY-MM-DD'),
               'collected', coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end), 0),
               'dockets', count(*)
             ) as row
        from public.registrations r
       group by 1
    ) q;

  return jsonb_build_object('totals', v_totals, 'by_arena', v_arena, 'by_handle', v_handle, 'by_day', v_day);
end;
$function$;

revoke all on function public.finance_summary() from public;
grant execute on function public.finance_summary() to authenticated;
