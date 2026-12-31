-- ====================================================================
-- YUKTI '27 — one-time repairs, 31 Dec 2026.
--
-- 1. YK27-OFWC-CBVP (Nithish Kumar R, PSGIM, OPTIMIZE, four participants,
--    Rs 1,400) was voided by the first pending sweep on the old 12-hour rule.
--    The owner reopened it: back to Pending Payment, the void fields cleared,
--    the team name the void had released put back, and restored_at set so the
--    new 48-hour window starts now. Its registration_items were never touched.
--
-- 2. The QA passes' dockets (lead_name 'QA Namecheck', address test@test.com)
--    are removed with their items, payments, members and gate rows. Nothing
--    else is touched: a real delegate's docket stays.
-- ====================================================================

update public.registrations
   set status = 'Pending Payment',
       voided_at = null,
       voided_by = null,
       voided_by_name = null,
       void_reason = null,
       team_name = 'Synapse Conclave',
       restored_at = now(),
       updated_at = now()
 where reg_id = 'YK27-OFWC-CBVP'
   and status = 'Voided'
   and voided_by = 'pending-sweep';

with doomed as (
  select reg_id from public.registrations
   where lower(email) = 'test@test.com' or lead_name = 'QA Namecheck'
),
g as (delete from public.gate_entries    where reg_id in (select reg_id from doomed) returning 1),
m as (delete from public.docket_members  where reg_id in (select reg_id from doomed) returning 1),
f as (delete from public.food_tokens     where reg_id in (select reg_id from doomed) returning 1),
r as (delete from public.reminder_sends  where reg_id in (select reg_id from doomed) returning 1),
p as (delete from public.pass_mail_sends where reg_id in (select reg_id from doomed) returning 1),
q as (delete from public.quote_mail_sends where reg_id in (select reg_id from doomed) returning 1),
t as (delete from public.team_invites    where reg_id in (select reg_id from doomed) returning 1),
reg as (delete from public.registrations where reg_id in (select reg_id from doomed) returning 1)
select (select count(*) from reg) as dockets_removed;

delete from public.docket_members m
 where not exists (select 1 from public.registrations r where r.reg_id = m.reg_id);
