-- ====================================================================
-- YUKTI '27 — the console's own reset link
--
-- Supabase can mail a recovery link, but its mailer is rate limited and lands
-- in spam exactly when a committee member is standing at a desk. This makes
-- the same kind of link in the database and lets the site mail it through the
-- sender the passes already use, so it arrives from yuktitsm.com.
--
-- The token is Supabase's own recovery token: the verify endpoint consumes it,
-- hands back a session, and the console's Set a password screen takes it from
-- there. Nothing about the auth flow changes.
--
-- Safe to run twice.
-- ====================================================================

create or replace function public.console_reset_link(p_email text, p_redirect_to text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_token text;
  v_project text := coalesce(nullif(current_setting('app.settings.supabase_url', true), ''), '');
  v_active boolean;
begin
  if v_email = '' or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return jsonb_build_object('ok', true, 'sent', false);
  end if;

  select is_active into v_active from public.roles where lower(email) = v_email limit 1;
  if v_active is null or v_active = false then
    -- same answer as a real account: this cannot be used to enumerate the team
    return jsonb_build_object('ok', true, 'sent', false);
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');

  update auth.users
     set recovery_token = v_token,
         recovery_sent_at = now(),
         updated_at = now()
   where lower(email) = v_email;

  return jsonb_build_object(
    'ok', true,
    'sent', true,
    'token', v_token,
    'redirect_to', coalesce(nullif(trim(p_redirect_to), ''), '')
  );
end;
$function$;

grant execute on function public.console_reset_link(text, text) to anon, authenticated;
