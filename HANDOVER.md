# YUKTI '27 — handover

Written 27 December 2026. Everything below is on a local branch in `/workspace/revertwork`.
**Nothing has been pushed. Nothing has been deployed.** No commit leaves this machine until the
owner says go.

Repo: `https://github.com/srini-vasan-r10/yukti27` · live site: `https://www.yuktitsm.com/`
Supabase project: `ospfuodcoyybtdgxbhar` (display name "Yukti 27").

---

## 1. What was built, in the order it was built

Ten additions the owner picked on 27 December. Each one was photographed at desktop and phone
width before it was reported. Design was not touched: the additions reuse the live type scale,
card treatments, colours and motion.

| # | Item | Commit | Files |
|---|------|--------|-------|
| 1 | Add to calendar, one per arena on the docket, as a real `.ics` | `888ac50` | `src/pages/DelegateLoginPage.jsx`, `src/utils/festIcs.js` (new) |
| 2 | Resume an unpaid docket on any device | `293e860` | `src/components/RegistrationSection.jsx`, `src/pages/DelegateLoginPage.jsx` |
| 3 | Search inside the arena list on the registration page | `3a67f3e` | `src/components/RegistrationSection.jsx` |
| 4 | Per-arena share link with its own preview tags | `b4a4897` | `prerender.js`, `src/App.jsx`, `src/components/ShareArenaLink.jsx` (new), `src/pages/ManagementEventsPage.jsx`, `src/pages/CulturalEventsPage.jsx`, `src/styles/global.css` |
| 5 | Team join link: the lead invites, members fill only their own row | `5a4bbf4` | `src/App.jsx`, `src/pages/DelegateLoginPage.jsx`, `src/pages/TeamJoinPage.jsx` (new), `src/utils/teamJoinService.js` (new), `supabase/migrations/20261243_team_join.sql` (new) |
| 6 | Two unpaid-docket reminder mails, at 24h and 48h, then stop | `8c952ed`, fixed in `c6ea4b7` | `supabase/migrations/20261244_unpaid_reminders.sql` (new), `supabase/functions/unpaid-reminders/{handler,index}.ts` (new), `scripts/reminder-harness.mjs` (new, dev only) |
| 7 | Receipt as a server-drawn PDF; the browser-drawn bill image is gone | `d38e930` | `supabase/migrations/20261245_receipt_payload.sql` (new), `supabase/functions/receipt/{handler,receipt,pdf,index}.ts` (new), `src/utils/receiptService.js` (new), `src/components/ReceiptModal.jsx`, `scripts/receipt-harness.mjs` (new, dev only) |
| 8 | Live notice card on open tabs, plus a one-press mail blast from the console | `36ff8b9` | `src/components/AnnouncementToast.jsx` (new), `src/components/ConsoleBell.jsx`, `src/App.jsx`, `supabase/migrations/20261246_announcement_blast.sql` (new), `supabase/functions/announce/{handler,index}.ts` (new) |
| 9 | The pass opens with no signal, stamped with when it was saved | `c6ea4b7` and `a625075` | `src/utils/offlinePass.js` (new), `public/sw.js` (new), `src/main.jsx`, `src/pages/PassViewPage.jsx`, `scripts/cdp-offline-shot.mjs` (new, dev only) |
| 10 | Results site as its own build and deploy target | `a1f04a5`, tidy-up `7ab3c96` | `vite.results.config.js` (new), `results-site/{index.html,main.jsx,vercel.json}` (new), `src/utils/resultsStore.js`, `src/pages/ResultsCardsPage.jsx`, `src/styles/results-cards.css`, `package.json` |

Item 9 landed in two commits: the service worker and the saved copy went in with the reminder
fix by mistake (`c6ea4b7`), and the QR fix for the saved copy followed in `a625075`.

### What each one does, in one line

1. **Add to calendar** — every arena on a delegate's docket has its own action; it downloads an
   `.ics` with the arena, its day, its reporting time and the venue.
