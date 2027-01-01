# ai-chat

Two places hold this function's code, and they do not have the same shape.

- **This repo**: `index.ts` is a 410-byte stub that imports `./handler.ts` and calls
  `Deno.serve(handler)`. The logic lives in `handler.ts`. A CLI deploy
  (`supabase functions deploy ai-chat --project-ref ospfuodcoyybtdgxbhar`) bundles
  the whole folder and this is the correct source.
- **The Supabase dashboard editor**: it has `guard.ts`, `holiday.ts`, `site-context.ts`
  and `index.ts`, and **no `handler.ts`**. Its `index.ts` is the entire handler
  inline, ending with `Deno.serve(handler)`.

## The trap

On 1 Jan 2027 the dashboard's `index.ts` was overwritten with the handler body but
without the closing `Deno.serve(handler)`. The deploy reported success and the
function list showed a fresh "updated" time, but every request hung forever,
including a plain GET, because the worker booted and had nothing registered to
answer with. The site's chat widget and the Explore page's itinerary both went dead.

## Rules for the next deploy

1. If you deploy from the dashboard, check that `index.ts` still ends with
   `Deno.serve(handler)` before you press Deploy.
2. If you deploy from the CLI, keep this stub plus `handler.ts` as they are; the CLI
   bundles the folder and the dashboard copy is irrelevant.
3. After any deploy, prove it: a GET to the function URL must return
   `405 Method not allowed` immediately. If it hangs, the deploy took the
   `Deno.serve` line with it.
4. Every model fetch carries `signal: AbortSignal.timeout(12000)`, so a stalled
   provider returns an error instead of hanging the request.
