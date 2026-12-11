-- YUKTI '27 — the person behind the volunteer login
--
-- The five logins are shared: a batch of volunteers works a shift with
-- volunteer1 to volunteer5, then the next batch gets the same credentials. So
-- the credential only says which shift checked a payment. Every approval and
-- rejection also carries the person's name and register number, and that is
-- what the sheet and the docket history show.

alter table public.registrations add column if not exists reviewed_by_name text;
alter table public.registrations add column if not exists reviewed_by_regno text;

create or replace function public.verify_payment(p_reg_id text, p_note text default null, p_name text default null, p_regno text default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_path  text;
  v_ok    boolean;
  v_at    timestamptz := now();
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
  v_regno text := nullif(trim(coalesce(p_regno, '')), '');
  v_who   text;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin', 'finance', 'volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only a volunteer, the treasurer or the super admin can verify a payment'; end if;

  -- A volunteer has to say who they are; the console does not.
  if exists (select 1 from public.roles r where lower(r.email) = v_email and r.role = 'volunteer')
     and v_name is null then
    raise exception 'put your name in before approving';
  end if;

  v_who := coalesce(v_name || case when v_regno is null then '' else ' (' || v_regno || ')' end, v_email);

  select payment_proof_path into v_path from public.registrations where reg_id = p_reg_id;

  update public.registrations
     set status = 'Payment Verified & Confirmed',
         paid_at = coalesce(paid_at, v_at),
         verified_by = v_who,
         verified_at = v_at,
         reviewed_by = v_email,
         reviewed_by_name = v_name,
         reviewed_by_regno = v_regno,
         reviewed_at = v_at,
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         payment_proof_path = null,
         updated_at = v_at
   where reg_id = p_reg_id;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id,
                            'status', 'Payment Verified & Confirmed',
                            'verified_by', v_who, 'verified_at', v_at,
                            'proof_path', v_path);
end;
$function$;

create or replace function public.reject_payment(p_reg_id text, p_reason text, p_name text default null, p_regno text default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_rows  integer;
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
  v_regno text := nullif(trim(coalesce(p_regno, '')), '');
  v_who   text;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can reject a payment';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say what is wrong before rejecting';
  end if;
  if exists (select 1 from public.roles r where lower(r.email) = v_email and r.role = 'volunteer')
     and v_name is null then
    raise exception 'put your name in before rejecting';
  end if;

  v_who := coalesce(v_name || case when v_regno is null then '' else ' (' || v_regno || ')' end, v_email);

  update public.registrations
     set status = 'Payment Rejected',
         rejected_by = v_who,
         rejected_at = now(),
         reject_reason = trim(p_reason),
         reviewed_by = v_email,
         reviewed_by_name = v_name,
         reviewed_by_regno = v_regno,
         reviewed_at = now(),
         review_note = trim(p_reason),
         updated_at = now()
   where reg_id = p_reg_id
     and status = 'Payment Submitted';

  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'that docket is not waiting for a check'; end if;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'status', 'Payment Rejected', 'rejected_by', v_who);
end;
$function$;

revoke all on function public.reject_payment(text, text, text, text) from public;
grant execute on function public.reject_payment(text, text, text, text) to authenticated;
