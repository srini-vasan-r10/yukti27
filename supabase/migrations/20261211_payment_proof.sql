-- YUKTI '27 — UPI payment proof, verified by a human
--
-- A delegate who pays by UPI uploads a screenshot and types the UTR. Nothing
-- auto-confirms: the docket stays Payment Submitted until someone with the
-- money role opens it in the console and marks it verified. Verifying deletes
-- the screenshot, so nothing accumulates.

alter table public.registrations
  add column if not exists payment_code text,
  add column if not exists utr text,
  add column if not exists payment_proof_path text,
  add column if not exists payment_proof_uploaded_at timestamptz,
  add column if not exists verified_by text,
  add column if not exists verified_at timestamptz;

/* ── where the screenshot lives ───────────────────────────────── */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880,
        array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/png','image/jpeg','image/webp','application/pdf'];

drop policy if exists payment_proofs_insert on storage.objects;
create policy payment_proofs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

drop policy if exists payment_proofs_console_read on storage.objects;
create policy payment_proofs_console_read on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-proofs' and public.is_console_member());

drop policy if exists payment_proofs_console_delete on storage.objects;
create policy payment_proofs_console_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'payment-proofs' and public.is_console_member());

/* ── the delegate attaches the proof to their own docket ──────── */

create or replace function public.attach_payment_proof(p_reg_id text, p_path text, p_utr text)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_rows  integer;
begin
  if v_email = '' then raise exception 'sign in first'; end if;
  if coalesce(trim(p_utr), '') = '' then raise exception 'the UTR is required'; end if;
  if coalesce(trim(p_path), '') = '' then raise exception 'the screenshot is required'; end if;

  update public.registrations
     set utr = trim(p_utr),
         payment_proof_path = p_path,
         payment_proof_uploaded_at = now(),
         payment_method = coalesce(nullif(payment_method, ''), 'UPI'),
         status = 'Payment Submitted',
         updated_at = now()
   where reg_id = p_reg_id
     and lower(coalesce(email, '')) = v_email
     and status in ('Pending Payment', 'Payment Submitted');

  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'no pending docket found for this account'; end if;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'status', 'Payment Submitted');
end;
$function$;

revoke all on function public.attach_payment_proof(text, text, text) from public;
grant execute on function public.attach_payment_proof(text, text, text) to authenticated;

/* ── a human verifies it, and the screenshot goes away ────────── */

create or replace function public.verify_payment(p_reg_id text)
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
     where lower(r.email) = v_email
       and r.is_active
       and r.role in ('super_admin', 'finance')
  ) into v_ok;
  if not v_ok then raise exception 'only the treasurer and the super admin can verify a payment'; end if;

  select payment_proof_path into v_path
    from public.registrations where reg_id = p_reg_id;

  update public.registrations
     set status = 'Payment Verified & Confirmed',
         paid_at = coalesce(paid_at, now()),
         verified_by = v_email,
         verified_at = now(),
         payment_proof_path = null,
         updated_at = now()
   where reg_id = p_reg_id;

  if v_path is not null then
    delete from storage.objects where bucket_id = 'payment-proofs' and name = v_path;
  end if;

  return jsonb_build_object('ok', true, 'reg_id', p_reg_id, 'status', 'Payment Verified & Confirmed');
end;
$function$;

revoke all on function public.verify_payment(text) from public;
grant execute on function public.verify_payment(text) to authenticated;

/* ── a short code per docket, for matching a bank statement ────── */

create unique index if not exists registrations_payment_code_idx
  on public.registrations (payment_code) where payment_code is not null;

create or replace function public.ensure_payment_code(p_reg_id text)
returns text
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_code  text;
  v_try   integer := 0;
begin
  if v_email = '' then raise exception 'sign in first'; end if;

  select payment_code into v_code
    from public.registrations
   where reg_id = p_reg_id and lower(coalesce(email, '')) = v_email;
  if v_code is not null and v_code <> '' then return v_code; end if;

  loop
    v_try := v_try + 1;
    v_code := 'YKT-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    begin
      update public.registrations
         set payment_code = v_code, updated_at = now()
       where reg_id = p_reg_id and lower(coalesce(email, '')) = v_email;
      exit;
    exception when unique_violation then
      if v_try > 8 then raise; end if;
    end;
  end loop;

  return v_code;
end;
$function$;

revoke all on function public.ensure_payment_code(text) from public;
grant execute on function public.ensure_payment_code(text) to authenticated;

/* ── the UPI handle lives in site_config, empty until he gives it ── */


insert into public.site_config (key, value) values ('upi_id', '')
on conflict (key) do nothing;
