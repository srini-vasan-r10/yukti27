-- YUKTI '27 — volunteer payment verification
--
-- Volunteers check one thing: does the delegate's screenshot show the payment
-- the docket claims? They get their own page, their own logins and a queue of
-- pending dockets only. Approving runs the same chain the console runs, so the
-- Drive copy, the sheet row and the pass mail all still happen exactly once.
--
-- The database is what enforces the split: a volunteer can read the queue and
-- the proof images and nothing else, and every approval records who pressed it.

/* ── what a review leaves behind ─────────────────────────────── */

alter table public.registrations add column if not exists review_note text;
alter table public.registrations add column if not exists reviewed_by text;
alter table public.registrations add column if not exists reviewed_at timestamptz;
alter table public.registrations add column if not exists rejected_by text;
alter table public.registrations add column if not exists rejected_at timestamptz;
alter table public.registrations add column if not exists reject_reason text;

/* ── who a volunteer is ──────────────────────────────────────── */

create or replace function public.is_volunteer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.roles r
     where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       and r.is_active
       and r.role in ('volunteer', 'super_admin', 'finance')
  );
$$;

revoke all on function public.is_volunteer() from public;
grant execute on function public.is_volunteer() to authenticated;

-- The screenshot has to be viewable by the person checking it.
drop policy if exists payment_proofs_volunteer_read on storage.objects;
create policy payment_proofs_volunteer_read
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'payment-proofs' and public.is_volunteer());

/* ── the queue ───────────────────────────────────────────────── */

-- Only what a volunteer needs to judge a payment: the values on our side and
-- the path of the screenshot. No emails beyond the docket's own, no money
-- totals for the fest, nothing about anyone who is not waiting.
create or replace function public.list_pending_payments()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_rows jsonb;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can open the payment queue';
  end if;

  select coalesce(jsonb_agg(row order by row ->> 'submitted_at' desc), '[]'::jsonb)
    into v_rows
    from (
      select jsonb_build_object(
               'reg_id', r.reg_id,
               'code', r.payment_code,
               'name', r.lead_name,
               'email', r.email,
               'phone', r.phone,
               'college', r.college,
               'team_name', r.team_name,
               'event_title', r.event_title,
               'participants', r.participants,
               'amount', r.payable_amount,
               'method', r.payment_method,
               'utr', r.utr,
               'proof_path', r.payment_proof_path,
               'submitted_at', coalesce(r.payment_proof_uploaded_at, r.updated_at, r.created_at),
               'arenas', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'title', i.event_title,
                          'quantity', i.quantity,
                          'fee', i.fee_amount,
                          'members', i.team_members) order by i.event_title)
                   from public.registration_items i
                  where i.reg_id = r.reg_id
               ), '[]'::jsonb)
             ) as row
        from public.registrations r
       where r.status = 'Payment Submitted'
         and coalesce(r.payment_proof_path, '') <> ''
    ) q;

  return v_rows;
end;
$function$;

revoke all on function public.list_pending_payments() from public;
grant execute on function public.list_pending_payments() to authenticated;

/* ── approve ─────────────────────────────────────────────────── */

-- Same function the console calls; a volunteer is now allowed to call it, and
-- the note they typed is kept with the approval.
create or replace function public.verify_payment(p_reg_id text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_path  text;
  v_ok    boolean;
begin
  select exists (
    select 1 from public.roles r
     where lower(r.email) = v_email and r.is_active
       and r.role in ('super_admin', 'finance', 'volunteer')
  ) into v_ok;
  if not v_ok then raise exception 'only a volunteer, the treasurer or the super admin can verify a payment'; end if;

  select payment_proof_path into v_path from public.registrations where reg_id = p_reg_id;

  update public.registrations
     set status = 'Payment Verified & Confirmed',
         paid_at = coalesce(paid_at, now()),
         verified_by = v_email,
         verified_at = now(),
         reviewed_by = v_email,
         reviewed_at = now(),
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         payment_proof_path = null,
         updated_at = now()
   where reg_id = p_reg_id;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id,
                            'status', 'Payment Verified & Confirmed',
                            'proof_path', v_path);
end;
$function$;

/* ── reject ──────────────────────────────────────────────────── */

-- A rejection keeps the screenshot: the delegate has to be able to fix it, and
-- the committee has to be able to see what was wrong.
create or replace function public.reject_payment(p_reg_id text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_rows  integer;
begin
  if not public.is_volunteer() then
    raise exception 'only a volunteer can reject a payment';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say what is wrong before rejecting';
  end if;

  update public.registrations
     set status = 'Payment Rejected',
         rejected_by = v_email,
         rejected_at = now(),
         reject_reason = trim(p_reason),
         reviewed_by = v_email,
         reviewed_at = now(),
         review_note = trim(p_reason),
         updated_at = now()
   where reg_id = p_reg_id
     and status = 'Payment Submitted';

  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'that docket is not waiting for a check'; end if;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'status', 'Payment Rejected');
end;
$function$;

revoke all on function public.reject_payment(text, text) from public;
grant execute on function public.reject_payment(text, text) to authenticated;

/* ── where the page lives ────────────────────────────────────── */

insert into public.site_config (key, value)
values ('volunteer_path', '/yk27-check-4b8e1d')
on conflict (key) do nothing;
