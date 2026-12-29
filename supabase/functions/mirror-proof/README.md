# mirror-proof

Copies a delegate's payment screenshot into the committee's Drive, and writes the
Drive file id back on the docket.

Deploy: the management API accepts a single file body, so the deployed source is
`handler.ts` followed by `Deno.serve(handler)`. `index.ts` is the repo's normal
entry point for the CLI (`supabase functions deploy mirror-proof`), which does the
same bundling.

Needs the project's default secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`SUPABASE_ANON_KEY`.
