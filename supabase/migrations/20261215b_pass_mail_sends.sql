-- ====================================================================
-- YUKTI '27 — the record behind "Email me the pass"
--
-- The pass-mail function mails a delegate their own pass. One row per send
-- lets it hold a caller to one mail a minute, so a stuck finger cannot drain
-- the mail quota. Nothing but the function's service key touches this table.
-- ====================================================================

create table if not exists public.pass_mail_sends (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  reg_id text,
  created_at timestamptz not null default now()
);

create index if not exists pass_mail_sends_email_idx
  on public.pass_mail_sends (email, created_at desc);

alter table public.pass_mail_sends enable row level security;
revoke all on public.pass_mail_sends from anon, authenticated;
