-- YUKTI '27 — fix for the audit and finance summaries.
--
-- The first cut grouped on a jsonb_build_object that contained the aggregates
-- themselves, which Postgres refuses (42803). Both functions now aggregate in a
-- plain subquery and only then build the json, so the console's Audit and
-- Finance tabs load instead of falling back to an empty view.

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

  select coalesce(jsonb_agg(jsonb_build_object(
           'person', q.person,
           'regno', q.regno,
           'login', q.login,
           'approved', q.approved,
           'rejected', q.rejected,
           'amount', q.amount
         ) order by q.approved desc, q.person), '[]'::jsonb)
    into v_people
    from (
      select coalesce(nullif(r.reviewed_by_name, ''), r.verified_by, r.reviewed_by, 'unknown') as person,
             coalesce(r.reviewed_by_regno, '') as regno,
             coalesce(r.reviewed_by, '') as login,
             count(*) filter (where r.status = 'Payment Verified & Confirmed') as approved,
             count(*) filter (where r.status = 'Payment Rejected') as rejected,
             coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Verified & Confirmed'), 0) as amount
        from public.registrations r
       where r.reviewed_at is not null
         and r.reviewed_at >= p_from
         and r.reviewed_at < p_to
       group by 1, 2, 3
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'reg_id', q.reg_id,
           'code', q.code,
           'delegate', q.delegate,
           'team', q.team,
           'arena', q.arena,
           'amount', q.amount,
           'status', q.status,
           'person', q.person,
           'regno', q.regno,
           'login', q.login,
           'note', q.note,
           'at', q.at
         ) order by q.at desc), '[]'::jsonb)
    into v_recent
    from (
      select r.reg_id,
             r.payment_code as code,
             r.lead_name as delegate,
             r.team_name as team,
             r.event_title as arena,
             r.payable_amount as amount,
             r.status,
             coalesce(nullif(r.reviewed_by_name, ''), r.verified_by, r.reviewed_by, '') as person,
             coalesce(r.reviewed_by_regno, '') as regno,
             coalesce(r.reviewed_by, '') as login,
             coalesce(r.review_note, '') as note,
             r.reviewed_at as at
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

  select coalesce(jsonb_agg(jsonb_build_object(
           'arena', q.arena,
           'collected', q.collected,
           'pending', q.pending
         ) order by q.collected desc, q.arena), '[]'::jsonb)
    into v_arena
    from (
      select coalesce(i.event_title, 'Unassigned') as arena,
             coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end), 0) as collected,
             coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment') then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end), 0) as pending
        from public.registration_items i
        join public.registrations r on r.reg_id = i.reg_id
       group by 1
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'handle', q.handle,
           'member', q.member,
           'collected', q.collected,
           'pending', q.pending,
           'count', q.count
         ) order by q.collected desc, q.handle), '[]'::jsonb)
    into v_handle
    from (
      select coalesce(nullif(r.paid_to_handle, ''), 'not assigned yet') as handle,
             coalesce(max(r.paid_to_member), '') as member,
             coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end), 0) as collected,
             coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment') then r.payable_amount else 0 end), 0) as pending,
             count(*) filter (where r.status = 'Payment Verified & Confirmed') as count
        from public.registrations r
       group by 1
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'day', q.day,
           'collected', q.collected,
           'dockets', q.dockets
         ) order by q.day), '[]'::jsonb)
    into v_day
    from (
      select to_char(date_trunc('day', coalesce(r.verified_at, r.created_at)), 'YYYY-MM-DD') as day,
             coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end), 0) as collected,
             count(*) as dockets
        from public.registrations r
       group by 1
    ) q;

  return jsonb_build_object('totals', v_totals, 'by_arena', v_arena, 'by_handle', v_handle, 'by_day', v_day);
end;
$function$;

revoke all on function public.finance_summary() from public;
grant execute on function public.finance_summary() to authenticated;
