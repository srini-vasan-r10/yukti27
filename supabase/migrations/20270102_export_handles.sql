-- YUKTI '27 — the accounts file is a third kind of export
--
-- The finance page now offers a per-account file (holder, UPI ID, payments,
-- collected, pending, then the dockets under each). It goes through the same
-- log_console_export(), which wrote an audit line for the other two files and
-- refused anything else, so 'handles' joins the list. Nothing else changes: the
-- role check, the audit insert and the shape of the returned jsonb are as they
-- were in 20261232.

create or replace function public.log_console_export(
  p_kind text,
  p_rows integer,
  p_detail jsonb default '{}'::jsonb,
  p_actor_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role  text;
begin
  select r.role into v_role
    from public.roles r
   where lower(r.email) = v_email
     and r.is_active
     and r.role in ('super_admin', 'treasurer')
   limit 1;
  if v_role is null then
    raise exception 'only the super admin or the treasurer can export';
  end if;
  if coalesce(p_kind, '') not in ('entries', 'finance', 'handles') then
    raise exception 'unknown export kind';
  end if;

  insert into public.console_audit (actor_email, actor_name, actor_role, action, target, detail)
  values (
    v_email,
    nullif(trim(coalesce(p_actor_name, '')), ''),
    v_role,
    'export_' || p_kind,
    null,
    coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('rows', coalesce(p_rows, 0))
  );

  return jsonb_build_object('logged', true, 'kind', p_kind, 'rows', coalesce(p_rows, 0));
end;
$function$;

revoke all on function public.log_console_export(text, integer, jsonb, text) from public;
grant execute on function public.log_console_export(text, integer, jsonb, text) to authenticated;