2. **Resume** — a docket picked on a phone opens on a laptop, with its arenas and rosters intact.
3. **Search** — a search box inside the arena list filters by name, track and team size.
4. **Share link** — `/arena/<id>` is a real page with its own title, description and preview image.
   The copied link carries no query string and no personal data.
5. **Team join** — a lead gets one link per team, `/join/<token>`; a member opens it, types only
   their own name, phone and college, and lands on that team's roster.
6. **Reminders** — two mails, ever, per docket: at 24h and at 48h, and both stop the moment the
   docket is paid. The kind follows the docket's age, so nobody is told "a day ago" about a
   week-old docket. A docket paid between two runs is skipped at claim time.
7. **Receipt** — a one-page A4 PDF drawn on the server from the database, so it cannot show a
   figure the console disagrees with. Only the docket's own address or a committee account can
   draw it.
8. **Announcements** — a notice posted in the console appears on open tabs within a minute, and
   "Mail to all" sends the same words to every docket address, once each.
9. **Offline pass** — the pass is kept on the device with the minute it was saved, and `/p/<code>`
   still draws it with no signal, with a line saying the copy only shows and the desk scan decides.
   The service worker caches only what draws a page: never the registry, the console or the
   functions.
10. **Results site** — `npm run build:results` builds a 341 KB standalone page into `dist-results/`
    for `results.yuktitsm.com`.

---

## 2. Item 10 — state and deploy notes

**Built, photographed at 1440 and 390, not deployed.**

- Build: `npm run build:results` → `dist-results/` (about 341 KB: one page, the results cards,
  the two results JSON files, the logo, `robots.txt`, `sitemap.xml`). The build does **not** copy
  the main site's `public/` folder, which carries 29 MB of video and 3D models this page never uses.
- The page is the same component the main site runs (`src/pages/ResultsCardsPage.jsx`), imported
  from `src/`, so there is no second copy to drift.
- `?sample=1` shows the invented preview file, labelled "Sample data · preview only". Without it
  the page reads the real results.
- Source of truth: `public/results.json` (schedule side) plus `public.event_results` in Supabase
  (what the committee posts). A posted result wins and shows on the next load, with no deploy.

### What the owner has to do himself

1. **Vercel**: create a project from the same repo. Root directory: repository root.
   Build command: `npm run build:results`. Output directory: `dist-results`. Framework preset:
   Vite. Nothing else needs setting; there are no new environment variables, because the results
   page reads the same public Supabase URL and anon key the main site already ships.
2. **Hostinger DNS**: add the CNAME he already has planned —
   `results` → `cname.vercel-dns.com`. Then add `results.yuktitsm.com` as a custom domain on the
   Vercel project so the certificate is issued.
3. `results-site/vercel.json` already carries the SPA rewrite, so a shared link like
   `/#the-apex-manager` resolves.

---

## 3. Migrations that still have to be run in Supabase

Run these in the SQL editor of project `ospfuodcoyybtdgxbhar`, in this order. All are written to be
safe to run twice. **None of them has been run yet.** The receipt, announce and reminder edge
functions are also **not deployed**.

| File | What it creates |
|------|-----------------|
| `supabase/migrations/20261243_team_join.sql` | `team_invites` plus `create_team_invite`, `team_invite_info`, `join_team` (item 5) |
| `supabase/migrations/20261244_unpaid_reminders.sql` | `reminder_sends` plus `unpaid_reminders_due`, `claim_reminder`, `release_reminder`, and the hourly pg_cron tick (item 6) |
| `supabase/migrations/20261245_receipt_payload.sql` | `receipt_payload` (item 7) |
| `supabase/migrations/20261246_announcement_blast.sql` | `announcement_sends` plus `announcement_recipients`, `claim_announcement`, `release_announcement` (item 8) |

### The blocker, checked live on 27 December 2026

The project was opened in a browser and the SQL editor was queried. All three of these are
**missing**:

- `pg_cron` — not installed
- `pg_net` — not installed
- a Supabase Vault secret named `service_role_key` — no such row

Because of that, `20261244_unpaid_reminders.sql` will create its tables and functions but skip the
schedule, with a notice, instead of failing. Nothing was faked and nothing was run.

