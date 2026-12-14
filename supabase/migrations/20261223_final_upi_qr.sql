-- YUKTI '27 — one final collection QR for every delegate
--
-- The committee settled on a single bank-issued UPI QR, 20261214000042-qrp@cbin
-- (Central Bank of India), which takes unlimited payments. So the pool of
-- personal handles goes away: every delegate pays into this one, the payee name
-- is YUKTI 27 TSM, and the docket number rides in the UPI note.
--
-- Nothing here touches a docket that was already stamped with an old handle:
-- paid_to_handle is the record of where a delegate was told to send money, and
-- that record is not rewritten after the fact.

/* ── retire every handle that is not the final one ───────────── */

delete from public.upi_handle_arenas
 where handle_id in (
   select id from public.upi_handles where lower(handle) <> lower('20261214000042-qrp@cbin')
 );

delete from public.upi_handles
 where lower(handle) <> lower('20261214000042-qrp@cbin');

/* ── the final handle, uncapped in practice ──────────────────── */

-- The cap columns still exist because the pool functions read them. The numbers
-- are set far above anything the fest can collect, so the single handle is never
-- treated as full.
insert into public.upi_handles (handle, member_name, label, payment_cap, amount_cap, is_active)
values ('20261214000042-qrp@cbin', 'YUKTI 27 TSM', 'Final collection QR (no daily cap)', 1000000, 100000000, true)
on conflict (lower(handle)) do update
  set member_name = excluded.member_name,
      label       = excluded.label,
      payment_cap = excluded.payment_cap,
      amount_cap  = excluded.amount_cap,
      is_active   = true,
      updated_at  = now();

/* ── the runtime copy of the handle ──────────────────────────── */

-- site_config.upi_id is readable by anyone through get_config(), so it must not
-- keep pointing at a retired handle.
insert into public.site_config (key, value) values ('upi_id', '20261214000042-qrp@cbin')
on conflict (key) do update set value = excluded.value, updated_at = now();
