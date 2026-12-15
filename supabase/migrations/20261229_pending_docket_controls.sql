-- YUKTI '27 — controls on a pending docket (safe to run twice)
create or replace function public.cancel_pending_docket(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_row public.registrations%rowtype;
begin
  if coalesce(trim(p_reg_id), '') = '' then
    raise exception 'reg_id is required';
  end if;
  select * into v_row from public.registrations where reg_id = p_reg_id;
  if not found then
    raise exception 'no such docket';
  end if;
  if v_email = '' or lower(coalesce(v_row.email, '')) <> v_email then
    raise exception 'not your docket';
  end if;
  if v_row.status = 'Payment Verified & Confirmed' then
    raise exception 'a verified docket cannot be cancelled here; write to the committee';
  end if;
  if v_row.status <> 'Cancelled' then
    update public.registrations
       set status = 'Cancelled',
           updated_at = now()
     where reg_id = p_reg_id;
  end if;
  return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'status', 'Cancelled');
end;
$function$;

revoke all on function public.cancel_pending_docket(text) from public;
grant execute on function public.cancel_pending_docket(text) to authenticated;

create or replace function public.team_name_taken(p_name text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
      from public.registrations r
     where coalesce(trim(p_name), '') <> ''
       and lower(trim(coalesce(r.team_name, ''))) = lower(trim(p_name))
       and coalesce(r.status, '') <> 'Cancelled'
  );
$function$;

revoke all on function public.team_name_taken(text) from public;
grant execute on function public.team_name_taken(text) to anon, authenticated;
