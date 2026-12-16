-- YUKTI '27 — the money summary leaves a voided docket out
--
-- A voided docket is no longer part of the money on hand: its amount moves off
-- "collected" the moment it is voided, because the status it carries is no
-- longer Payment Verified & Confirmed. What was missing was the other half —
-- the total docket count still included it, and the voided rupees vanished
-- instead of being reported. So the count now leaves voids out, and the voided
-- money gets its own line, the same way the finance CSV carries it.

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
  if not public.can_read_finance() then
    raise exception 'only the treasurer, the joint treasurer and the super admin read the money';
  end if;

  select jsonb_build_object(
           'collected', coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Verified & Confirmed'), 0),
           'pending', coalesce(sum(r.payable_amount) filter (where r.status in ('Payment Submitted', 'Pending Payment')), 0),
           'rejected', coalesce(sum(r.payable_amount) filter (where r.status = 'Payment Rejected'), 0),
           'verified_count', count(*) filter (where r.status = 'Payment Verified & Confirmed'),
           'pending_count', count(*) filter (where r.status in ('Payment Submitted', 'Pending Payment')),
           'voided', coalesce(sum(r.payable_amount) filter (where r.status = 'Voided'), 0),
           'voided_count', count(*) filter (where r.status = 'Voided'),
           'dockets', count(*) filter (where coalesce(r.status, '') <> 'Voided')
         )
    into v_totals
    from public.registrations r;

  select coalesce(jsonb_agg(jsonb_build_object(
           'arena', q.arena,
           'collected', q.collected,
           'pending', q.pending
         ) order by q.collected desc, q.pending desc, q.arena), '[]'::jsonb)
    into v_arena
    from (
      select u.arena,
             coalesce(sum(u.collected), 0) as collected,
             coalesce(sum(u.pending), 0) as pending
        from (
          select coalesce(i.event_title, 'Unassigned') as arena,
                 sum(case when r.status = 'Payment Verified & Confirmed' then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end) as collected,
                 sum(case when r.status in ('Payment Submitted', 'Pending Payment') then coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) else 0 end) as pending
            from public.registration_items i
            join public.registrations r on r.reg_id = i.reg_id
           where coalesce(r.status, '') <> 'Voided'
           group by 1
          union all
          select coalesce(r.event_title, 'Unassigned') as arena,
                 sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end) as collected,
                 sum(case when r.status in ('Payment Submitted', 'Pending Payment') then r.payable_amount else 0 end) as pending
            from public.registrations r
           where not exists (select 1 from public.registration_items i where i.reg_id = r.reg_id)
             and coalesce(r.status, '') <> 'Voided'
           group by 1
        ) u
       group by 1
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'handle', q.handle,
           'member', q.member,
           'collected', q.collected,
           'pending', q.pending,
           'count', q.count
         ) order by q.collected desc, q.pending desc, q.handle), '[]'::jsonb)
    into v_handle
    from (
      select coalesce(nullif(r.paid_to_handle, ''), 'not assigned yet') as handle,
             coalesce(max(r.paid_to_member), '') as member,
             coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end), 0) as collected,
             coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment') then r.payable_amount else 0 end), 0) as pending,
             count(*) filter (where r.status = 'Payment Verified & Confirmed') as count
        from public.registrations r
       where coalesce(r.status, '') <> 'Voided'
       group by 1
    ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'day', q.day,
           'collected', q.collected,
           'pending', q.pending,
           'dockets', q.dockets
         ) order by q.day), '[]'::jsonb)
    into v_day
    from (
      select to_char(date_trunc('day', coalesce(r.verified_at, r.created_at)), 'YYYY-MM-DD') as day,
             coalesce(sum(case when r.status = 'Payment Verified & Confirmed' then r.payable_amount else 0 end), 0) as collected,
             coalesce(sum(case when r.status in ('Payment Submitted', 'Pending Payment') then r.payable_amount else 0 end), 0) as pending,
             count(*) as dockets
        from public.registrations r
       where coalesce(r.status, '') <> 'Voided'
       group by 1
    ) q;

  return jsonb_build_object('totals', v_totals, 'by_arena', v_arena, 'by_handle', v_handle, 'by_day', v_day);
end;
$function$;

revoke all on function public.finance_summary() from public;
grant execute on function public.finance_summary() to authenticated;
