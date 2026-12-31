-- ====================================================================
-- YUKTI '27 — ONE pending-docket reminder, at 24 hours.
--
-- The 48-hour reminder is gone: 48 hours is now the pending sweep's window
-- (20261266), so the second mail would land on the same hour the docket is
-- closed. Every docket gets one mail, 24 hours after registration (or after
-- the committee restored it, whichever is later), and nothing after that.
--
-- The function also carries what the owner asked the mail to show: the team
-- name, every participant, the events picked and the amount payable, so the
-- mail is built from the docket rather than from the request.
-- ====================================================================

drop function if exists public.unpaid_reminders_due(integer);

create or replace function public.unpaid_reminders_due(p_limit integer default 50)
returns table(reg_id text, email text, lead_name text, code text, balance numeric, kind text,
              arenas text, team_name text, participants text, amount numeric, college text)
language sql
security definer
set search_path = public
stable
as $function$
  with base as (
    select r.reg_id,
           lower(coalesce(r.email, ''))                as email,
           coalesce(r.lead_name, '')                   as lead_name,
           coalesce(nullif(r.payment_code, ''), r.reg_id) as code,
           public.docket_balance(r.reg_id)             as balance,
           r.created_at,
           coalesce(r.restored_at, r.created_at)       as clock_from,
           coalesce(r.payable_amount, r.total_amount, 0) as amount,
           coalesce(r.team_name, '')                   as team_name,
           coalesce(r.college, '')                     as college,
           coalesce(
             (select string_agg(i.event_title, ' · ' order by i.event_title)
                from public.registration_items i where i.reg_id = r.reg_id),
             coalesce(r.event_title, '')
           )                                           as arenas,
           coalesce(
             (select string_agg(m.name, ', ' order by m.is_lead desc, m.member_no)
                from public.docket_members m where m.reg_id = r.reg_id),
             nullif(btrim(coalesce(r.lead_name, '') ||
               case when coalesce(r.team_members, '') <> '' then ', ' || r.team_members else '' end), ''),
             ''
           )                                           as participants
      from public.registrations r
     where r.status in ('Pending Payment', 'Payment Submitted', 'Payment Rejected')
       and coalesce(r.email, '') <> ''
  )
  select b.reg_id, b.email, b.lead_name, b.code, b.balance, '24h'::text as kind,
         b.arenas, b.team_name, b.participants, b.amount, b.college
    from base b
   where b.balance > 0
     and b.clock_from <= now() - interval '24 hours'
     and not exists (select 1 from public.reminder_sends s
                      where s.reg_id = b.reg_id and s.kind = '24h')
   order by b.created_at
   limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$;

revoke all on function public.unpaid_reminders_due(integer) from public, anon, authenticated;
grant execute on function public.unpaid_reminders_due(integer) to service_role;
