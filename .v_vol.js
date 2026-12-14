const sql = `reset role;
set role authenticated;
select set_config('request.jwt.claims','{"email":"volunteer_1@volunteers.yuktitsm.local","role":"authenticated"}',false) as claims;
select (select count(*) from public.registrations) as table_rows,
       (select count(*) from public.console_dockets) as view_rows,
       (select count(*) from public.console_dockets where payable_amount is not null) as rows_with_amount,
       public.can_read_finance() as can_read_finance;`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
