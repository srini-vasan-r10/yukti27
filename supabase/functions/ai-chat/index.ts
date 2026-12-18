// The logic lives in handler.ts beside this file, and the CLI bundles it into
// the deployment. It used to be imported from GitHub at request time so the
// dashboard editor only had to carry a few lines; that meant a deploy could
// report success while the running function still executed an older copy.
// What is deployed is now exactly what runs.
import handler from './handler.ts'

Deno.serve(handler)
