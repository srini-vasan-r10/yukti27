const sql = `select set_config('request.jwt.claims','{"email":"akasha_2513005@tsm.ac.in","role":"authenticated"}',false);
select public.is_console_member() as is_console_member, public.can_read_finance() as can_read_finance;`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
