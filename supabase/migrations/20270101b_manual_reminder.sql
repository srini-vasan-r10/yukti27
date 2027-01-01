-- ====================================================================
-- YUKTI '27 — the committee's own "Send email reminder" button.
--
-- The 24-hour pending-docket mail is automatic (20261271): one per docket,
-- at 24 hours, claimed before it goes. This adds the same mail on demand,
-- from the console, to one docket that is still unpaid — the ones the desk
-- is already chasing by phone.
--
-- What it never does: mail a paid, voided or zero-balance docket; mail the
-- same docket twice inside ten minutes; touch the automatic 24-hour claim,
-- so pressing the button does not eat the mail that would have gone out by
-- itself tomorrow.
--
-- Safe to run twice. Run in the Supabase SQL editor (project ospfuodcoyybtdgxbhar).
-- ====================================================================

-- 1. A manual send is a third kind of reminder ------------------------
alter table public.reminder_sends drop constraint if exists reminder_sends_kind_check;
alter table public.reminder_sends add constraint reminder_sends_kind_check
  check (kind in ('24h', '48h', 'manual'));

-- 2. The row the mail is built from, for any unpaid docket ------------
-- Same shape as unpaid_reminders_due(), without the due test: the committee
-- decides when this one goes, so age is not a condition. Still refuses a
-- docket with nothing to pay.
create or replace function public.reminder_mail_row(p_reg_id text)
returns table (
  reg_id       text,
  email        text,
  lead_name    text,
  code         text,
  balance      numeric,
  kind         text,
  arenas       text,
  team_name    text,
  participants text,
  amount       numeric,
  college      text
)
language sql
security definer
set search_path = public
stable
as $function$
  select r.reg_id,
         lower(coalesce(r.email, ''))                    as email,
         coalesce(r.lead_name, '')                       as lead_name,
         coalesce(nullif(r.payment_code, ''), r.reg_id)   as code,
         public.docket_balance(r.reg_id)                 as balance,
         'manual'::text                                  as kind,
         coalesce(
           (select string_agg(i.event_title, ' · ' order by i.event_title)
              from public.registration_items i where i.reg_id = r.reg_id),
           coalesce(r.event_title, '')
         )                                               as arenas,
         coalesce(r.team_name, '')                       as team_name,
         coalesce(
           (select string_agg(m.name, ', ' order by m.is_lead desc, m.member_no)
              from public.docket_members m where m.reg_id = r.reg_id),
           nullif(btrim(coalesce(r.lead_name, '') ||
             case when coalesce(r.team_members, '') <> '' then ', ' || r.team_members else '' end), ''),
           ''
         )                                               as participants,
         coalesce(r.payable_amount, r.total_amount, 0)    as amount,
         coalesce(r.college, '')                         as college
    from public.registrations r
   where r.reg_id = p_reg_id
     and r.status in ('Pending Payment', 'Payment Submitted', 'Payment Rejected')
     and coalesce(r.email, '') <> ''
     and public.docket_balance(r.reg_id) > 0;
$function$;

revoke all on function public.reminder_mail_row(text) from public, anon, authenticated;
grant execute on function public.reminder_mail_row(text) to service_role;

-- 3. Claim one manual mail, and throttle the button -------------------
-- True only when this call may send: a fresh docket that is still unpaid,
-- and no manual reminder on it in the last ten minutes. The second press
-- therefore answers false instead of mailing twice.
create or replace function public.claim_manual_reminder(p_reg_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
begin
  insert into public.reminder_sends (reg_id, kind, email)
  select r.reg_id, 'manual', lower(coalesce(r.email, ''))
    from public.registrations r
   where r.reg_id = p_reg_id
     and r.status in ('Pending Payment', 'Payment Submitted', 'Payment Rejected')
     and public.docket_balance(r.reg_id) > 0
  on conflict (reg_id, kind) do update
     set sent_at = now(), email = excluded.email
   where public.reminder_sends.sent_at < now() - interval '10 minutes';

  return found;
end;
$function$;

revoke all on function public.claim_manual_reminder(text) from public, anon, authenticated;
grant execute on function public.claim_manual_reminder(text) to service_role;

-- 4. Hand the claim back when the provider refuses the mail -----------
create or replace function public.release_manual_reminder(p_reg_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
begin
  delete from public.reminder_sends
   where reg_id = p_reg_id
     and kind = 'manual'
     and sent_at > now() - interval '10 minutes';
  return found;
end;
$function$;

revoke all on function public.release_manual_reminder(text) from public, anon, authenticated;
grant execute on function public.release_manual_reminder(text) to service_role;
