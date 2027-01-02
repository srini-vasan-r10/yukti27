/**
 * YUKTI '27 — the pending-docket reminder.
 *
 * POST {}                       sends every docket that is due now   (cron key)
 * POST { dry_run: true }        returns who would be mailed, sends nothing (cron key)
 * POST { reg_id, kind, dry_run } mails one docket (used by the local harness) (cron key)
 * POST { reg_id }               mails one docket now, from the console  (committee session)
 *
 * Called by pg_cron once an hour with the service-role key. The committee path
 * is the console's own "Send email reminder" button: a signed-in committee
 * account, one docket that is still unpaid, the same mail and the same sender.
 * It is throttled in the database (public.claim_manual_reminder, ten minutes),
 * so a double press cannot mail a delegate twice, and it never touches the
 * automatic 24-hour claim.
 *
 * The automatic pass: ONE mail per docket, ever, at 24 hours. There is no
 * second reminder - the 48-hour mark belongs to the pending sweep, which closes
 * an unpaid docket (public.sweep_stale_pending_dockets()). public.claim_reminder()
 * wins the claim before the mail goes out and re-checks that the docket is still
 * unpaid, so a delegate who pays between two runs is never mailed; if Resend
 * refuses, public.release_reminder() hands the claim back and the next run
 * tries again.
 *
 * Wording rule (owner, 31 Dec 2026): the mail thanks them for registering,
 * says the docket is still pending and the pass is not confirmed, asks them
 * to complete the payment and pick their arenas, carries the team details for
 * a team entry, and names the prize pool. It never says a docket was voided or
 * cancelled - that mail is the sweep's, and it only goes to a docket the
 * sweep has actually closed.
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = "YUKTI '27 - TSM Madurai <noreply@yuktitsm.com>"
const SITE = 'https://www.yuktitsm.com'
const PORTAL = `${SITE}/register`
const PRIZE_POOL = "Rs 3,50,000"
import { sendMail as sendLoggedMail } from '../_shared/mail.ts'

// Deno in production, process.env when the local harness imports this file.
const env = (key: string) =>
  typeof Deno !== 'undefined' ? Deno.env.get(key) || '' : (globalThis as any).process?.env?.[key] || ''

const SUPABASE_URL = env('SUPABASE_URL')
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const ANON_KEY = env('SUPABASE_ANON_KEY')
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
  kind: '24h' | '48h' | 'manual'
  arenas: string
  team_name?: string
  participants?: string
  amount?: number
  college?: string
}

const rupees = (n: number) =>
  'Rs ' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

/** The mail. House letterhead: Georgia wordmark, gold kicker, one gold button. */
export function mailBody(d: Due) {
  const first = (d.lead_name || 'there').trim().split(/\s+/)[0]
  const code = (d.code || d.reg_id || '').trim()
  const events = (d.arenas || '').trim()
  const team = (d.team_name || '').trim()
  const people = (d.participants || '').trim()
  const payable = Number(d.amount || d.balance || 0)
  const isTeam = people.split(',').filter((part) => part.trim() !== '').length > 1

  const subject = `YUKTI '27 - your docket ${code} is still pending`

  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#71717a;font-size:12px;vertical-align:top;width:130px">${esc(label)}</td><td style="padding:6px 0;color:#1f0e2c;font-size:13px">${esc(value)}</td></tr>`

  const details = [
    isTeam && team ? row('Team', team) : '',
    row('Docket reference', code),
    people ? row('Participants', people) : '',
    events ? row('Events picked', events) : '',
    row('Amount payable', rupees(payable)),
  ].filter(Boolean).join('')

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:0;background:#ffffff">
<div style="background:#1f0e2c;padding:18px 22px">
<div style="font-family:Georgia,serif;font-size:20px;color:#f3e6c8">YUKTI &rsquo;27</div>
<div style="font-size:11px;letter-spacing:1.5px;color:#c59b3c;text-transform:uppercase;margin-top:3px">Thiagarajar School of Management, Madurai</div>
</div>
<div style="padding:22px">
<p style="color:#3f3f46;font-size:14px;margin:0 0 12px">Hello ${esc(first)},</p>
<p style="color:#3f3f46;font-size:14px;margin:0 0 12px">Thank you for registering for YUKTI &rsquo;27.</p>
<p style="color:#3f3f46;font-size:14px;margin:0 0 12px">Your docket is still pending, and your delegate pass is not confirmed yet. To take part, please complete the payment and keep the arenas you want on the docket.</p>
<table style="width:100%;border-collapse:collapse;margin:14px 0;border-top:1px solid #ece7dc;border-bottom:1px solid #ece7dc">
${details}
</table>
<p style="color:#3f3f46;font-size:14px;margin:0 0 6px">Complete the payment from your docket: the QR and the reference are on the payment step, and the pass comes up as soon as the desk verifies it.</p>
<p style="margin:18px 0 6px"><a href="${PORTAL}" style="background:#c59b3c;color:#1f0e2c;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:6px;display:inline-block">Complete the payment</a></p>
<p style="color:#52525b;font-size:13px;margin:14px 0 0">YUKTI &rsquo;27 carries a prize pool of up to ${PRIZE_POOL} across the events, so the arenas you pick are worth being in.</p>
<p style="color:#52525b;font-size:12px;margin:14px 0 0">If you have already paid, ignore this: the desk verifies the reference and the reminders stop on their own.</p>
<p style="color:#71717a;font-size:11px;border-top:1px solid #ece7dc;padding-top:12px;margin-top:18px">Docket ${esc(code)} &middot; YUKTI &rsquo;27, TSM Madurai, 28&ndash;30 January 2027. Questions: yukti@tsm.ac.in</p>
</div></div>`

  const text = [
    `Hello ${first},`,
    '',
    "Thank you for registering for YUKTI '27.",
    '',
    'Your docket is still pending, and your delegate pass is not confirmed yet. To take part, please complete the payment and keep the arenas you want on the docket.',
    '',
    isTeam && team ? `Team: ${team}` : '',
    `Docket reference: ${code}`,
    people ? `Participants: ${people}` : '',
    events ? `Events picked: ${events}` : '',
    `Amount payable: ${rupees(payable)}`,
    '',
    `Complete the payment: ${PORTAL}`,
    '',
    `YUKTI '27 carries a prize pool of up to ${PRIZE_POOL} across the events, so the arenas you pick are worth being in.`,
    '',
    'If you have already paid, ignore this: the desk verifies the reference and the reminders stop on their own.',
    '',
    "Docket " + code + " - YUKTI '27, TSM Madurai, 28-30 January 2027. Questions: yukti@tsm.ac.in",
  ].filter((line) => line !== '').join('\n')

  return { subject, html, text }
}

