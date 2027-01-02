// The logic lives in handler.ts in this repo, imported remotely so the
// dashboard editor only has to carry these three lines. Bump the ?v= when the
// handler or the shared mail module changes: the runtime caches by full URL.
// Deploy with JWT verification OFF: Supabase Auth is the caller, and it
// authenticates itself with the webhook signature, not a user token.
import handler from 'https://raw.githubusercontent.com/srini-vasan-r10/yukti27/main/supabase/functions/mail-hook/handler.ts?v=1'

Deno.serve(handler)
