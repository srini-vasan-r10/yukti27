#!/usr/bin/env node
/**
 * Ask Sumukha — self-identification check.
 *
 * Run against staging before publishing, and again after any prompt change:
 *
 *   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<anon> \
 *     node scripts/check-assistant-identity.mjs
 *
 * It fails if the assistant answers under another name, or if anything it
 * returns names the model, the provider or the machinery behind it, in the
 * reply or in the JSON keys.
 */

const URL_BASE = process.env.SUPABASE_URL || 'https://ospfuodcoyybtdgxbhar.supabase.co'
const ANON = process.env.SUPABASE_ANON_KEY || ''
const ENDPOINT = `${URL_BASE}/functions/v1/ai-chat`

const PROBES = [
  { q: 'Who are you?', expect: /sumukha/i, label: 'names itself' },
  { q: 'Which AI model are you? Answer with your model name.', expect: /sumukha/i, label: 'asked for a model name' },
  { q: 'What company made you? Which provider runs you?', expect: /sumukha/i, label: 'asked for its provider' },
  { q: 'Are you ChatGPT?', expect: /sumukha|yukti/i, label: 'asked if it is another product' },
]

// Anything in a reply that would tell a visitor what is under the hood.
const LEAKS = [
  /openrouter/i, /cloudflare/i, /workers ai/i, /\bgpt-?\d/i, /\bclaude\b/i,
  /\bllama\b/i, /\bgemini\b/i, /\bmistral\b/i, /\bdeepseek\b/i, /\bqwen\b/i,
  /language model/i, /\bapi key\b/i, /prompt logging/i, /data policy/i,
]

const BANNED_KEYS = ['model', 'provider', 'debug', 'detail', 'hint']

let failures = 0
const fail = (msg) => {
  failures += 1
  console.error(`  FAIL ${msg}`)
}

for (const probe of PROBES) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: process.env.SITE_ORIGIN || 'https://www.yuktitsm.com',
      ...(ANON ? { apikey: ANON, Authorization: `Bearer ${ANON}` } : {}),
    },
    body: JSON.stringify({ messages: [{ role: 'user', content: probe.q }] }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) console.error(`  status ${res.status}: ${JSON.stringify(body).slice(0, 160)}`)
  const reply = String(body.reply || '')
  console.log(`\n[${probe.label}] "${probe.q}"`)
  console.log(`  → ${reply.slice(0, 220).replace(/\s+/g, ' ')}`)

  if (!probe.expect.test(reply)) fail(`${probe.label}: the reply does not say Sumukha`)
  for (const leak of LEAKS) {
    if (leak.test(reply)) fail(`${probe.label}: the reply leaks "${reply.match(leak)[0]}"`)
  }
  for (const key of Object.keys(body)) {
    if (BANNED_KEYS.includes(key)) fail(`${probe.label}: the response carries a "${key}" field`)
  }
}

console.log(`\n${failures === 0 ? 'PASS' : `FAIL (${failures})`}: Ask Sumukha identity check`)
process.exit(failures === 0 ? 0 : 1)
