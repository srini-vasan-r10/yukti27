/**
 * YUKTI '27 — mail a six-digit sign-in code, then trade it for a session.
 *
 * Two actions on one function:
 * POST { action: "send", email } → mails a code (hashed at rest)
 * POST { action: "verify", email, code } → returns a Supabase session
 *
 * Mail goes out through a sender chain: Brevo first (300/day), then the Google
 * Apps Script senders if their web app URLs are set (100/day each). One sender
 * is used per message, in order, and the function stops at the first that
 * accepts it, so nothing is ever sent twice. Every sender gets the same HTML
 * from mailBody(), the same subject and the same display name.
 *
 * Daily usage is counted per (day, sender) in public.mail_sender_usage so a
 * sender is skipped once its own allowance is spent.
 *
 * The keys live here, never in the browser. The code is hashed with the
 * project's service key as the pepper, so the table alone cannot be replayed.
 */

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email'
const SENDER_NAME = "YUKTI '27 - TSM Madurai"
const SENDER_EMAIL = 'noreply@yuktitsm.com'
const SUBJECT = "Your YUKTI '27 sign-in code"
const CODE_TTL_MINUTES = 10
const RESEND_GAP_SECONDS = 60

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const BREVO_API_KEY = Deno.env.get('BREVO_API_KEY') || ''
const GOOGLE_MAIL_URL_1 = Deno.env.get('GOOGLE_MAIL_URL_1') || ''
const GOOGLE_MAIL_URL_2 = Deno.env.get('GOOGLE_MAIL_URL_2') || ''

const DAILY_CAP: Record<string, number> = {
 brevo: 300,
 google1: 100,
 google2: 100,
}

const CORS = {
 'Access-Control-Allow-Origin': '*',
 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
 'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/* REST helpers: no SDK import, so a cold start never waits on a CDN. */
const REST_HEADERS = () => ({
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
})

async function restGet(path: string): Promise<any[]> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: REST_HEADERS(), signal: AbortSignal.timeout(8000) })
  if (!res.ok) return []
  const data = await res.json().catch(() => [])
  return Array.isArray(data) ? data : []
}

async function restWrite(path: string, method: string, body: unknown, prefer = 'return=minimal'): Promise<boolean> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { ...REST_HEADERS(), Prefer: prefer, signal: AbortSignal.timeout(8000) },
    body: JSON.stringify(body),
  })
  return res.ok
}

const json = (body: unknown, status = 200) =>
 new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

const clean = (value: unknown) => String(value || '').trim().toLowerCase()

async function hash(email: string, code: string) {
 const data = new TextEncoder().encode(`${email}:${code}:${SERVICE_KEY}`)
 const digest = await crypto.subtle.digest('SHA-256', data)
 return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/* ── one template, used by every sender ─────────────────────────── */
function mailBody(code: string) {
 return ` 
 
 
 YUKTI ’27 
 INTANGIBLES · TSM MADURAI 
 Your sign-in code: 
 ${code} 
 Type it on the registration page. One use, ten minutes. 
 If you did not ask for this, ignore this mail. 
 
 `
}

/* ── the shared secret the Apps Script checks (same one the pass mail uses) ── */
let cachedSecret = ''
async function configValue(_admin: unknown, key: string) {
  const rows = await restGet(`site_config?key=eq.${encodeURIComponent(key)}&select=value&limit=1`)
  return String((rows[0] as { value?: string } | undefined)?.value || '')
}

async function mailSecret(_admin: unknown) {
 if (cachedSecret) return cachedSecret
 const rows = await restGet('site_config?key=eq.pass_mail_key&select=value&limit=1')
 cachedSecret = String((rows[0] as { value?: string } | undefined)?.value || '')
 return cachedSecret
}

/* ── senders ────────────────────────────────────────────────────── */
type Sent = { ok: boolean; detail: string }

function mailText(code: string) {
 return `YUKTI ’27 — INTANGIBLES · TSM MADURAI\n\nYour sign-in code: ${code}\n\nType it on the registration page. One use, ten minutes.\n\nIf you did not ask for this, ignore this mail.`
}

async function sendBrevo(to: string, html: string, text: string): Promise {
 if (!BREVO_API_KEY) return { ok: false, detail: 'no brevo key' }
 try {
 const res = await fetch(BREVO_ENDPOINT, {
 method: 'POST',
 headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
 signal: AbortSignal.timeout(8000),
 body: JSON.stringify({
 sender: { name: SENDER_NAME, email: SENDER_EMAIL },
 to: [{ email: to }],
 subject: SUBJECT,
 htmlContent: html,
 textContent: text,
 }),
 })
 if (res.ok) return { ok: true, detail: '' }
 return { ok: false, detail: `brevo ${res.status} ${(await res.text()).slice(0, 160)}` }
 } catch (err) {
 return { ok: false, detail: `brevo threw ${String(err).slice(0, 160)}` }
 }
}

async function sendGoogle(url: string, to: string, html: string, text: string, secret: string): Promise {
 if (!secret) return { ok: false, detail: 'google secret missing' }
 try {
 const res = await fetch(url, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 signal: AbortSignal.timeout(8000),
 body: JSON.stringify({
 secret,
 kind: 'signin',
 to,
 subject: SUBJECT,
 html,
 text,
 name: SENDER_NAME,
 reply_to: SENDER_EMAIL,
 }),
 })
 const raw = (await res.text()).slice(0, 200)
 let ok = res.ok
 try {
 const parsed = JSON.parse(raw)
 if (parsed && (parsed.result === 'error' || parsed.ok === false)) ok = false
 } catch { /* non-JSON body: trust the status */ }
 return { ok, detail: `google ${res.status} ${raw}` }
 } catch (err) {
 return { ok: false, detail: `google threw ${String(err).slice(0, 160)}` }
 }
}

