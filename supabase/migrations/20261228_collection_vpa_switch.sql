-- YUKTI '27 - collection VPA switched to a handle that resolves
--
-- The bank-issued merchant QR handle (20261214000042-qrp@cbin) stopped
-- resolving on the UPI network: delegates' apps answered "Receiver's UPI ID or
-- VPA is not available" before any money moved. The committee supplied a
-- replacement VPA, so the single collection handle now points at it. The payee
-- name, the per-docket amount and the docket reference in tn/tr are unchanged.
--
-- Applied to the live project on 2026-12-28 from the SQL editor; kept here so
-- the repo matches what is live.

update public.upi_handles
   set handle = '8056240086@ybl',
       member_name = 'YUKTI 27 TSM',
       label = 'Collection QR',
       is_active = true,
       updated_at = now()
 where lower(handle) = lower('20261214000042-qrp@cbin');

insert into public.upi_handles (handle, member_name, label, is_active)
select '8056240086@ybl', 'YUKTI 27 TSM', 'Collection QR', true
 where not exists (select 1 from public.upi_handles where lower(handle) = lower('8056240086@ybl'));

update public.site_config
   set value = '8056240086@ybl', updated_at = now()
 where key = 'upi_id';

insert into public.site_config (key, value)
select 'upi_id', '8056240086@ybl'
 where not exists (select 1 from public.site_config where key = 'upi_id');
