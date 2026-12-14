const sql = `create temp table gate_matrix (email text, can_finance boolean, reg_rows int, docket_rows int, dockets_with_amount int, finance_summary text);
do $body$
declare
  e text;
  v_reg int; v_doc int; v_amt int; v_fin text;
begin
  foreach e in array array[
    'kishore_2513042@tsm.ac.in',
    'manikantan@tsm.ac.in',
    'balarohith_2513014@tsm.ac.in',
    'jahnviprajapati@tsm.ac.in',
    'akasha_2513005@tsm.ac.in'
  ] loop
    perform set_config('request.jwt.claims', json_build_object('email', e, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into v_reg from public.registrations;
    select count(*), count(*) filter (where payable_amount is not null) into v_doc, v_amt from public.console_dockets;
    begin
      perform public.finance_summary();
      v_fin := 'allowed';
    exception when others then
      v_fin := 'refused: ' || sqlerrm;
    end;
    execute 'reset role';
    insert into gate_matrix values (e, public.can_read_finance(), v_reg, v_doc, v_amt, v_fin);
  end loop;
end
$body$;
select email || '  can=' || can_finance || '  regs=' || reg_rows || '  dockets=' || docket_rows || '  withAmount=' || dockets_with_amount || '  money=' || left(finance_summary, 20) as row from gate_matrix order by email;
`;
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;
