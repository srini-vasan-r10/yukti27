/**
 * YUKTI '27 — private AI chat relay.
 *
 * The hidden page talks to this function; this function talks to OpenRouter.
 * OPENROUTER_API_KEY lives here as an edge function secret and never reaches a
 * browser: the page holds no key at all, only this function's URL.
 *
 * Free OpenRouter models are fussy in three ways, all handled below:
 *  - a free endpoint answers only when the request names the calling site
 *    (HTTP-Referer) and a title (X-Title);
 *  - a free model that has been delisted answers 404 "No endpoints found", so a
 *    short ordered fallback list rides along in `models` and OpenRouter routes
 *    to the first one that is actually serving;
 *  - an account with prompt logging switched off gets 404 with the data-policy
 *    message. That is a dashboard setting on the account, not something this
 *    function can change, so the error is passed through with that hint.
 */

const FREE_MODELS = [
  'z-ai/glm-5.3:free',
  'nvidia/nemotron-3.5-lightning:free',
  'google/gemma-4-31b-it:free',
]

const SITE = 'https://www.yuktitsm.com'
const TITLE = "YUKTI '27 AI"

// Only the site itself (and a local dev server) may call this. The browser sends
// Origin on a cross-origin POST, so a stray caller is refused before any model
// is spent.
const ALLOWED_ORIGINS = new Set([
  'https://www.yuktitsm.com',
  'https://yuktitsm.com',
  'http://localhost:5173',
  'http://localhost:4173',
])

const SYSTEM_PROMPT =
  "You are the private AI assistant for YUKTI '27, the management and cultural " +
  "confluence of Thiagarajar School of Management (TSM), Madurai. Answer briefly " +
  "and plainly. If you are not sure of a fact about the event, say so instead of " +
  'inventing it.'

const MAX_MESSAGES = 40
const MAX_CHARS = 8000

type Msg = { role: 'user' | 'assistant' | 'system'; content: string }

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(origin && ALLOWED_ORIGINS.has(origin)
        ? {
            'access-control-allow-origin': origin,
            'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
            'access-control-allow-methods': 'POST, OPTIONS',
            vary: 'origin',
          }
        : {}),
    },
  })
}

/** Keep only well-formed turns, in order, inside the size the model can take. */
function cleanMessages(input: unknown): Msg[] {
  if (!Array.isArray(input)) return []
  const out: Msg[] = []
  for (const raw of input.slice(-MAX_MESSAGES)) {
    if (!raw || typeof raw !== 'object') continue
    const role = (raw as Msg).role
    const content = (raw as Msg).content
    if (role !== 'user' && role !== 'assistant') continue
    if (typeof content !== 'string') continue
    const text = content.trim().slice(0, MAX_CHARS)
    if (!text) continue
    out.push({ role, content: text })
  }
  // The conversation has to end on a question.
  while (out.length && out[out.length - 1].role !== 'user') out.pop()
  return out
}

export default async function handler(req: Request) {
  const origin = req.headers.get('origin')

  if (req.method === 'OPTIONS') {
    return json({ ok: true }, 200, origin)
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405, origin)
  }
  if (!origin || !ALLOWED_ORIGINS.has(origin)) {
    return json({ error: 'This function answers only the YUKTI site.' }, 403, origin)
  }

  let payload: { messages?: unknown }
  try {
    payload = await req.json()
  } catch {
    return json({ error: 'Send JSON: { "messages": [ ... ] }.' }, 400, origin)
  }

  const messages = cleanMessages(payload?.messages)
  if (!messages.length) {
    return json({ error: 'There is no question in that request.' }, 400, origin)
  }

  const key = Deno.env.get('OPENROUTER_API_KEY')
  if (!key) {
    return json({ error: 'The AI key is not set on the server yet.' }, 500, origin)
  }

  let upstream: Response
  try {
    upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': SITE,
        'X-Title': TITLE,
      },
      body: JSON.stringify({
        model: FREE_MODELS[0],
        models: FREE_MODELS,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
        max_tokens: 1024,
        temperature: 0.6,
      }),
    })
  } catch (err) {
    return json({ error: 'Could not reach the model.', detail: String(err) }, 502, origin)
  }

  const text = await upstream.text()
  if (!upstream.ok) {
    // OpenRouter explains itself in the body; keep it short but real so the page
    // can show what actually went wrong instead of "something failed".
    let detail = text.slice(0, 600)
    let hint: string | undefined
    if (upstream.status === 404 && /data policy|prompt logging|privacy/i.test(text)) {
      hint =
        'The OpenRouter account has prompt logging off, and free models need it on. ' +
        'Turn it on at openrouter.ai/settings/privacy.'
    } else if (upstream.status === 401) {
      hint = 'The OpenRouter key was refused. Check the OPENROUTER_API_KEY secret.'
    } else if (upstream.status === 402) {
      hint = 'This model wants credits the account does not have. A free model should not.'
    } else if (upstream.status === 429) {
      hint = 'Free models are rate limited (about 20 a minute). Wait a moment and send again.'
    } else if (upstream.status === 406 || upstream.status === 407) {
      hint = 'OpenRouter refused this request. Check the key and the privacy setting.'
    }
    return json(
      { error: `OpenRouter answered ${upstream.status}.`, detail, hint },
      502,
      origin,
    )
  }

  let data: {
    model?: string
    choices?: { message?: { content?: string } }[]
  }
  try {
    data = JSON.parse(text)
  } catch {
    return json({ error: 'OpenRouter sent something that is not JSON.' }, 502, origin)
  }

  const reply = data?.choices?.[0]?.message?.content?.trim()
  if (!reply) {
    return json({ error: 'The model returned an empty answer.' }, 502, origin)
  }

  return json({ reply, model: data.model || FREE_MODELS[0] }, 200, origin)
}
