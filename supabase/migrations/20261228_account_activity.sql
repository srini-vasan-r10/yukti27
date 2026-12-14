-- YUKTI '27 — when each console account was made and when it last signed in
--
-- auth.users is not reachable over the API, so the console asks this function
-- instead. It is the super admin's view alone: an account's sign-in history is
-- about the account, not about the fest, so no other role can read it.

create or replace function public.account_activity()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $function$
declare
  v_rows jsonb;
begin
  if not exists (
    select 1
      from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and r.role = 'super_admin'
  ) then
    raise exception 'only the super admin sees account activity';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'email', u.email,
           'created_at', u.created_at,
           'last_sign_in_at', u.last_sign_in_at
         ) order by u.last_sign_in_at desc nulls last, u.email), '[]'::jsonb)
    into v_rows
    from auth.users u;

  return v_rows;
end;
$function$;

revoke all on function public.account_activity() from public;
grant execute on function public.account_activity() to authenticated;
