-- YUKTI '27 — one-time sign-in codes we send ourselves.
--
-- Supabase's own mailer cannot carry a six-digit code we choose, and its
-- template box silently truncates, so the code is ours: a hashed six-digit
-- code, an expiry, an attempt counter, and one row per request.
create table if not exists public.signin_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists signin_codes_email_created_idx
  on public.signin_codes (lower(email), created_at desc);

-- Only the Edge Function (service role) touches this table.
alter table public.signin_codes enable row level security;
revoke all on public.signin_codes from anon, authenticated;
