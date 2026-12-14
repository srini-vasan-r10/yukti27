const sql = `update public.roles set role = 'treasurer', is_active = true where email = 'kishore_2513042@tsm.ac.in';
update public.roles set role = 'joint_treasurer', is_active = true where email = 'manikantan@tsm.ac.in';
select email, role, is_active from public.roles where role in ('treasurer','joint_treasurer','super_admin') order by role;`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
