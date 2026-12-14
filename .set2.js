const sql = `-- YUKTI '27 — the console's docket list, with the money taken out
--
-- Until now every console account could read public.registrations row by row,
-- money columns and all, because the old policy asked only "is this a committee
-- login". So an events or operations account could total the collections by
-- hand even with the Finance tab closed to it.
--
-- The table now belongs to the three people who own the money: the treasurer,
-- the joint treasurer and the super admin. Everyone else on the committee reads
-- this view instead. It returns the docket as the console shows it and nulls the
-- money columns for anyone without public.can_read_finance(), so the list still
-- works and the totals are simply not there.
--
-- The delegate's own docket is untouched: delegate_reads_own_registration still
-- lets a signed-in delegate read the row they booked.

do $build$
declare
  cols text;
begin
  select string_agg(
           case
             when c.column_name in (
               'payable_amount', 'total_amount', 'payment_method', 'transaction_ref',
               'utr', 'payment_code', 'payment_proof_path', 'payment_proof_uploaded_at',
               'paid_to_handle', 'paid_to_member', 'razorpay_order_id', 'razorpay_payment_id',
               'paid_at', 'verified_by', 'verified_at', 'reviewed_by', 'reviewed_by_name',
               'reviewed_by_regno', 'reviewed_at', 'review_note', 'rejected_by',
               'rejected_at', 'reject_reason'
             )
             then format('case when public.can_read_finance() then r.%I end as %I', c.column_name, c.column_name)
             else format('r.%I', c.column_name)
           end, ', ' order by c.ordinal_position)
    into cols
    from information_schema.columns c
   where c.table_schema = 'public'
     and c.table_name = 'registrations';

  execute 'create or replace view public.console_dockets as select ' || cols
          || ' from public.registrations r where public.is_console_member()';
end
$build$;

grant select on public.console_dockets to authenticated;

/* ── the table itself is finance-only ────────────────────────── */

drop policy if exists registrations_console_select on public.registrations;
drop policy if exists registrations_top_select on public.registrations;
drop policy if exists registrations_finance_select on public.registrations;
create policy registrations_finance_select on public.registrations
  for select to authenticated
  using (public.can_read_finance());
`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
