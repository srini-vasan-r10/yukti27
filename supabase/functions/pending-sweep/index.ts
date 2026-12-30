/**
 * YUKTI '27 — the 12-hour pending sweep.
 *
 * POST { sweep: true, secret }   (called hourly by pg_cron; no user)
 *
 * A docket still Pending Payment twelve hours after it was created, with no
 * payment screenshot, is voided through the console's own path and the delegate
 * is told by mail that it was removed and that they can register again. The
 * rule itself - the twelve hours, the quotation exemption switch, the void and
 * the audit row - lives in public.sweep_stale_pending_dockets(); this function
 * asks for it and sends the mail, so nothing can be swept without a mail going
 * out in the same run.
 *
 * The window depends on the docket: twelve hours for one at or below Rs 2,000,
 * forty-eight for one above it, because that docket was waiting on the
 * committee's quotation rather than on its own payment. Both windows are
 * site_config keys (sweep_hours_under_2000, sweep_hours_over_2000) and the rule
 * itself - including which window applies - lives in
 * public.sweep_stale_pending_dockets().
 *
 * Deployed as this one file; uses the RESEND_API_KEY secret already set for
 * pass-mail.
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = "YUKTI '27 <noreply@yuktitsm.com>"
const SITE = 'https://www.yuktitsm.com'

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

const text = (value: unknown) => String(value ?? '').trim()
const clean = (value: unknown) => String(value ?? '').trim().toLowerCase()

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

const rupees = (value: unknown) => `Rs ${Number(value || 0).toLocaleString('en-IN')}`

const svc = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

function removedHtml(docket: Record<string, unknown>) {
  const name = text(docket.name) || 'delegate'
  const regId = text(docket.reg_id)
  const amount = rupees(docket.amount)
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:22px;background:#ffffff">
<div style="font-family:Georgia,serif;font-size:19px;color:#1f0e2c">YUKTI &rsquo;27</div>
<p style="font-size:14px;color:#3f3f46">Hello ${esc(name)},</p>
<p style="font-size:14px;color:#3f3f46">Your registration <strong>${esc(regId)}</strong> was held for twelve hours without a payment screenshot, so we have removed it. Nothing was charged to you.</p>
<p style="font-size:14px;color:#3f3f46">You can register again any time: pick the arenas you want and pay once for the total. ${text(docket.team_name) ? `The team name you used, <strong>${esc(docket.team_name)}</strong>, is free again.` : ''}</p>
<p style="font-size:14px;color:#3f3f46"><a href="${SITE}/register" style="color:#8a6d2f">Register again at ${SITE}/register</a></p>
<p style="font-size:13px;color:#52525b;border-top:1px solid #ece7dc;padding-top:12px;margin-top:18px"><strong>If you did pay</strong> - for example you paid by UPI and never sent the screenshot - reply to this mail with the screenshot and the committee will sort it out. Do not pay twice.</p>
<p style="font-size:11px;color:#71717a">Reference ${esc(regId)} &middot; ${esc(amount)} &middot; YUKTI &rsquo;27, TSM Madurai, 28&ndash;30 January 2027.</p>
</div>`
}

function closedHtml(docket: Record<string, unknown>) {
  const name = text(docket.name) || 'delegate'
  const regId = text(docket.reg_id)
  const hours = text(docket.hours) || '48'
  const amount = rupees(docket.amount)
  const team = text(docket.team_name)
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:22px;background:#ffffff">
<div style="font-family:Georgia,serif;font-size:19px;color:#1f0e2c">YUKTI &rsquo;27</div>
<p style="font-size:14px;color:#3f3f46">Hello ${esc(name)},</p>
<p style="font-size:14px;color:#3f3f46">Your registration <strong>${esc(regId)}</strong> came to ${esc(amount)}, which is above Rs 2,000, so it was waiting on a quotation from the committee rather than on a payment from you. The request stayed open for ${esc(hours)} hours, so we have closed it and removed the docket. Nothing was charged to you.</p>
<p style="font-size:14px;color:#3f3f46">You can register again any time, or contact the committee to pick the quotation back up. ${team ? `The team name you used, <strong>${esc(team)}</strong>, is free again.` : ''}</p>
<p style="font-size:14px;color:#3f3f46"><a href="${SITE}/register" style="color:#8a6d2f">Register again at ${SITE}/register</a> &middot; <a href="mailto:yukti@tsm.ac.in" style="color:#8a6d2f">yukti@tsm.ac.in</a></p>
<p style="font-size:13px;color:#52525b;border-top:1px solid #ece7dc;padding-top:12px;margin-top:18px"><strong>If you had already agreed a quotation with the committee</strong>, reply to this mail and they will reopen it. Do not pay anything until they confirm.</p>
<p style="font-size:11px;color:#71717a">Reference ${esc(regId)} &middot; ${esc(amount)} &middot; YUKTI &rsquo;27, TSM Madurai, 28&ndash;30 January 2027.</p>
</div>`
}

function closedText(docket: Record<string, unknown>) {
  const name = text(docket.name) || 'delegate'
  const regId = text(docket.reg_id)
  const hours = text(docket.hours) || '48'
  const team = text(docket.team_name)
  return [
    "YUKTI '27",
    '',
    `Hello ${name},`,
    '',
    `Your registration ${regId} came to ${rupees(docket.amount)}, which is above Rs 2,000, so it was waiting on a quotation from the committee rather than on a payment from you. The request stayed open for ${hours} hours, so we have closed it and removed the docket. Nothing was charged to you.`,
    '',
    `You can register again any time, or contact the committee to pick the quotation back up.${team ? ` The team name you used, ${team}, is free again.` : ''}`,
    `${SITE}/register - yukti@tsm.ac.in`,
    '',
    'If you had already agreed a quotation with the committee, reply to this mail and they will reopen it. Do not pay anything until they confirm.',
    '',
    `Reference ${regId} - ${rupees(docket.amount)} - YUKTI '27, TSM Madurai, 28-30 January 2027.`,
  ].join('\n')
}

function removedText(docket: Record<string, unknown>) {
  const name = text(docket.name) || 'delegate'
  const regId = text(docket.reg_id)
  const team = text(docket.team_name)
  return [
    "YUKTI '27",
    '',
    `Hello ${name},`,
    '',
    `Your registration ${regId} was held for twelve hours without a payment screenshot, so we have removed it. Nothing was charged to you.`,
    '',
    `You can register again any time: pick the arenas you want and pay once for the total.${team ? ` The team name you used, ${team}, is free again.` : ''}`,
    `${SITE}/register`,
    '',
    'If you did pay - for example you paid by UPI and never sent the screenshot - reply to this mail with the screenshot and the committee will sort it out. Do not pay twice.',
    '',
    `Reference ${regId} - ${rupees(docket.amount)} - YUKTI '27, TSM Madurai, 28-30 January 2027.`,
  ].join('\n')
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return json({ ok: true })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'bad body' }, 400) }
  if (body.sweep !== true) return json({ error: 'not a sweep' }, 400)

  /* ── the shared secret, the same shape as the proof sweep ──────── */
  const cfgRes = await fetch(
    `${SUPABASE_URL}/rest/v1/site_config?select=key,value&key=eq.pending_sweep_secret`,
    { headers: svc },
  )
  const cfg = await cfgRes.json().catch(() => [])
  const expected = clean(Array.isArray(cfg) && cfg[0] ? cfg[0].value : '')
  if (!expected || clean(body.secret) !== expected) return json({ ok: false, error: 'not allowed' }, 403)

  const dryRun = body.dry_run === true
  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/sweep_stale_pending_dockets`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify({
      p_limit: Number(body.limit || 200),
      p_dry_run: dryRun,
      p_reg_id: text(body.reg_id) || null,
    }),
  })
  if (!rpc.ok) return json({ ok: false, error: 'sweep failed', detail: await rpc.text() }, 502)
  const out = await rpc.json().catch(() => null)
  const dockets: Record<string, unknown>[] = Array.isArray(out?.dockets) ? out.dockets : []

  /* ── tell every delegate whose docket went ─────────────────────── */
  let mailed = 0
  let failed = 0
  const samples: Record<string, unknown>[] = []
  if (!dryRun) {
    for (const docket of dockets) {
      const to = clean(docket.email)
      if (!to) { failed += 1; continue }
      const regId = text(docket.reg_id)
      const quotation = text(docket.kind) === 'quotation'
      const hours = text(docket.hours) || (quotation ? '48' : '12')
      const subject = quotation
        ? `YUKTI '27 - your quotation request ${regId} was closed (no payment in ${hours} hours)`
        : `YUKTI '27 - your docket ${regId} was removed (no payment in ${hours} hours)`
      const html = quotation ? closedHtml(docket) : removedHtml(docket)
      const plain = quotation ? closedText(docket) : removedText(docket)
      const sent = await fetch(RESEND_ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: FROM, to: [to], subject, html, text: plain }),
      })
      if (sent.ok) mailed += 1
      else failed += 1
      if (samples.length < 3) {
        samples.push({ reg_id: regId, to, kind: quotation ? 'quotation' : 'payment', subject, sent: sent.ok, html })
      }
    }

    await fetch(`${SUPABASE_URL}/rest/v1/pending_sweep_runs`, {
      method: 'POST',
      headers: { ...svc, Prefer: 'return=minimal' },
      body: JSON.stringify([{
        swept: dockets.length,
        mailed,
        failed,
        quotation_dockets_swept: dockets.some((d) => text(d.kind) === 'quotation'),
        detail: {
          hours_under_2000: out?.hours_under_2000,
          hours_over_2000: out?.hours_over_2000,
          dockets: dockets.map((d) => ({ reg_id: d.reg_id, email: d.email, amount: d.amount, kind: d.kind })),
        },
      }]),
    }).catch(() => null)
  }

  return json({
    ok: true,
    dry_run: dryRun,
    hours_under_2000: out?.hours_under_2000,
    hours_over_2000: out?.hours_over_2000,
    swept: dockets.length,
    mailed,
    failed,
    dockets: dockets.map((d) => ({ reg_id: d.reg_id, email: d.email, amount: d.amount, kind: d.kind, hours: d.hours, team_name: d.team_name })),
    samples,
  })
}

Deno.serve(handler)
