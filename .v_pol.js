const sql = `select polname, pg_get_expr(polqual, polrelid) as using_expr from pg_policy where polrelid = 'public.registrations'::regclass;`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