async function sendMail(d: Due, by?: string) {
  const { subject, html, text } = mailBody(d)
  // Every reminder lands in the console's sent box, with the exact words.
  const res = await sendLoggedMail({
    to: d.email,
    toName: d.lead_name,
    subject,
    html,
    text,
    template: 'reminder',
    regId: d.reg_id,
    createdBy: by || 'unpaid-reminders',
  })
  return { ok: res.ok, id: res.id || null, status: res.status }
}

/** The committee account behind a console session token, or null. */
async function committeeEmail(token: string) {
  if (!token) return null
  const meRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY || SERVICE_KEY, Authorization: `Bearer ${token}` },
  })
  if (!meRes.ok) return null
  const me = await meRes.json().catch(() => null)
  const email = String((me as Record<string, unknown> | null)?.email || '').trim().toLowerCase()
  if (!email) return null
  const roleRes = await fetch(
    `${SUPABASE_URL}/rest/v1/roles?select=role&is_active=eq.true&email=eq.${encodeURIComponent(email)}&limit=1`,
    { headers: serviceHeaders },
  )
  const roles = await roleRes.json().catch(() => [])
  return Array.isArray(roles) && roles.length > 0 ? email : null
}

/** One docket, mailed now, because a committee member pressed the button. */
async function sendOneManual(body: Record<string, unknown>, by: string) {
  const regId = String(body.reg_id || '').trim()
  if (!regId) return json({ error: 'no_docket' }, 400)

  const rowRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/reminder_mail_row`, {
    method: 'POST',
    headers: serviceHeaders,
    body: JSON.stringify({ p_reg_id: regId }),
  })
  const rows = (await rowRes.json().catch(() => [])) as Due[]
  const hit = Array.isArray(rows) ? rows[0] : null
  if (!hit || !hit.email) {
    return json({ error: 'not_pending', detail: 'this docket is paid, voided or has nothing left to pay' }, 409)
  }

  if (body.dry_run === true) return json({ ok: true, dry_run: true, mail: mailBody(hit) })

  const claimed = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_manual_reminder`, {
    method: 'POST',
    headers: serviceHeaders,
    body: JSON.stringify({ p_reg_id: regId }),
  })
  if (!(await claimed.json().catch(() => false))) {
    return json({ error: 'too_soon', detail: 'a reminder for this docket went out in the last ten minutes' }, 429)
  }

  const sent = await sendMail(hit, by)
  if (!sent.ok) {
    await fetch(`${SUPABASE_URL}/rest/v1/rpc/release_manual_reminder`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({ p_reg_id: regId }),
    })
    return json({ error: 'resend_failed', status: sent.status }, 502)
  }

  return json({ ok: true, sent: 1, reg_id: regId, to: hit.email, kind: 'manual', id: sent.id, by })
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return json({ ok: true })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'signed_out' }, 401)

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { body = {} }

  // Not the cron key: the console. One docket, the committee's own press.
  if (!SERVICE_KEY || token !== SERVICE_KEY) {
    const by = await committeeEmail(token)
    if (!by) return json({ error: 'committee_only' }, 403)
    return sendOneManual(body, by)
  }

  const dryRun = body.dry_run === true
  const limit = Math.min(Math.max(Number(body.limit) || 50, 1), 200)

  /* ── one docket, named: the local harness uses this ──────────────── */
  if (body.reg_id) {
    const kind = String(body.kind || '24h')
    if (kind !== '24h') return json({ error: 'bad_kind', detail: 'only the 24-hour reminder exists' }, 400)
    const one = await fetch(`${SUPABASE_URL}/rest/v1/rpc/unpaid_reminders_due`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({ p_limit: 200 }),
    })
    const rows = (await one.json().catch(() => [])) as Due[]
    const hit = Array.isArray(rows) ? rows.find((r) => r.reg_id === body.reg_id) : null
    if (!hit) return json({ error: 'not_due', reg_id: body.reg_id, kind }, 409)
    if (dryRun) return json({ ok: true, dry_run: true, mail: mailBody(hit) })
    const claimed = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_reminder`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({ p_reg_id: hit.reg_id, p_kind: '24h' }),
    })
    if (!(await claimed.json().catch(() => false))) return json({ error: 'claim_lost' }, 409)
    const sent = await sendMail(hit)
    if (!sent.ok) {
      await fetch(`${SUPABASE_URL}/rest/v1/rpc/release_reminder`, {
        method: 'POST',
        headers: serviceHeaders,
        body: JSON.stringify({ p_reg_id: hit.reg_id, p_kind: '24h' }),
      })
      return json({ error: 'resend_failed', status: sent.status }, 502)
    }
    return json({ ok: true, sent: 1, reg_id: hit.reg_id, kind: '24h', id: sent.id })
  }

  /* ── the hourly pass ─────────────────────────────────────────────── */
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
      would_mail: due.map((d) => ({ reg_id: d.reg_id, to: d.email, balance: d.balance })),
    })
  }

  const results: Record<string, unknown>[] = []
  for (const d of due) {
    const claimed = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_reminder`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({ p_reg_id: d.reg_id, p_kind: '24h' }),
    })
    const won = await claimed.json().catch(() => false)
    if (!won) {
      results.push({ reg_id: d.reg_id, skipped: 'paid_or_already_sent' })
      continue
    }
    const sent = await sendMail(d)
    if (!sent.ok) {
      await fetch(`${SUPABASE_URL}/rest/v1/rpc/release_reminder`, {
        method: 'POST',
        headers: serviceHeaders,
        body: JSON.stringify({ p_reg_id: d.reg_id, p_kind: '24h' }),
      })
      results.push({ reg_id: d.reg_id, error: 'resend_failed', status: sent.status })
      continue
    }
    results.push({ reg_id: d.reg_id, sent: sent.id })
  }

  const sentCount = results.filter((r) => r.sent).length
  return json({ ok: true, due: due.length, sent: sentCount, results })
}
