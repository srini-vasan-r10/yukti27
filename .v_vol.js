const sql = `reset role;
set role authenticated;
select set_config('request.jwt.claims','{"email":"volunteer_1@volunteers.yuktitsm.local","role":"authenticated"}',false) as claims;
select (select count(*) from public.registrations) as reg_table_rows,
       (select count(*) from public.console_dockets) as docket_rows,
       (select count(*) from public.console_dockets where payable_amount is not null) as docket_rows_with_amount,
       (select count(*) from public.console_items) as item_rows,
       (select count(*) from public.console_items where fee_amount is not null) as item_rows_with_fee,
       public.can_read_finance() as can_read_finance;`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
