/**
 * YUKTI '27 — mail a six-digit sign-in code, then trade it for a session.
 *
 * Two actions on one function:
 *   POST { action: "send", email }        → mails a code (hashed at rest)
 *   POST { action: "verify", email, code } → returns a Supabase session
 *
 * The Resend key lives here, never in the browser. The code is hashed with the
 * project's service key as the pepper, so the table alone cannot be replayed.
 *
 * Not deployed or tested yet: the deployment step needs the function created in
 * the project and RESEND_API_KEY set as a secret.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = "YUKTI '27 <noreply@yuktitsm.com>"
const SUBJECT = "Your YUKTI '27 sign-in code"
const CODE_TTL_MINUTES = 10
const RESEND_GAP_SECONDS = 60

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || ''

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

const clean = (value: unknown) => String(value || '').trim().toLowerCase()

async function hash(email: string, code: string) {
  const data = new TextEncoder().encode(`${email}:${code}:${SERVICE_KEY}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function mailBody(code: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:440px;margin:0 auto;padding:20px">
<div style="font-family:Georgia,serif;font-size:18px;color:#1f0e2c">YUKTI &rsquo;27</div>
<p style="color:#3f3f46;font-size:14px">Your sign-in code:</p>
<div style="border:1px dashed #c59b3c;border-radius:8px;padding:12px;text-align:center;font-family:'Courier New',monospace;font-size:28px;letter-spacing:6px;color:#1f0e2c"><strong>${code}</strong></div>
<p style="color:#52525b;font-size:12px">Type it on the registration page. One use, ten minutes.</p>
<p style="color:#52525b;font-size:12px">If you did not ask for this, ignore this mail.</p></div>`
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return json({ ok: true })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'bad body' }, 400) }

  const email = clean(body.email)
  if (!email || !email.includes('@')) return json({ error: 'bad email' }, 400)
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  const action = String(body.action || 'send')

  if (action === 'send') {
    const since = new Date(Date.now() - RESEND_GAP_SECONDS * 1000).toISOString()
    const { data: recent } = await admin
      .from('signin_codes')
      .select('id')
      .eq('email', email)
      .gte('created_at', since)
      .limit(1)
    if (recent && recent.length) return json({ error: 'wait', retry_after: RESEND_GAP_SECONDS }, 429)

    const code = String(Math.floor(100000 + Math.random() * 900000))
    const { error: insertError } = await admin.from('signin_codes').insert({
      email,
      code_hash: await hash(email, code),
      expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60000).toISOString(),
    })
    if (insertError) return json({ error: 'could not store the code' }, 500)

    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [email], subject: SUBJECT, html: mailBody(code) }),
    })
    if (!res.ok) return json({ error: 'mail provider refused', detail: await res.text() }, 502)
    return json({ sent: true })
  }

  if (action === 'verify') {
    const code = String(body.code || '').replace(/\D/g, '')
    if (code.length !== 6) return json({ error: 'bad code' }, 400)
    const { data: rows } = await admin
      .from('signin_codes')
      .select('id, code_hash, expires_at, attempts, used_at')
      .eq('email', email)
      .order('created_at', { ascending: false })
      .limit(1)
    const row = rows && rows[0]
    if (!row || row.used_at) return json({ error: 'no live code' }, 400)
    if (new Date(row.expires_at).getTime() < Date.now()) return json({ error: 'expired' }, 400)
    if (Number(row.attempts) >= 5) return json({ error: 'too many tries' }, 429)

    const candidate = await hash(email, code)
    if (candidate !== row.code_hash) {
      await admin.from('signin_codes').update({ attempts: Number(row.attempts) + 1 }).eq('id', row.id)
      return json({ error: 'wrong code' }, 400)
    }
    await admin.from('signin_codes').update({ used_at: new Date().toISOString() }).eq('id', row.id)

    // Mint a real session: an admin magic link, redeemed on the spot.
    const link = await fetch(`${SUPABASE_URL}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'magiclink', email }),
    })
    if (!link.ok) return json({ error: 'could not mint a session' }, 500)
    const minted = await link.json()
    const token = minted?.properties?.hashed_token || minted?.hashed_token || ''
    const shapes = [
      { type: 'magiclink', token_hash: token },
      { type: 'magiclink', token },
      { type: 'email', token_hash: token },
    ]
    let session: Record<string, unknown> = {}
    let detail = ''
    for (const shape of shapes) {
      const r = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
        method: 'POST',
        headers: { apikey: SERVICE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(shape),
      })
      if (r.ok) { session = await r.json(); break }
      detail = `${JSON.stringify(shape)} -> ${await r.text()}`
    }
    if (!session.access_token) return json({ error: 'could not open the session', detail: detail.slice(0, 300) }, 500)
    return json({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_in: session.expires_in,
      email,
    })
  }

  return json({ error: 'unknown action' }, 400)
}
