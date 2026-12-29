-- ====================================================================
-- YUKTI '27 — where the Drive copy of a payment proof lives
--
-- The Supabase free plan gives 1 GB, so proofs cannot stay there for good. The
-- mirror-proof function copies each one into the owner's Drive as it lands and
-- records the file id and link here; the nightly move then deletes the Supabase
-- object, and the console shows the proof from Drive instead of a broken image.
--
-- Safe to run twice.
-- ====================================================================

alter table public.registrations add column if not exists proof_drive_id  text;
alter table public.registrations add column if not exists proof_drive_url text;
alter table public.registrations add column if not exists proof_drive_at  timestamptz;

comment on column public.registrations.proof_drive_id is
  'Drive file id of the mirrored payment screenshot; the console falls back to it when the Supabase object is gone.';

-- The console reads the view, so the three columns have to be on it too.
-- Appended at the end, which is the only change create or replace view allows.
create or replace view public.console_dockets as  SELECT id,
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
    proof_drive_at
   FROM registrations r
  WHERE is_console_member();
