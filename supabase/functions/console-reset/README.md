Deploy: `supabase functions deploy console-reset --no-verify-jwt`

It needs no secrets of its own: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are
provided to every edge function. The mail sender, key and endpoint are read from
site_config, the same rows the pass mail uses.
