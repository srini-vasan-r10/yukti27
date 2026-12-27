-- Contact consent on the delegate account.
--
-- The account itself carries the answer (auth user metadata: marketing_consent
-- boolean and marketing_consent_at). These two columns mirror it onto the
-- delegate's dockets so the console CSV can show the committee who opted in.
-- The checkbox is optional: registration works with it unticked, and an account
-- that never ticked it stores false with a null timestamp.

alter table public.registrations
  add column if not exists marketing_consent boolean not null default false,
  add column if not exists marketing_consent_at timestamptz;

create or replace function public.set_contact_consent(p_email text, p_consent boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(nullif(auth.jwt()->>'email', ''), p_email, '')));
begin
  if v_email = '' then
    return;
  end if;
  update public.registrations
     set marketing_consent = coalesce(p_consent, false),
         marketing_consent_at = case when coalesce(p_consent, false) then now() else null end
   where lower(email) = v_email;
end;
$$;

grant execute on function public.set_contact_consent(text, boolean) to anon, authenticated;
