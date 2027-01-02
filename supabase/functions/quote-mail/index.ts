/**
 * YUKTI '27 — mail the committee a delegate's quotation request.
 *
 * POST { reg_id }   (signed in as the delegate whose address is on the docket)
 *
 * A registration above ₹2,000 is never paid on the site: the payment step swaps
 * its pay button for a mail button and calls this. The quotation is composed
 * from the docket in the database, not from the request, so what the committee
 * reads cannot drift from what the delegate picked, and the mail always goes to
 * the committee's own inbox - never to an address the caller supplies.
 *
 * One mail per docket per ten minutes: the committee gets a second copy when the
 * delegate presses again after that, and no flood before it.
 *
 * Deployed as this one file (the management API takes one body). The function
 * uses the RESEND_API_KEY secret already set for pass-mail.
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = "YUKTI '27 <noreply@yuktitsm.com>"
const COMMITTEE_INBOX = 'yukti@tsm.ac.in'
const QUOTATION_LIMIT = 2000
const GAP_SECONDS = 600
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
const text = (value: unknown) => String(value ?? '').trim()

const rupees = (value: number) => `Rs ${Number(value || 0).toLocaleString('en-IN')}`

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

type Line = { title: string; fee: number; qty: number; amount: number; members: string }

function quotationHtml(docket: Record<string, unknown>, lines: Line[], total: number, regId: string) {
  const rows = lines
    .map(
      (line) => `<tr>
<td style="padding:7px 8px;border-bottom:1px solid #ece7dc;font-size:13px;color:#1f0e2c">${esc(line.title)}${
        line.members ? `<div style="color:#71717a;font-size:11px">${esc(line.members)}</div>` : ''
      }</td>
<td style="padding:7px 8px;border-bottom:1px solid #ece7dc;font-size:13px;color:#3f3f46;text-align:right;white-space:nowrap">${esc(rupees(line.fee))}</td>
<td style="padding:7px 8px;border-bottom:1px solid #ece7dc;font-size:13px;color:#3f3f46;text-align:center">${line.qty}</td>
<td style="padding:7px 8px;border-bottom:1px solid #ece7dc;font-size:13px;color:#1f0e2c;text-align:right;white-space:nowrap"><strong>${esc(rupees(line.amount))}</strong></td>
</tr>`,
    )
    .join('')

  const detail = (label: string, value: unknown) =>
    value
      ? `<tr><td style="padding:3px 0;font-size:12px;color:#71717a;width:110px">${esc(label)}</td><td style="padding:3px 0;font-size:13px;color:#1f0e2c">${esc(value)}</td></tr>`
      : ''

  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:22px;background:#ffffff">
<div style="font-family:Georgia,serif;font-size:19px;color:#1f0e2c">YUKTI &rsquo;27</div>
<div style="font-size:12px;letter-spacing:1px;color:#8a6d2f;text-transform:uppercase;margin-top:2px">Quotation request</div>
<p style="font-size:14px;color:#3f3f46;margin:16px 0 6px">A delegate has picked arenas that come to more than ${esc(rupees(QUOTATION_LIMIT))}, so the site has not taken the payment. They are asking the committee for a quotation.</p>
<table style="border-collapse:collapse;margin:10px 0 14px">
${detail('Reference', regId)}
${detail('Name', docket.lead_name)}
${detail('Email', docket.email)}
${detail('Phone', docket.phone)}
${detail('College', docket.college)}
${detail('Team', docket.team_name)}
</table>
<table style="width:100%;border-collapse:collapse;margin:6px 0 0">
<thead><tr>
<th style="padding:6px 8px;text-align:left;font-size:11px;letter-spacing:1px;color:#71717a;text-transform:uppercase;border-bottom:2px solid #c59b3c">Arena</th>
<th style="padding:6px 8px;text-align:right;font-size:11px;letter-spacing:1px;color:#71717a;text-transform:uppercase;border-bottom:2px solid #c59b3c">Fee</th>
<th style="padding:6px 8px;text-align:center;font-size:11px;letter-spacing:1px;color:#71717a;text-transform:uppercase;border-bottom:2px solid #c59b3c">Qty</th>
<th style="padding:6px 8px;text-align:right;font-size:11px;letter-spacing:1px;color:#71717a;text-transform:uppercase;border-bottom:2px solid #c59b3c">Amount</th>
</tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr>
<td colspan="3" style="padding:10px 8px;font-size:13px;color:#1f0e2c;text-align:right"><strong>Total</strong></td>
<td style="padding:10px 8px;font-size:15px;color:#1f0e2c;text-align:right;white-space:nowrap"><strong>${esc(rupees(total))}</strong></td>
</tr></tfoot>
</table>
<p style="font-size:13px;color:#3f3f46;margin:16px 0 0">The docket stays open as Pending Payment until the committee answers. Reply to this mail and it reaches the delegate directly.</p>
<p style="font-size:11px;color:#71717a;margin-top:14px">Sent by the YUKTI &rsquo;27 site at the delegate&rsquo;s request. YUKTI &rsquo;27, TSM Madurai, 28&ndash;30 January 2027.</p>
</div>`
}

function quotationText(docket: Record<string, unknown>, lines: Line[], total: number, regId: string) {
  const details = [
    `Reference: ${regId}`,
    `Name: ${text(docket.lead_name)}`,
    `Email: ${text(docket.email)}`,
    `Phone: ${text(docket.phone)}`,
    `College: ${text(docket.college)}`,
    `Team: ${text(docket.team_name)}`,
  ].filter((line) => !line.endsWith(': '))

  const rows = lines.map((line) => {
    const members = line.members ? ` (${line.members})` : ''
    return `  ${line.title}${members} - ${rupees(line.fee)} x ${line.qty} = ${rupees(line.amount)}`
  })

  return [
    "YUKTI '27 - quotation request",
    '',
    `A delegate has picked arenas that come to more than ${rupees(QUOTATION_LIMIT)}, so the site has not taken the payment. They are asking the committee for a quotation.`,
    '',
    ...details,
    '',
    'Selected arenas',
    ...rows,
    '',
    `Total: ${rupees(total)}`,
    '',
    'The docket stays open as Pending Payment until the committee answers. Reply to this mail and it reaches the delegate directly.',
  ].join('\n')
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

  /* ── which docket ──────────────────────────────────────────────── */
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'bad body' }, 400) }
  const regId = text(body.reg_id)
  if (!regId) return json({ error: 'no_docket' }, 400)

  const docketRes = await fetch(
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,lead_name,email,phone,college,team_name,status,payable_amount,total_amount&reg_id=eq.${encodeURIComponent(regId)}&limit=1`,
    { headers: serviceHeaders },
  )
  const docketRows = await docketRes.json().catch(() => [])
  const docket = Array.isArray(docketRows) ? docketRows[0] : null
  if (!docket) return json({ error: 'no_docket' }, 404)

  // Only the delegate whose address is on the docket may ask: the same rule the
  // site already uses to accept a payment proof.
  if (clean(docket.email) !== email) return json({ error: 'not_your_docket' }, 403)

  const status = text(docket.status)
  if (/cancel/i.test(status)) return json({ error: 'cancelled' }, 409)
  if (/verif|confirm|paid/i.test(status)) return json({ error: 'already_paid' }, 409)

  /* ── the quotation, read from the docket itself ────────────────── */
  const itemRes = await fetch(
    `${SUPABASE_URL}/rest/v1/registration_items?select=event_title,fee_amount,quantity,team_members&reg_id=eq.${encodeURIComponent(regId)}&order=created_at`,
    { headers: serviceHeaders },
  )
  const itemRows = await itemRes.json().catch(() => [])
  const lines: Line[] = (Array.isArray(itemRows) ? itemRows : []).map((row: Record<string, unknown>) => {
    const fee = Number(row.fee_amount ?? 0)
    const qty = Math.max(1, Number(row.quantity ?? 1))
    return { title: text(row.event_title), fee, qty, amount: fee * qty, members: text(row.team_members) }
  })
  const fromItems = lines.reduce((sum, line) => sum + line.amount, 0)
  const total = fromItems > 0
    ? fromItems
    : Number(docket.payable_amount ?? docket.total_amount ?? 0)

  if (!lines.length) return json({ error: 'no_arenas' }, 409)
  if (!(total > QUOTATION_LIMIT)) return json({ error: 'under_limit', total }, 409)

  /* ── one mail per docket per ten minutes ───────────────────────── */
  const since = new Date(Date.now() - GAP_SECONDS * 1000).toISOString()
  const recentRes = await fetch(
    `${SUPABASE_URL}/rest/v1/quote_mail_sends?select=id,created_at&reg_id=eq.${encodeURIComponent(regId)}&created_at=gte.${encodeURIComponent(since)}&limit=1`,
    { headers: serviceHeaders },
  )
  const recent = await recentRes.json().catch(() => [])
  if (Array.isArray(recent) && recent.length) {
    return json({ error: 'wait', retry_after: GAP_SECONDS }, 429)
  }

  /* ── send ──────────────────────────────────────────────────────── */
  const html = quotationHtml(docket, lines, total, regId)
  const plain = quotationText(docket, lines, total, regId)
  const subject = `YUKTI '27 - quotation request - ${regId} - ${rupees(total)}`

  const sent = await sendLoggedMail({
    to: COMMITTEE_INBOX,
    subject,
    html,
    text: plain,
    template: 'quotation',
    regId,
    createdBy: email,
  })
  if (!sent.ok) return json({ error: 'mail provider refused', detail: sent.error || 'provider refused' }, 502)

  await fetch(`${SUPABASE_URL}/rest/v1/quote_mail_sends`, {
    method: 'POST',
    headers: { ...serviceHeaders, Prefer: 'return=minimal' },
    body: JSON.stringify([{ reg_id: regId, amount: total, sent_by: email }]),
  }).catch(() => null)

  return json({
    sent: true,
    to: COMMITTEE_INBOX,
    total,
    subject,
    html,
    id: (answer && answer.id) || '',
  })
}

Deno.serve(handler)
