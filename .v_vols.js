const sql = `select email from public.roles where role='volunteer' order by email limit 2;`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
