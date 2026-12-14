const sql = `reset role;
select set_config('request.jwt.claims','{"email":"PLACEHOLDER","role":"authenticated"}',false) as claims;
select public.finance_summary();`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
