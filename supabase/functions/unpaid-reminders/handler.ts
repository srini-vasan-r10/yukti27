/**
 * YUKTI '27 — the two unpaid-docket reminders.
 *
 * POST {}                       sends every docket that is due now
 * POST { dry_run: true }        returns who would be mailed, sends nothing
 * POST { reg_id, kind, dry_run } mails one docket (used by the local harness)
 *
 * Called by pg_cron once an hour with the service-role key. It is not a
 * delegate-facing endpoint: without that key it answers 401 and does
 * nothing, so it cannot be used to spray mail.
 *
 * Two mails per docket, ever: 24h and 48h. public.claim_reminder() wins
 * the claim before the mail goes out and re-checks that the docket is
 * still unpaid, so a delegate who pays between two runs is never mailed;
 * if Resend refuses, public.release_reminder() hands the claim back and
 * the next run tries again.
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = "YUKTI '27 <noreply@yuktitsm.com>"
const SITE = 'https://www.yuktitsm.com'
const PORTAL = `${SITE}/register`

// Deno in production, process.env when the local harness imports this file.
const env = (key: string) =>
  typeof Deno !== 'undefined' ? Deno.env.get(key) || '' : (globalThis as any).process?.env?.[key] || ''

const SUPABASE_URL = env('SUPABASE_URL')
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const RESEND_API_KEY = env('RESEND_API_KEY')

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

type Due = {
  reg_id: string
  email: string
  lead_name: string
  code: string
  balance: number
  kind: '24h' | '48h'
  arenas: string
}

const rupees = (n: number) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })

/** The mail. Same voice as the pass mail: plain, no hype, no emoji. */
export function mailBody(d: Due) {
  const name = (d.lead_name || 'there').split(' ')[0]
  const arenas = (d.arenas || '').trim()
  const first = d.kind === '24h'
  const subject = first
    ? `YUKTI '27 - your docket is still open (${d.code})`
    : `YUKTI '27 - last reminder about your docket (${d.code})`

  const head = first
    ? 'You picked your arenas a day ago and the docket is still unpaid, so the seats are not held yet.'
    : 'This is the second and last reminder about your docket. We will not mail you about it again.'

  const html = `<div style="font-family:Arial,sans-serif;max-width:460px;margin:0 auto;padding:20px">
<div style="font-family:Georgia,serif;font-size:18px;color:#1f0e2c">YUKTI &rsquo;27</div>
<p style="color:#3f3f46;font-size:14px">Hello ${name},</p>
<p style="color:#3f3f46;font-size:14px">${head}</p>
<table style="width:100%;border-collapse:collapse;margin:14px 0">
<tr><td style="padding:6px 0;color:#71717a;font-size:12px">Docket</td><td style="padding:6px 0;color:#1f0e2c;font-size:13px;text-align:right;font-family:'Courier New',monospace"><strong>${d.code}</strong></td></tr>
${arenas ? `<tr><td style="padding:6px 0;color:#71717a;font-size:12px;vertical-align:top">Arenas</td><td style="padding:6px 0;color:#1f0e2c;font-size:13px;text-align:right">${arenas}</td></tr>` : ''}
<tr><td style="padding:6px 0;color:#71717a;font-size:12px">Balance</td><td style="padding:6px 0;color:#1f0e2c;font-size:13px;text-align:right"><strong>${rupees(d.balance)}</strong></td></tr>
</table>
<p style="color:#3f3f46;font-size:14px">Open your docket, pay the balance and upload the reference. Everything you picked is still there.</p>
<p style="margin:18px 0"><a href="${PORTAL}" style="background:#c59b3c;color:#1f0e2c;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:6px;display:inline-block">Open my docket</a></p>
<p style="color:#52525b;font-size:12px">If you have already paid, ignore this: the desk verifies the reference and the mails stop on their own.</p>
<p style="color:#52525b;font-size:12px">YUKTI &rsquo;27, TSM Madurai. 28&ndash;30 January 2027, all three days.</p></div>`

  const text = [
    `Hello ${name},`,
    '',
    head,
    '',
    `Docket: ${d.code}`,
    arenas ? `Arenas: ${arenas}` : '',
    `Balance: ${rupees(d.balance)}`,
    '',
    `Open your docket: ${PORTAL}`,
    '',
    "If you have already paid, ignore this: the desk verifies the reference and the mails stop on their own.",
    "YUKTI '27, TSM Madurai. 28-30 January 2027, all three days.",
  ].filter((line) => line !== '').join('\n')

  return { subject, html, text }
}

