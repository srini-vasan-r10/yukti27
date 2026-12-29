// Supabase's deploy API takes one file, so the deployed copy is handler.ts with
// these two lines appended (see README.md here). Kept separate so the logic is
// readable in the repo.
import handler from './handler.ts'

Deno.serve(handler)
