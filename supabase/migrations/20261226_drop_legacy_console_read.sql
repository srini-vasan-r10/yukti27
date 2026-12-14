-- YUKTI '27 — remove the policy that let every committee login read the money
--
-- "console reads registrations" was created in the dashboard before the role
-- work, and it asked only whether the caller was a committee login. Permissive
-- policies are OR'd, so it kept handing every events and operations account the
-- full row — amounts included — no matter what the newer policy said. It goes;
-- the console reads public.console_dockets instead, and the table is finance.

drop policy if exists "console reads registrations" on public.registrations;