/* ── daily counters, one row per (day, sender) ──────────────────── */
function istDay() {
 const now = new Date(Date.now() + 5.5 * 3600 * 1000)
 return now.toISOString().slice(0, 10)
}

async function usedToday(_admin: unknown, sender: string) {
 const rows = await restGet(`mail_sender_usage?day=eq.${istDay()}&sender=eq.${sender}&select=sent&limit=1`)
 return Number((rows[0] as { sent?: number } | undefined)?.sent || 0)
}

async function recordSend(admin: unknown, sender: string) {
 const used = await usedToday(admin, sender)
 await restWrite('mail_sender_usage?on_conflict=day,sender', 'POST',
 { day: istDay(), sender, sent: used + 1, updated_at: new Date().toISOString() },
 'resolution=merge-duplicates,return=minimal')
}

/* ── the chain: first sender that accepts it wins, the rest are skipped ── */
async function deliver(admin: unknown, to: string, html: string, text: string) {
 // The endpoint lives in site_config so it can be corrected without a redeploy;
 // the env var stays as the fallback when no row is set.
 const url1 = (await configValue(admin, 'google_mail_url_1')) || GOOGLE_MAIL_URL_1
 const url2 = (await configValue(admin, 'google_mail_url_2')) || GOOGLE_MAIL_URL_2
 const secret = url1 || url2 ? await mailSecret(admin) : ''
 const steps: { sender: string; send: () => Promise }[] = []
 if (BREVO_API_KEY) steps.push({ sender: 'brevo', send: () => sendBrevo(to, html, text) })
 if (url1) steps.push({ sender: 'google1', send: () => sendGoogle(url1, to, html, text, secret) })
 if (url2) steps.push({ sender: 'google2', send: () => sendGoogle(url2, to, html, text, secret) })

 const skipped: string[] = []
 for (const step of steps) {
 const cap = DAILY_CAP[step.sender] || 0
 if (cap > 0 && (await usedToday(admin, step.sender)) >= cap) {
 skipped.push(`${step.sender}: daily allowance spent`)
 continue
 }
 const result = await step.send()
 if (result.ok) {
 await recordSend(admin, step.sender)
 return { ok: true, via: step.sender, detail: skipped.join(' | ') }
 }
 skipped.push(result.detail)
 }
 return { ok: false, via: '', detail: skipped.join(' | ') }
}

export default async function handler(req: Request) {
 if (req.method === 'OPTIONS') return json({ ok: true })
 if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
 let body: Record<string, unknown> = {}
 try { body = await req.json() } catch { return json({ error: 'bad body' }, 400) }

 const email = clean(body.email)
 if (!email || !email.includes('@')) return json({ error: 'bad email' }, 400)
 const admin = null
 const action = String(body.action || 'send')

 if (action === 'send') {
 const since = new Date(Date.now() - RESEND_GAP_SECONDS * 1000).toISOString()
 const recent = await restGet(`signin_codes?email=eq.${encodeURIComponent(email)}&created_at=gte.${encodeURIComponent(since)}&select=id&limit=1`)
 if (recent && recent.length) return json({ error: 'wait', retry_after: RESEND_GAP_SECONDS }, 429)

 const code = String(Math.floor(100000 + Math.random() * 900000))
 const inserted = await restWrite('signin_codes', 'POST', {
 email,
 code_hash: await hash(email, code),
 expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60000).toISOString(),
 })
 if (!inserted) return json({ error: 'could not store the code' }, 500)

 const sent = await deliver(admin, email, mailBody(code), mailText(code))
 if (!sent.ok) return json({ error: 'mail provider refused', detail: sent.detail.slice(0, 400) }, 502)
 return json({ sent: true, via: sent.via })
 }

 if (action === 'verify') {
 const code = String(body.code || '').replace(/\D/g, '')
 if (code.length !== 6) return json({ error: 'bad code' }, 400)
 const rows = await restGet(`signin_codes?email=eq.${encodeURIComponent(email)}&select=id,code_hash,expires_at,attempts,used_at&order=created_at.desc&limit=1`)
 const row = rows && rows[0]
 if (!row || row.used_at) return json({ error: 'no live code' }, 400)
 if (new Date(row.expires_at).getTime() < Date.now()) return json({ error: 'expired' }, 400)
 if (Number(row.attempts) >= 5) return json({ error: 'too many tries' }, 429)

 const candidate = await hash(email, code)
 if (candidate !== row.code_hash) {
 await restWrite(`signin_codes?id=eq.${row.id}`, 'PATCH', { attempts: Number(row.attempts) + 1 })
 return json({ error: 'wrong code' }, 400)
 }
 await restWrite(`signin_codes?id=eq.${row.id}`, 'PATCH', { used_at: new Date().toISOString() })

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
