/**
 * YUKTI '27 — the "send your round 1 video" mail.
 *
 * POST { reg_id, subject, html, text, pdf_base64?, filename? }
 * → { sent, to, id }
 *
 * The words are written by the console page and arrive here as html/text, so
 * the mail keeps the designed letterhead without this function having to know
 * the event copy. It sends from noreply@yuktitsm.com over Resend, like every
 * other YUKTI mail.
 *
 * The recipient comes from the docket, never from the request: a committee
 * account may mail any docket, and a delegate may only mail their own.
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = "YUKTI '27 <noreply@yuktitsm.com>"
const MAX_PDF_CHARS = 9 * 1024 * 1024
// This function is deployed as one file, so the shared sender comes from the
// repo by URL (the same way the handlers are loaded).
import { sendMail as sendLoggedMail } from 'https://raw.githubusercontent.com/srini-vasan-r10/yukti27/main/supabase/functions/_shared/mail.ts?v=1'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || ''
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || ''

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

const clean = (value: unknown) => String(value || '').trim().toLowerCase()

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  /* ── who is asking ─────────────────────────────────────────────── */
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'signed_out' }, 401)
  const meRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY || SERVICE_KEY, Authorization: `Bearer ${token}` },
  })
  if (!meRes.ok) return json({ error: 'signed_out' }, 401)
  const me = await meRes.json().catch(() => null)
  const caller = clean(me && me.email)
  if (!caller) return json({ error: 'signed_out' }, 401)

  /* ── what to mail ──────────────────────────────────────────────── */
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'bad body' }, 400) }
  const regId = String(body.reg_id || '').trim()
  if (!regId) return json({ error: 'no docket' }, 400)
  const subject = String(body.subject || '').trim()
  if (!subject) return json({ error: 'no_subject' }, 400)
  const html = String(body.html || '')
  const text = String(body.text || '')
  if (!html && !text) return json({ error: 'no_body' }, 400)
  let pdf = String(body.pdf_base64 || '').trim()
  if (pdf.startsWith('data:')) pdf = pdf.slice(pdf.indexOf(',') + 1)
  if (pdf.length > MAX_PDF_CHARS) return json({ error: 'pdf_too_big' }, 413)
  const filename = String(body.filename || '').trim().replace(/[^\w.\-]+/g, '-') || 'yukti-video.pdf'

  /* ── the docket, and who may mail it ───────────────────────────── */
  const rowRes = await fetch(
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,email,status&reg_id=eq.${encodeURIComponent(regId)}&limit=1`,
    { headers: serviceHeaders },
  )
  const rows = await rowRes.json().catch(() => [])
  const row = Array.isArray(rows) && rows[0] ? rows[0] : null
  if (!row) return json({ error: 'no_such_docket' }, 404)

  const owner = clean(row.email)
  let to = owner !== '' && owner === caller ? owner : ''
  if (!to) {
    const roleRes = await fetch(
      `${SUPABASE_URL}/rest/v1/roles?select=role&is_active=eq.true&email=eq.${encodeURIComponent(caller)}&limit=1`,
      { headers: serviceHeaders },
    )
    const roleRows = await roleRes.json().catch(() => [])
    const committee = Array.isArray(roleRows) && roleRows.length > 0
    if (!committee) return json({ error: 'not_your_docket' }, 403)
    to = owner
  }
  if (!to) return json({ error: 'no_address' }, 409)

  /* ── send ──────────────────────────────────────────────────────── */
  if (!RESEND_API_KEY) return json({ error: 'no_mail_key' }, 500)
  const sent = await sendLoggedMail({
    to,
    subject,
    html,
    text,
    template: 'video',
    regId,
    attachments: pdf ? [{ filename, content: pdf }] : [],
    createdBy: caller,
  })
  if (!sent.ok) return json({ error: 'mail provider refused', detail: sent.error || 'provider refused' }, 502)
  return json({ sent: true, to, id: sent.id || '' })
}


Deno.serve(handler)
