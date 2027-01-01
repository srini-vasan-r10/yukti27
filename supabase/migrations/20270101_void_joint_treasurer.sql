-- YUKTI '27 — the joint treasurer can void a docket too
--
-- On 14 December the committee set money visibility as the treasurer, the joint
-- treasurer and the super admin (public.can_read_finance). Voiding a docket is a
-- money decision, so it follows the same three roles: Manikantan holds the joint
-- treasurer login and must not be shown a button the database then refuses.
--
-- Nothing else changes. The role is still read from public.roles inside the
-- function, the reason is still required, and the console_audit line is still
-- written by the same insert. The body is a copy of 20261232 with the one role
-- list widened.

create or replace function public.void_docket(p_reg_id text, p_reason text, p_actor_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role  text;
  v_row   public.registrations;
begin
  select r.role into v_role
    from public.roles r
   where lower(r.email) = v_email
     and r.is_active
     and r.role in ('super_admin', 'treasurer', 'joint_treasurer')
   limit 1;
  if v_role is null then
    raise exception 'only the super admin, the treasurer or the joint treasurer can void a docket';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say why the docket is being voided';
  end if;

  select * into v_row from public.registrations where reg_id = p_reg_id for update;
  if not found then
    raise exception 'no such docket';
  end if;
  if coalesce(v_row.status, '') = 'Voided' then
    raise exception 'that docket is already void';
  end if;

  update public.registrations
     set status = 'Voided',
         voided_at = now(),
         voided_by = v_email,
         voided_by_name = nullif(trim(coalesce(p_actor_name, '')), ''),
         void_reason = trim(p_reason)
   where reg_id = p_reg_id;

  insert into public.console_audit (actor_email, actor_name, actor_role, action, target, detail)
  values (
    v_email,
    nullif(trim(coalesce(p_actor_name, '')), ''),
    v_role,
    'void_docket',
    p_reg_id,
    jsonb_build_object(
      'code', v_row.payment_code,
      'delegate', v_row.lead_name,
      'email', v_row.email,
      'amount', coalesce(v_row.payable_amount, v_row.total_amount, 0),
      'status_before', v_row.status,
      'checked_in_at', v_row.checked_in_at,
      'reason', trim(p_reason)
    )
  );

  return jsonb_build_object('reg_id', p_reg_id, 'code', v_row.payment_code, 'status', 'Voided');
end;
$function$;

revoke all on function public.void_docket(text, text, text) from public;
grant execute on function public.void_docket(text, text, text) to authenticated;
