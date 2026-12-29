/**
 * YUKTI '27 — mail a delegate their own pass.
 *
 * POST { reg_id, pdf_base64, filename }
 *
 * The caller must be signed in. The mail always goes to the address on the
 * session, never to an address in the request, so this cannot be used to post
 * anything to a stranger. Committee accounts may mail any verified pass; a
 * delegate may mail only the pass on their own docket.
 *
 * The PDF is drawn in the browser from the same card the page shows, so this
 * function never renders a pass and the mailed copy cannot drift from it.
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = "YUKTI '27 <noreply@yuktitsm.com>"
const GAP_SECONDS = 60
const MAX_PDF_CHARS = 9 * 1024 * 1024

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

function mailBody(pass: Record<string, unknown>) {
  const name = String(pass.name || 'delegate')
  const code = String(pass.code || pass.reg_id || '')
  const team = String(pass.team_name || '')
  return `<div style="font-family:Arial,sans-serif;max-width:460px;margin:0 auto;padding:20px">
<div style="font-family:Georgia,serif;font-size:18px;color:#1f0e2c">YUKTI &rsquo;27</div>
<p style="color:#3f3f46;font-size:14px">Hello ${name},</p>
<p style="color:#3f3f46;font-size:14px">Your delegate pass is attached as a PDF. Show it at the desk: they check the code and the name on it.</p>
<div style="border:1px dashed #c59b3c;border-radius:8px;padding:12px;text-align:center;font-family:'Courier New',monospace;font-size:20px;letter-spacing:3px;color:#1f0e2c"><strong>${code}</strong></div>
${team ? `<p style="color:#52525b;font-size:12px">Team: ${team}</p>` : ''}
<p style="color:#52525b;font-size:12px">YUKTI &rsquo;27, TSM Madurai. 28&ndash;30 January 2027, all three days.</p></div>`
}

function receiptBody(pass: Record<string, unknown>, regId: string) {
  const name = String(pass.name || 'delegate')
  return `<div style="font-family:Arial,sans-serif;max-width:460px;margin:0 auto;padding:20px">
<div style="font-family:Georgia,serif;font-size:18px;color:#1f0e2c">YUKTI &rsquo;27</div>
<p style="color:#3f3f46;font-size:14px">Hello ${name},</p>
<p style="color:#3f3f46;font-size:14px">Your payment receipt is attached as a PDF. It shows the amount received and the docket it was paid against.</p>
<p style="color:#52525b;font-size:12px">Docket ${regId}. YUKTI &rsquo;27, TSM Madurai, 28&ndash;30 January 2027.</p></div>`
}

function bothBody(pass: Record<string, unknown>, regId: string) {
  const name = String(pass.name || 'delegate')
  const code = String(pass.code || '')
  return `<div style="font-family:Arial,sans-serif;max-width:460px;margin:0 auto;padding:20px">
<div style="font-family:Georgia,serif;font-size:18px;color:#1f0e2c">YUKTI &rsquo;27</div>
<p style="color:#3f3f46;font-size:14px">Hello ${name},</p>
<p style="color:#3f3f46;font-size:14px">Your payment receipt and your delegate pass are attached as PDFs. Show the pass at the desk: they check the code and the name on it.</p>
${code ? `<div style="border:1px dashed #c59b3c;border-radius:8px;padding:12px;text-align:center;font-family:'Courier New',monospace;font-size:20px;letter-spacing:3px;color:#1f0e2c"><strong>${code}</strong></div>` : ''}
<p style="color:#52525b;font-size:12px">Docket ${regId}. YUKTI &rsquo;27, TSM Madurai, 28&ndash;30 January 2027.</p></div>`
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return json({ ok: true })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  /* ── who is asking ─────────────────────────────────────────────── */
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'signed_out' }, 401)
  const meRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY || SERVICE_KEY, Authorization: `Bearer ${token}` },
  })
  if (!meRes.ok) return json({ error: 'signed_out' }, 401)
  const me = await meRes.json().catch(() => null)
  const email = clean(me && me.email)
  if (!email) return json({ error: 'signed_out' }, 401)

  /* ── what they want mailed ─────────────────────────────────────── */
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'bad body' }, 400) }
  const regId = String(body.reg_id || '').trim()
  if (!regId) return json({ error: 'no docket' }, 400)

  // One mail can carry both documents: the console ticks what it wants to send
  // (the pass, the receipt, or both) and this posts them together.
  const incoming = Array.isArray(body.files) ? body.files : []
  const files: { filename: string; base64: string }[] = []
  for (const raw of incoming) {
    const item = (raw || {}) as Record<string, unknown>
    let data = String(item.base64 || '').trim()
    if (data.startsWith('data:')) data = data.slice(data.indexOf(',') + 1)
    if (!data) continue
    const name = String(item.filename || '').trim().replace(/[^\w.\-]+/g, '-') || 'yukti-document.pdf'
    files.push({ filename: name, base64: data })
  }
  if (files.length === 0) {
    let pdf = String(body.pdf_base64 || '').trim()
    if (pdf.startsWith('data:')) pdf = pdf.slice(pdf.indexOf(',') + 1)
    if (!pdf) return json({ error: 'no_pdf' }, 400)
    const filename = String(body.filename || '').trim().replace(/[^\w.\-]+/g, '-') || 'yukti-pass.pdf'
    files.push({ filename, base64: pdf })
  }
  const total = files.reduce((sum, f) => sum + f.base64.length, 0)
  if (total > MAX_PDF_CHARS) return json({ error: 'pdf_too_big' }, 413)
  const wantsReceipt = files.some((f) => /receipt|acknowledgement/i.test(f.filename)) || String(body.kind || '') === 'receipt'
  const wantsPass = files.some((f) => !/receipt|acknowledgement/i.test(f.filename))

  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/pass_payload`, {
    method: 'POST',
    headers: serviceHeaders,
    body: JSON.stringify({ p_reg_id: regId }),
  })
  if (!rpc.ok) return json({ error: 'no_such_docket' }, 404)
  const pass = await rpc.json().catch(() => null)
  if (!pass || !pass.reg_id) return json({ error: 'no_such_docket' }, 404)

  /* ── may this caller have it, and who gets the mail ─────────────── */
  // A delegate mails only their own pass, to the address on the docket. A
  // committee account may mail any docket, and the mail goes to the delegate
  // on it - never to the committee member who pressed the button.
  const owner = clean(pass.email)
  let to = owner !== '' && owner === email ? owner : ''
  if (!to) {
    const roles = await fetch(
      `${SUPABASE_URL}/rest/v1/roles?select=role&is_active=eq.true&email=eq.${encodeURIComponent(email)}&limit=1`,
      { headers: serviceHeaders },
    )
    const rows = await roles.json().catch(() => [])
    const committee = Array.isArray(rows) && rows.length > 0
    if (!committee) {
      // The spot counter mails a walk-in their pass and receipt the moment it
      // takes the money, so a login with the spot role may mail that docket.
      const vol = await fetch(
        `${SUPABASE_URL}/rest/v1/volunteer_logins?select=role&active=eq.true&role=eq.spot&email=eq.${encodeURIComponent(email)}&limit=1`,
        { headers: serviceHeaders },
      )
      const vrows = await vol.json().catch(() => [])
      if (!(Array.isArray(vrows) && vrows.length)) return json({ error: 'not_your_pass' }, 403)
    }
    to = owner
  }
  if (!to) return json({ error: 'no_address' }, 409)
  if (pass.verified !== true) return json({ error: 'not_verified' }, 409)

  /* ── one mail a minute, per address ────────────────────────────── */
  const since = new Date(Date.now() - GAP_SECONDS * 1000).toISOString()
  const recent = await fetch(
    `${SUPABASE_URL}/rest/v1/pass_mail_sends?select=id&email=eq.${encodeURIComponent(to)}&created_at=gte.${encodeURIComponent(since)}&limit=1`,
    { headers: serviceHeaders },
  )
  const recentRows = await recent.json().catch(() => [])
  if (Array.isArray(recentRows) && recentRows.length) {
    return json({ error: 'wait', retry_after: GAP_SECONDS }, 429)
  }

  const sent = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      subject: wantsReceipt && !wantsPass
        ? `YUKTI '27 - your payment receipt (${regId})`
        : wantsReceipt && wantsPass
          ? `YUKTI '27 - your pass and receipt (${regId})`
          : `YUKTI '27 - your delegate pass (${pass.code || regId})`,
      html: wantsReceipt && !wantsPass ? receiptBody(pass, regId) : wantsReceipt ? bothBody(pass, regId) : mailBody(pass),
      attachments: files.map((f) => ({ filename: f.filename, content: f.base64 })),
    }),
  })
  if (!sent.ok) return json({ error: 'mail provider refused', detail: await sent.text() }, 502)
  const answer = await sent.json().catch(() => null)

  await fetch(`${SUPABASE_URL}/rest/v1/pass_mail_sends`, {
    method: 'POST',
    headers: { ...serviceHeaders, Prefer: 'return=minimal' },
    body: JSON.stringify([{ email: to, reg_id: regId }]),
  }).catch(() => null)

  return json({ sent: true, to, id: (answer && answer.id) || '' })
}