**The owner has to**: Database → Extensions → enable `pg_cron`; enable `pg_net`; then
Project Settings → Vault → add a secret named `service_role_key` holding the project's
service-role key (Project Settings → API). That key must be pasted by him, never in chat.
Once those exist, re-running `20261244` schedules the hourly tick at `:07` past each hour.

### Reminder volume on the first run

Counted against the live database on 27 December, before anything was written:

- **1 docket** would be mailed on the first run, and it gets the **24h** mail.
- **0 dockets** would get the 48h mail on that run.
- That one docket is `Pending Payment`, owes a balance, is not part-paid, and is not rejected.

The agreed guard was 50; this is well under it.

### Test send, agreed but not done

The owner asked for a throwaway docket, not the real pending delegate: create one, run the reminder
against it, check the mail lands and the gold button works, then delete the docket and any row the
run wrote. This needs the edge function deployed and the migration run first, so it is still open.

---

## 4. Branch state

- Working copy: `/workspace/revertwork`
- `git status` clean; **nothing pushed**; **nothing deployed**
- Latest commit: `7ab3c96`
- Build recipe used for every screenshot:
  `node node_modules/vite/bin/vite.js build` then `node prerender.js`, serve `dist/` with
  `python3 -m http.server`, capture with `node scripts/cdp-shot.mjs <url> <w> <h> <out>`
  (`SHOT_GPU=1` for the 3D robot, `SHOT_VIEWPORT=1` for viewport-only captures).
- The results site has its own build: `npm run build:results`, then serve `dist-results/`.

---

## 5. Open questions for the owner

1. **Mail blast audience** — item 8 mails every address that holds a docket, including dockets not
   yet paid. He has not said whether it should go to verified delegates only. The change is one
   line in `announcement_recipients()` (`and r.status <> 'Cancelled'` becomes a verified-only
   condition). **Unanswered.**
2. Whether the arena page should hide POC names and numbers from shared links. The preview tags
   carry none, but the card on the page still shows them. **Unanswered.**
3. Whether per-arena pages belong in `sitemap.xml` — deferred to the next sitemap regeneration.
   **Unanswered.**

---

## 6. Things worth knowing before touching this code

- The site's design is frozen. Add elements; do not restyle what is live. New sections reuse the
  live type scale, card treatments, colours and hero motion exactly.
- No feature-demo microcopy, no site-wide status pill, no glitch title settle, no sparkles.
- The rupee sign cannot be printed with the base-14 PDF fonts, so the receipt writes "Rs." on
  purpose. A rupee glyph there prints as a black box.
- `public/sw.js` must never cache `/rest/`, `/auth/`, `/functions/` or `/storage/`. A gate check
  answered from a stale copy would be worse than a slow one.
- The reminder and receipt edge functions are imported by `index.ts` from the `main` branch of
  GitHub, the same pattern `pass-mail` uses. **They do nothing until those files are pushed**, so
  the deploy order is: push, then deploy the functions, then run the migrations.

---

## 6b. The volunteer desk, as of 29 December evening

Live on main `93f4b67`:

- **Sign-in.** A volunteer signs in with the username and password the committee
  issued, on `/yk27-check-4b8e1d`. The address is `<username>@volunteers.yuktitsm.com`
  (the console creates accounts on that domain); the desk also tries
  `@volunteers.yuktitsm.local` for the older shared logins made by hand. Mailed-code
  sign-in still works for committee addresses. A personal login is not asked for a
  name and register number; the record takes the login name.
- **One live session per login.** Signing in mints `session_id` on the
  `volunteer_logins` row (`volunteer_start_session`). Every desk call checks it
  first (`volunteer_session_ok`, inside `src/utils/gateService.js`), and when it
  fails the desk raises `yk27:session-ended`, drops the session and returns to the
  sign-in screen with the reason. A second sign-in therefore stops the first phone.
