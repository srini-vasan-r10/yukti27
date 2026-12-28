# YUKTI '27 — Supabase and payments

The site talks to Supabase over plain `fetch`: no SDK in the bundle. This
folder holds the database migration and the Razorpay edge function.

## What is live

Project: `ospfuodcoyybtdgxbhar` (`https://ospfuodcoyybtdgxbhar.supabase.co`).

- `public.registrations` — one row per delegate docket.
- `public.registration_items` — one row per arena inside a docket.
- `public.roles` — committee accounts and their role.
- `public.submit_registration(p jsonb)` — the only thing the public key may
  run. It writes the docket and its line items in one transaction, totals the
  fee server side, and refuses to let a browser mark a payment as verified.
- `public.docket_overview` — the console's read, with a docket's arenas folded
  into one line.

Row level security: the public key can insert through the function and read
nothing. Committee accounts (a row in `public.roles`) can read dockets and line
items. Only the service role, used inside the edge function, writes payment
state.

## Applying the migration

`migrations/20261211_multi_event_registration.sql` is written to be safe to run
twice. Paste it into the Supabase SQL editor and run it. Verified on
2026-12-11: a two-arena docket wrote `event_count = 2`, `total_amount = 1250`
and both line items, and anon reads were refused.

## The Razorpay function

`functions/razorpay-order/index.ts` does two things:

- `{ "action": "create", "reg_id": "..." }` recomputes the amount from the
  docket's line items (never from the browser), creates the Razorpay order and
  stores its id. It returns `order_id`, `amount`, `key_id` and the prefill.
- `{ "action": "verify", "reg_id": "...", "razorpay_order_id": "...",
  "razorpay_payment_id": "...", "razorpay_signature": "..." }` checks the
  HMAC-SHA256 signature with the key secret and, only then, marks the docket
  `Payment Verified & Confirmed`.

Deploy it from the dashboard (Edge Functions → new function → paste the file)
or with the CLI (`supabase functions deploy razorpay-order --project-ref
ospfuodcoyybtdgxbhar`). Then set the secrets:

| Secret | Where it comes from |
| --- | --- |
| `RAZORPAY_KEY_ID` | Razorpay dashboard → Account & Settings → API keys |
| `RAZORPAY_KEY_SECRET` | same screen, shown once when the key is generated |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by the platform.

Finally, put the same key id in Vercel as `VITE_RAZORPAY_KEY_ID` (Production and
Preview) and redeploy. Only the key id goes in Vercel: the secret lives in the
edge function and nowhere else.

Without `VITE_RAZORPAY_KEY_ID` the site stays in manual mode: every docket is
saved as `Pending Payment`, and the delegate pays by UPI QR, then uploads the
screenshot of the payment for a committee member to verify. That is the coded
fallback, not an error.

## Committee accounts

Supabase → Authentication → Add user (auto-confirm), then one row in
`public.roles`: `email`, `display_name`, `role` (`super_admin`, `president`,
`vice_president`, `events`, `operations`, `finance`), `is_active`.
