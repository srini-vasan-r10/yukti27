-- ====================================================================
-- YUKTI '27 — the nightly move of payment proofs into Drive
--
-- The Supabase free plan gives 1 GB, so a proof cannot stay there for good. The
-- mirror-proof function copies each proof into the owner's Drive as it lands;
-- this migration adds the mark that says the Supabase object has been removed,
-- puts it on the console view, and schedules the nightly sweep.
--
-- The sweep copies any proof that still has no Drive copy, then deletes the
-- Supabase object of a proof whose Drive copy is at least a day old, so a bad
-- copy shows up in the console before the original is dropped.
--
-- Safe to run twice.
-- ====================================================================

alter table public.registrations add column if not exists proof_archived_at timestamptz;

comment on column public.registrations.proof_archived_at is
  'When the Supabase object was deleted after the Drive copy was made; the console reads proof_drive_url from then on.';

-- Appended at the end, which is the only change create or replace view allows.
create or replace view public.console_dockets as SELECT id,
    created_at,
    updated_at,
    reg_id,
    event_id,
    event_title,
    fee_amount,
        CASE
            WHEN can_read_finance() THEN payable_amount
            ELSE NULL::numeric
        END AS payable_amount,
    participants,
    lead_name,
    email,
    phone,
    college,
    academic_year,
    delegation_type,
    team_name,
    team_members,
    special_requirements,
        CASE
            WHEN can_read_finance() THEN payment_method
            ELSE NULL::text
        END AS payment_method,
        CASE
            WHEN can_read_finance() THEN transaction_ref
            ELSE NULL::text
        END AS transaction_ref,
    status,
        CASE
            WHEN can_read_finance() THEN verified_by
            ELSE NULL::text
        END AS verified_by,
        CASE
            WHEN can_read_finance() THEN verified_at
            ELSE NULL::timestamp with time zone
        END AS verified_at,
    event_count,
        CASE
            WHEN can_read_finance() THEN total_amount
            ELSE NULL::numeric
        END AS total_amount,
        CASE
            WHEN can_read_finance() THEN razorpay_order_id
            ELSE NULL::text
        END AS razorpay_order_id,
        CASE
            WHEN can_read_finance() THEN razorpay_payment_id
            ELSE NULL::text
        END AS razorpay_payment_id,
        CASE
            WHEN can_read_finance() THEN paid_at
            ELSE NULL::timestamp with time zone
        END AS paid_at,
        CASE
            WHEN can_read_finance() THEN payment_code
            ELSE NULL::text
        END AS payment_code,
        CASE
            WHEN can_read_finance() THEN utr
            ELSE NULL::text
        END AS utr,
        CASE
            WHEN can_read_finance() THEN payment_proof_path
            ELSE NULL::text
        END AS payment_proof_path,
        CASE
            WHEN can_read_finance() THEN payment_proof_uploaded_at
            ELSE NULL::timestamp with time zone
        END AS payment_proof_uploaded_at,
    pass_issued_at,
    pass_sent_at,
    pass_sent_to,
    checked_in_at,
        CASE
            WHEN can_read_finance() THEN review_note
            ELSE NULL::text
        END AS review_note,
        CASE
            WHEN can_read_finance() THEN reviewed_by
            ELSE NULL::text
        END AS reviewed_by,
        CASE
            WHEN can_read_finance() THEN reviewed_at
            ELSE NULL::timestamp with time zone
        END AS reviewed_at,
        CASE
            WHEN can_read_finance() THEN rejected_by
            ELSE NULL::text
        END AS rejected_by,
        CASE
            WHEN can_read_finance() THEN rejected_at
            ELSE NULL::timestamp with time zone
        END AS rejected_at,
        CASE
            WHEN can_read_finance() THEN reject_reason
            ELSE NULL::text
        END AS reject_reason,
        CASE
            WHEN can_read_finance() THEN paid_to_handle
            ELSE NULL::text
        END AS paid_to_handle,
        CASE
            WHEN can_read_finance() THEN paid_to_member
            ELSE NULL::text
        END AS paid_to_member,
        CASE
            WHEN can_read_finance() THEN reviewed_by_name
            ELSE NULL::text
        END AS reviewed_by_name,
        CASE
            WHEN can_read_finance() THEN reviewed_by_regno
            ELSE NULL::text
        END AS reviewed_by_regno,
    root_reg_id,
    voided_at,
    voided_by,
    voided_by_name,
    void_reason,
    handle_stamped_at,
    level,
    stream,
    course,
    proof_drive_id,
    proof_drive_url,
    proof_drive_at,
    proof_archived_at
   FROM registrations r
  WHERE is_console_member();

-- The shared secret the nightly job presents. Not a user key: it can only ask
-- for a sweep, which copies proofs that are already on file.
insert into public.site_config (key, value)
values ('proof_sweep_secret', encode(gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

-- 2:00 AM IST, when nobody is uploading.
select cron.unschedule('proof-drive-sweep') where exists (select 1 from cron.job where jobname = 'proof-drive-sweep');

select cron.schedule(
  'proof-drive-sweep',
  '30 20 * * *',
  $job$
  select net.http_post(
    url := 'https://ospfuodcoyybtdgxbhar.supabase.co/functions/v1/mirror-proof',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9zcGZ1b2Rjb3l5YnRkZ3hiaGFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5MjQ2ODksImV4cCI6MjExMjUwMDY4OX0.QCp_x3Odpw3GBY8PAH2qTdNV4J0dmRC4HGCk-AuMVW8'
    ),
    body := jsonb_build_object(
      'sweep', true,
      'secret', (select value from public.site_config where key = 'proof_sweep_secret')
    ),
    timeout_milliseconds := 120000
  );
  $job$
);
