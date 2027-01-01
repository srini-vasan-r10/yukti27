-- YUKTI '27 — the money summary stopped answering
--
-- Two things were wrong with the live finance_summary(). It grouped by 1 where
-- column 1 was a jsonb_build_object(...) holding sum()/count(), which Postgres
-- refuses (42803 "aggregate functions are not allowed in GROUP BY"), so the
-- whole function failed and the Finance tab's Collected / Pending / Voided /
-- Rejected cards sat on a dash while "By arena" and "By day" said "Nothing
-- yet". And its money came from public.payments, which the console no longer
-- writes for a verification: a docket is paid when its own status says so (the
-- same public.docket_is_paid the gate uses), so the totals read zero while the
-- dockets said otherwise.
--
-- Now it reads the dockets, groups by the plain column behind each label, and
-- reports voided as its own line. Collected is the sum of dockets that are
-- paid, pending is the rest of what they owe, and both match the dockets list
-- and the per-account chart because they are computed from the same rows.

create or replace function public.finance_summary()
returns jsonb
language sql
stable
security definer
set search_path = public
as $function$
with docket as (
  select r.reg_id,
         coalesce(r.status, '') as status,
         public.docket_is_paid(r.status, r.paid_at) as paid,
         coalesce(nullif(r.payable_amount, 0), r.total_amount, 0) as total,
         coalesce(nullif(r.paid_to_handle, ''), 'not assigned yet') as handle,
         coalesce(r.paid_to_member, '') as member,
         coalesce(r.verified_at, r.paid_at, r.created_at) as paid_at,
         r.created_at
    from public.registrations r
   where coalesce(r.status, '') not in ('Voided', 'Cancelled')
),
line as (
  select i.reg_id,
         coalesce(i.event_title, 'Unassigned') as arena,
         coalesce(i.fee_amount, 0) * coalesce(i.quantity, 1) as amount
    from public.registration_items i
   where exists (select 1 from docket d where d.reg_id = i.reg_id)
),
line_total as (
  select l.reg_id, sum(l.amount) as amount from line l group by 1
),
share as (
  select l.reg_id,
         l.arena,
         case when d.paid
              then round(d.total * l.amount / nullif(lt.amount, 0), 2)
              else 0 end as collected,
         case when d.paid then 0 else l.amount end as pending
    from line l
    join docket d on d.reg_id = l.reg_id
    join line_total lt on lt.reg_id = l.reg_id
)
select jsonb_build_object(
  'totals', (
    select jsonb_build_object(
             'collected', coalesce(sum(d.total) filter (where d.paid), 0),
             'pending', coalesce(sum(d.total) filter (where not d.paid), 0),
             'verified_count', count(*) filter (where d.paid),
             'pending_count', count(*) filter (where not d.paid),
             'dockets', count(*),
             'voided', coalesce((select sum(r.payable_amount) from public.registrations r
                                  where coalesce(r.status, '') = 'Voided'), 0),
             'voided_count', (select count(*) from public.registrations r
                               where coalesce(r.status, '') = 'Voided'),
             'rejected', coalesce((select sum(r.payable_amount) from public.registrations r
                                    where coalesce(r.status, '') = 'Payment Rejected'), 0)
           )
      from docket d
  ),
  'by_arena', coalesce((
    select jsonb_agg(jsonb_build_object('arena', s.arena, 'collected', s.collected, 'pending', s.pending)
                     order by s.collected desc, s.pending desc, s.arena)
      from (select arena, coalesce(sum(collected), 0) as collected, coalesce(sum(pending), 0) as pending
              from share group by 1) s
  ), '[]'::jsonb),
  'by_handle', coalesce((
    select jsonb_agg(jsonb_build_object('handle', h.handle, 'member', h.member,
                                        'collected', h.collected, 'pending', h.pending, 'count', h.count)
                     order by h.collected desc, h.pending desc, h.handle)
      from (select d.handle,
                   max(d.member) as member,
                   coalesce(sum(d.total) filter (where d.paid), 0) as collected,
                   coalesce(sum(d.total) filter (where not d.paid), 0) as pending,
                   count(*) filter (where d.paid) as count
              from docket d group by 1) h
  ), '[]'::jsonb),
  'by_day', coalesce((
    select jsonb_agg(jsonb_build_object('day', y.day, 'collected', y.collected, 'dockets', y.dockets)
                     order by y.day)
      from (select to_char(date_trunc('day', d.paid_at), 'YYYY-MM-DD') as day,
                   coalesce(sum(d.total) filter (where d.paid), 0) as collected,
                   count(*) filter (where d.paid) as dockets
              from docket d group by 1) y
  ), '[]'::jsonb)
);
$function$;

revoke all on function public.finance_summary() from public;
grant execute on function public.finance_summary() to authenticated;
