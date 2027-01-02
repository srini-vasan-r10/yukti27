/**
 * YUKTI '27 — the 48-hour pending sweep.
 *
 * POST { sweep: true, secret }   (called hourly by pg_cron; no user)
 *
 * A docket still Pending Payment forty-eight hours after it was created, with
 * no payment screenshot, is voided through the console's own path and the
 * delegate is told by mail that it was removed and that they can register
 * again. The rule itself - the window, the void and the audit row - lives in
 * public.sweep_stale_pending_dockets(); this function asks for it and sends the
 * mail, so nothing can be swept without a mail going out in the same run.
 *
 * One window for every docket: site_config.sweep_hours (48). There is no
 * amount split any more - a docket above Rs 2,000 used to wait on the
 * committee's quotation and got a longer window; that is gone, and every
 * unpaid docket is treated the same. A docket the committee restores by hand
 * (registrations.restored_at) gets a fresh window from the moment it was put
 * back, so a reopened docket is not swept again on the next run.
 *
 * Deployed as this one file; uses the RESEND_API_KEY secret already set for
 * pass-mail.
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
// This function is deployed as one file, so the shared sender comes from the
// repo by URL (the same way the handlers are loaded).
import { sendMail as sendLoggedMail } from 'https://raw.githubusercontent.com/srini-vasan-r10/yukti27/main/supabase/functions/_shared/mail.ts?v=1'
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
  const hours = text(docket.hours) || '48'
  const amount = rupees(docket.amount)
  const team = text(docket.team_name)
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:22px;background:#ffffff">
<div style="font-family:Georgia,serif;font-size:19px;color:#1f0e2c">YUKTI &rsquo;27</div>
<div style="font-size:12px;letter-spacing:1px;color:#8a6d2f;text-transform:uppercase;margin-top:2px">Registration closed</div>
<p style="font-size:14px;color:#3f3f46;margin-top:16px">Hello ${esc(name)},</p>
<p style="font-size:14px;color:#3f3f46">Your registration <strong>${esc(regId)}</strong> stayed unpaid for ${esc(hours)} hours after you registered, so we have closed it and released the arenas. Nothing was charged to you.</p>
<p style="font-size:14px;color:#3f3f46">You can register again any time: pick the arenas you want and pay once for the total.${team ? ` The team name you used, <strong>${esc(team)}</strong>, is free again.` : ''}</p>
<p style="font-size:14px;color:#3f3f46"><a href="${SITE}/register" style="color:#8a6d2f">Register again at ${SITE}/register</a></p>
<p style="font-size:13px;color:#52525b;border-top:1px solid #ece7dc;padding-top:12px;margin-top:18px"><strong>If you did pay</strong> - for example you paid by UPI and never sent the screenshot - reply to this mail with the screenshot and the committee will sort it out. Do not pay twice.</p>
<p style="font-size:11px;color:#71717a">Reference ${esc(regId)} &middot; ${esc(amount)} &middot; YUKTI &rsquo;27, TSM Madurai, 28&ndash;30 January 2027.</p>
</div>`
}

function removedText(docket: Record<string, unknown>) {
  const name = text(docket.name) || 'delegate'
  const regId = text(docket.reg_id)
  const hours = text(docket.hours) || '48'
  const team = text(docket.team_name)
  return [
    "YUKTI '27",
    '',
    `Hello ${name},`,
    '',
    `Your registration ${regId} stayed unpaid for ${hours} hours after you registered, so we have closed it and released the arenas. Nothing was charged to you.`,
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
      const hours = text(docket.hours) || '48'
      const subject = `YUKTI '27 - your docket ${regId} was closed (no payment in ${hours} hours)`
      const html = removedHtml(docket)
      const plain = removedText(docket)
      const sent = await sendLoggedMail({
        to,
        subject,
        html,
        text: plain,
        template: 'docket-closed',
        regId,
        createdBy: 'pending-sweep',
      })
      if (sent.ok) mailed += 1
      else failed += 1
      if (samples.length < 3) {
        samples.push({ reg_id: regId, to, subject, sent: sent.ok, html })
      }
    }

    await fetch(`${SUPABASE_URL}/rest/v1/pending_sweep_runs`, {
      method: 'POST',
      headers: { ...svc, Prefer: 'return=minimal' },
      body: JSON.stringify([{
        swept: dockets.length,
        mailed,
        failed,
        quotation_dockets_swept: false,
        detail: {
          window_hours: out?.hours,
          dockets: dockets.map((d) => ({ reg_id: d.reg_id, email: d.email, amount: d.amount })),
        },
      }]),
    }).catch(() => null)
  }

  return json({
    ok: true,
    dry_run: dryRun,
    window_hours: out?.hours,
    swept: dockets.length,
    mailed,
    failed,
    dockets: dockets.map((d) => ({ reg_id: d.reg_id, email: d.email, amount: d.amount, hours: d.hours, team_name: d.team_name })),
    samples,
  })
}

Deno.serve(handler)