async function sendMail(d: Due) {
  const { subject, html, text } = mailBody(d)
  const res = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [d.email], subject, html, text }),
  })
  const body = await res.json().catch(() => ({}))
  return { ok: res.ok, id: (body as Record<string, unknown>).id || null, status: res.status }
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return json({ ok: true })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!SERVICE_KEY || token !== SERVICE_KEY) return json({ error: 'cron_only' }, 401)

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { body = {} }
  const dryRun = body.dry_run === true
  const limit = Math.min(Math.max(Number(body.limit) || 50, 1), 200)

  /* ── one docket, named: the local harness uses this ──────────────── */
  if (body.reg_id) {
    const kind = String(body.kind || '24h')
    if (kind !== '24h' && kind !== '48h') return json({ error: 'bad_kind' }, 400)
    const one = await fetch(`${SUPABASE_URL}/rest/v1/rpc/unpaid_reminders_due`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({ p_limit: 200 }),
    })
    const rows = (await one.json().catch(() => [])) as Due[]
    const hit = Array.isArray(rows)
      ? rows.find((r) => r.reg_id === body.reg_id && r.kind === kind)
      : null
    if (!hit) return json({ error: 'not_due', reg_id: body.reg_id, kind }, 409)
    if (dryRun) return json({ ok: true, dry_run: true, mail: mailBody(hit) })
    const claimed = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_reminder`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({ p_reg_id: hit.reg_id, p_kind: hit.kind }),
    })
    if (!(await claimed.json().catch(() => false))) return json({ error: 'claim_lost' }, 409)
    const sent = await sendMail(hit)
    if (!sent.ok) {
      await fetch(`${SUPABASE_URL}/rest/v1/rpc/release_reminder`, {
        method: 'POST',
        headers: serviceHeaders,
        body: JSON.stringify({ p_reg_id: hit.reg_id, p_kind: hit.kind }),
      })
      return json({ error: 'resend_failed', status: sent.status }, 502)
    }
    return json({ ok: true, sent: 1, reg_id: hit.reg_id, kind: hit.kind, id: sent.id })
  }

  /* ── the hourly sweep ────────────────────────────────────────────── */
  const dueRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/unpaid_reminders_due`, {
    method: 'POST',
    headers: serviceHeaders,
    body: JSON.stringify({ p_limit: limit }),
  })
  if (!dueRes.ok) return json({ error: 'due_failed', status: dueRes.status }, 502)
  const due = (await dueRes.json().catch(() => [])) as Due[]
  if (!Array.isArray(due) || due.length === 0) return json({ ok: true, due: 0, sent: 0 })

  if (dryRun) {
    return json({
      ok: true,
      dry_run: true,
      due: due.length,
      would_mail: due.map((d) => ({ reg_id: d.reg_id, kind: d.kind, to: d.email, balance: d.balance })),
    })
  }

  const results: Record<string, unknown>[] = []
  for (const d of due) {
    const claimed = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_reminder`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({ p_reg_id: d.reg_id, p_kind: d.kind }),
    })
    const won = await claimed.json().catch(() => false)
    if (!won) {
      results.push({ reg_id: d.reg_id, kind: d.kind, skipped: 'paid_or_already_sent' })
      continue
    }
    const sent = await sendMail(d)
    if (!sent.ok) {
      await fetch(`${SUPABASE_URL}/rest/v1/rpc/release_reminder`, {
        method: 'POST',
        headers: serviceHeaders,
        body: JSON.stringify({ p_reg_id: d.reg_id, p_kind: d.kind }),
      })
      results.push({ reg_id: d.reg_id, kind: d.kind, error: 'resend_failed', status: sent.status })
      continue
    }
    results.push({ reg_id: d.reg_id, kind: d.kind, sent: sent.id })
  }

  const sentCount = results.filter((r) => r.sent).length
  return json({ ok: true, due: due.length, sent: sentCount, results })
}
