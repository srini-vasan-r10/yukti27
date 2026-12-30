-- ====================================================================
-- YUKTI '27 — the gate can record why a dead docket was turned away.
--
-- record_arena_entry() now denies a voided docket with reason 'voided' and a
-- cancelled one with 'cancelled'. The gate_entries check constraint still only
-- allowed the five original reasons, so the deny failed at the last step with
-- "new row for relation gate_entries violates check constraint
-- gate_entries_reason" - the desk refused the delegate but could not record it.
-- This widens the list to the two new reasons.
-- ====================================================================

alter table public.gate_entries drop constraint if exists gate_entries_reason;

alter table public.gate_entries
  add constraint gate_entries_reason
  check (
    deny_reason is null
    or deny_reason = any (array['wrong_code', 'unpaid', 'not_a_delegate', 'wrong_arena', 'other', 'voided', 'cancelled']::text[])
  );