- **The counter is the login's role.** `gate` -> gate entry, `food` -> food token,
  `arena` -> arena, `spot` -> spot registration. The picker is gone for volunteers
  and the heading follows the counter. Enforced in the database too:
  `volunteer_role_allows('gate'|'food'|'arena'|'spot')` is checked inside
  `record_gate_entry`, `issue_food_token` and `record_arena_entry`.
- **Who counts as a volunteer.** `is_volunteer()` now includes an active row in
  `volunteer_logins`, not only `public.roles` and the full-access list.
- **A cancelled or voided docket is not a paid pass.** `docket_is_paid()` treats
  both as unpaid and `record_arena_entry` uses it, so a docket cancelled after its
  money came in (paid_at stays set) cannot walk through the gate or into an arena.

**The spot counter (role `spot`)** is live, UPI only. A walk-in fills the paper
form and pays at the counter; the team enters them afterwards, so the screen does
the whole thing in one press:

- `spot_lookup` finds an existing docket by phone, email or the start of a name -
  the duplicate check.
- `spot_register` takes name, phone, email, arenas, the money taken, the UTR and
  an optional receipt number, refuses a docket the same person already holds for
  that arena and refuses a UTR already used on another docket, files the docket as
  `Payment Verified & Confirmed` with the volunteer's login in `verified_by`,
  `reviewed_by`, `spot_counter`, and issues the pass. `spot_receipt_no` keeps the
  number from the slip. Both functions refuse any caller whose role is not `spot`.
- The pass and receipt are mailed from the counter through `pass-mail`; `issue_pass`
  and `claim_pass_send` accept an active spot login for that, and the mail always
  goes to the walk-in on the docket.
- The form asks only what a pass needs. The number of people comes from the
  arenas' team size; college and the note sit behind one optional fold.

Still open: the console has no editor for a docket's details, so the fields the
counter skips (college, team members, level/stream/course) cannot be filled in
afterwards yet. That is the next piece if the committee wants it.

## 7. Queue after the 29 December changes (profile, team name)

Live as of main `52a1dd4`: the profile step is four narrowing dropdowns (Level ->
Stream -> Course -> Year 1st..6th, lists in `src/config/profileOptions.js`),
`level`/`stream`/`course` are stored on the docket and shown in the console, the
team name is mandatory for team arenas with generate / reroll / keep, and the
delegate can change a team name from their docket until 23:59 the night before
their first event day. Migration `supabase/migrations/20261252_profile_and_team_name.sql`
is already applied to project `ospfuodcoyybtdgxbhar`.

Still to do, in order:

1. **Login OTP digit field.** One component, 8 boxes, login only. Red outline and
   red characters while incomplete; characters turn green left to right; the 8th
   digit auto-submits (there is NO Verify button and the send-code button is the
   only button in the flow); the field blinks red/green with a soft neon glow
   while the request is in flight, then settles solid green on success; on
   failure it glows red, clears, puts the cursor back on the first box and shows
   "Try again". No dead spinner. Used by the delegate login and the console login.
   Do not restyle the UTR field.
1b. **Test-account code, server-side.** The hour-derived code is currently checked
   in the browser (`testAccountCodes()` in `src/utils/testAccount.js`, used by
   `verifyEmailCode`). The owner asked for it enforced inside the `signin-code`
   edge function instead, as part of the UTR run, not as a separate push. Move the
   hour rule and the two-minute previous-hour grace there, deploy the function,
   and leave the browser check as a fast path only.

2. **UTR.** The OCR in `src/components/UpiPaymentPanel.jsx` still fills a UTR box
   that the no-UTR flow no longer submits, so the value is dropped. Store the
   extracted UTR on the docket at payment submission (`registrations.utr` already
   exists), show it in the console docket detail and the finance list, allow
   searching by it, and show "no UTR" plainly when OCR finds nothing. Never block
   on OCR.
3. **Android back.** Console screens are not history entries, so the phone's back
   gesture leaves the console for the home page. Give each console screen a real
   history entry (login, registrations list, docket detail, tabs), and check the
   delegate registration stepper the same way. Chrome on Android maps system back
   to history back; an installed PWA needs the back press caught. A real device
   cannot be tested from here - say so rather than claiming it works.

