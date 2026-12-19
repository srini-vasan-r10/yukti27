-- ====================================================================
-- YUKTI — the pass code carries the leader's name
--
-- A pass code is issued only when the committee approves the payment and
-- the pass goes out. It now reads as the leader's name plus a short
-- suffix: SURESH-TEAM-4F2A when the docket holds a team event, SURESH-4F2A
-- when it does not. The suffix keeps it unique, which the gate scan, the
-- QR and the console search all rely on.
--
-- A second docket in the same family does not mint a code of its own: the
-- family has one pass, and it keeps the root's code.
--
-- Codes already issued are untouched and keep working.
-- ====================================================================

create or replace function public.issue_pass(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email  text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ok     boolean;
  v_root   text;
  v_name   text;
  v_team   boolean;
  v_prefix text;
  v_code   text;
  v_try    integer := 0;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin','president','vice_president','treasurer','joint_treasurer','events','operations','volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only committee accounts and volunteers can issue a pass'; end if;

  select coalesce(nullif(r.root_reg_id, ''), r.reg_id),
         coalesce(nullif(trim(r.lead_name), ''), 'DELEGATE'),
         (coalesce(r.participants, 1) > 1 or coalesce(nullif(trim(r.team_members), ''), '') <> '')
    into v_root, v_name, v_team
    from public.registrations r
   where r.reg_id = p_reg_id;

  if v_root is null then raise exception 'no such docket'; end if;

  -- The family's code lives on the root. A sibling never gets its own.
  select payment_code into v_code from public.registrations where reg_id = v_root;

  if v_code is null or v_code = '' then
    v_prefix := upper(regexp_replace(v_name, '[^A-Za-z]+', '-', 'g'));
    v_prefix := trim(both '-' from v_prefix);
    if v_prefix = '' then v_prefix := 'DELEGATE'; end if;
    if length(v_prefix) > 18 then v_prefix := left(v_prefix, 18); v_prefix := trim(both '-' from v_prefix); end if;
    if v_team then v_prefix := v_prefix || '-TEAM'; end if;

    loop
      v_try := v_try + 1;
      v_code := v_prefix || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
      begin
        update public.registrations set payment_code = v_code, updated_at = now() where reg_id = v_root;
        exit;
      exception when unique_violation then
        if v_try > 8 then raise; end if;
      end;
    end loop;
  end if;

  update public.registrations
     set pass_issued_at = coalesce(pass_issued_at, now()),
         updated_at = now()
   where reg_id = p_reg_id;

  return (
    select jsonb_build_object(
             'reg_id', r.reg_id, 'code', v_code, 'name', r.lead_name,
             'email', r.email, 'team_name', r.team_name, 'verified', r.status = 'Payment Verified & Confirmed',
             'issued_at', r.pass_issued_at, 'participants', r.participants, 'amount', r.payable_amount,
             'arenas', coalesce((
               select jsonb_agg(jsonb_build_object('title', i.event_title, 'members', i.team_members) order by i.event_title)
                 from public.registration_items i where i.reg_id = r.reg_id), '[]'::jsonb))
      from public.registrations r where r.reg_id = p_reg_id
  );
end;
$function$;

revoke all on function public.issue_pass(text) from public;
grant execute on function public.issue_pass(text) to authenticated;
