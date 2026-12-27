// The logic lives in handler.ts in this repo, imported remotely so the
// dashboard editor only has to carry these three lines.
import handler from 'https://raw.githubusercontent.com/srini-vasan-r10/yukti27/main/supabase/functions/unpaid-reminders/handler.ts?v=1'

Deno.serve(handler)