### Working on the live project from a fresh agent

- Repo: `github.com/srini-vasan-r10/yukti27`. The token is in the vault as
  "GitHub token yukti27"; `tools vault write-file --name "GitHub token yukti27"
  --key password` writes it to a file in the sandbox (never print it), then
  `git clone https://x-access-token:$(cat <path>)@github.com/srini-vasan-r10/yukti27.git`.
- Supabase SQL: vault entry "YUKTI '27 Supabase access token" (same write-file
  trick), then `POST https://api.supabase.com/v1/projects/ospfuodcoyybtdgxbhar/database/query`
  with `Authorization: Bearer <token>` and `{"query": "..."}`.
- Vercel: nothing to do. It deploys `main` automatically; a push is the release.
- Test delegate: `test@test.com`. Its fixed code is not a stored constant: it is the
  current IST hour in 12-hour form, digits alternating four times (7 PM ->
  77777777, 10 -> 10101010, 11 -> 11111111, 12 -> 12121212, 1 -> 11111111),
  worked out when the code is checked by `testAccountCodes()` in
  `src/utils/testAccount.js`. During the first two minutes of an hour the previous
  hour's code is still accepted, for a request typed at 11:59:59 that lands at
  12:00:00. Do not put a fixed code back. To skip the emailed code,
  POST `/auth/v1/token?grant_type=password` with that password and set
  `localStorage['yukti_console_session']` to {access_token, refresh_token,
  expires_at, email, fullName, phone, college} before loading `/register`.
- Cancel any test docket afterwards: `POST /rest/v1/rpc/cancel_pending_docket`
  `{"p_reg_id": "..."}` with the delegate's access token.

### Volunteer logins (next run, his ask of 29 Dec)

The desk cannot be used today because nothing creates a volunteer account: the
only sign-in is an email plus an emailed code, and no path makes that account.
What he asked for:

- A tab in the super-admin console to create a volunteer login: username,
  password the super admin sets, and the volunteer's role, all in one form.
- He can read that password again later, even after the volunteer changes it, so
  the volunteer's own change must write into the same reversible store.
- Four roles, picked at creation: gate entry, food token, arena entry, spot
  registration. Only the super admin changes a role afterwards. The President and
  Vice President see the list and the roles, and change nothing.
- One live session per volunteer login: a second sign-in ends the first.
- The desk knows the volunteer's role when they sign in and lets them do exactly
  that job.

Design to build on (decisions still open are marked):

1. `volunteer_logins(id, username unique, password_plain, role, active,
   created_by, created_at, updated_at, session_id, session_started_at)`, RLS on,
   no policies: only the SECURITY DEFINER functions below touch it. The password
   is readable by design, so it is stored as typed, never hashed; the table is
   never exposed to anon or authenticated through PostgREST.
2. `create_volunteer_login(username, password, role)` and
   `set_volunteer_password(username, password)` and `set_volunteer_role(...)`:
   each refuses unless `public.is_super_admin()`.
3. `volunteer_list()`: super admin, President and Vice President; returns username,
   role, active, created_at, and the password only to the super admin.
4. Sign-in: the open question is how the session is minted. Two routes:
   (a) give each volunteer a real Supabase auth user and have the RPC set its
       password, then the desk signs in with username -> that email + password.
       Clean sessions and RLS for free, but a second auth user per volunteer and
       the password has to be mirrored into `password_plain` anyway.
   (b) a custom `volunteer_login(username, password)` RPC returning a short-lived
       token the desk keeps, with the role inside it, and every desk function
       taking that token. No Supabase auth at all, but the desk's RLS assumptions
       have to be replaced by checks inside each function.
   (a) is less work and keeps the desk's existing role checks working; (b) is the
   only way to get "one live session" without fighting Supabase's token lifetime.
   Decide with him before building.
5. One live session: store `session_id` on the row, put it in the token (a claim
   for (a), the row itself for (b)), and refuse any request whose session id is
   not the current one. Signing in again overwrites it, which ends the old one.
