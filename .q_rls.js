const sql = `reset role;
set role authenticated;
select set_config('request.jwt.claims','{"email":"akasha_2513005@tsm.ac.in","role":"authenticated"}',false) as claims;
select count(*) as registrations_visible_to_events_account from public.registrations;`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
