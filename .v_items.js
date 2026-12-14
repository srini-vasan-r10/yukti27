const sql = `-- YUKTI '27 — the console's line items without the fees
--
-- registration_items carries the fee per person, which is money. The console
-- needs the arena, the quantity and the team for its docket list, so it reads
-- this view: same rows, fee nulled for anyone without public.can_read_finance().
-- The table itself becomes finance-only, and a delegate keeps their own items.

create or replace view public.console_items as
select
  i.reg_id,
  i.event_id,
  i.event_title,
  i.quantity,
  i.team_members,
  i.created_at,
  case when public.can_read_finance() then i.fee_amount end as fee_amount
from public.registration_items i
where public.is_console_member();

grant select on public.console_items to authenticated;

drop policy if exists registration_items_console_select on public.registration_items;
drop policy if exists registration_items_finance_select on public.registration_items;
create policy registration_items_finance_select on public.registration_items
  for select to authenticated
  using (public.can_read_finance());
`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
