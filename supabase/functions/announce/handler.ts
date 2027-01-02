/**
 * YUKTI '27 — mail an announcement to every delegate.
 *
 * POST { notification_id, dry_run? }   with a committee session token.
 *
 * The words are not typed here: they are read from public.notifications, so
 * the mail and the bell can never disagree. Each address is claimed before
 * it is mailed, so pressing the button twice mails nobody twice; a send that
 * the provider refuses is handed back and retried on the next press.
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = "YUKTI '27 <noreply@yuktitsm.com>"
const SITE = 'https://www.yuktitsm.com'
import { sendMail as sendLoggedMail } from '../_shared/mail.ts'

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
const esc = (v: unknown) =>
  String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

type Notice = { id: string; title: string; message: string; date_label: string; links: { label?: string; href?: string }[] }

const href = (raw?: string) => {
  const value = String(raw || '').trim()
  if (!value) return SITE
  if (/^https?:\/\//i.test(value)) return value
  return `${SITE}/${value.replace(/^\/+/, '')}`
}

export function announcementMail(notice: Notice, name: string) {
  const subject = `YUKTI '27 - ${notice.title}`
  const link = notice.links && notice.links.length ? notice.links[0] : null
  const hello = name ? `Hello ${String(name).split(' ')[0]},` : 'Hello,'

  const html = `<div style="font-family:Arial,sans-serif;max-width:460px;margin:0 auto;padding:20px">
<div style="font-family:Georgia,serif;font-size:18px;color:#1f0e2c">YUKTI &rsquo;27</div>
<p style="color:#3f3f46;font-size:14px">${esc(hello)}</p>
<p style="color:#1f0e2c;font-size:15px"><strong>${esc(notice.title)}</strong></p>
<p style="color:#3f3f46;font-size:14px;line-height:1.6">${esc(notice.message).replace(/\n/g, '<br>')}</p>
${link ? `<p style="margin:18px 0"><a href="${esc(href(link.href))}" style="background:#c59b3c;color:#1f0e2c;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:6px;display:inline-block">${esc(link.label || 'Read it on the site')}</a></p>` : ''}
<p style="color:#52525b;font-size:12px">You are getting this because you hold a YUKTI &rsquo;27 docket. Reply to this mail if something does not look right.</p>
<p style="color:#52525b;font-size:12px">YUKTI &rsquo;27, TSM Madurai. 28&ndash;30 January 2027, all three days.</p></div>`

  const text = [
    hello,
    '',
    notice.title,
    '',
    notice.message,
    '',
    link ? `${link.label || 'Read it on the site'}: ${href(link.href)}` : '',
    '',
    "You are getting this because you hold a YUKTI '27 docket.",
    "YUKTI '27, TSM Madurai. 28-30 January 2027, all three days.",
  ].filter((line) => line !== '').join('\n')

  return { subject, html, text }
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'signed_out' }, 401)
  const meRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY || SERVICE_KEY, Authorization: `Bearer ${token}` },
  })
  if (!meRes.ok) return json({ error: 'signed_out' }, 401)
  const me = await meRes.json().catch(() => null)
  const email = clean(me && me.email)
  if (!email) return json({ error: 'signed_out' }, 401)

  const roles = await fetch(
    `${SUPABASE_URL}/rest/v1/roles?select=role&is_active=eq.true&email=eq.${encodeURIComponent(email)}&limit=1`,
    { headers: serviceHeaders },
  )
  const roleRows = await roles.json().catch(() => [])
  if (!Array.isArray(roleRows) || roleRows.length === 0) return json({ error: 'committee_only' }, 403)

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'bad body' }, 400) }
  const notificationId = String(body.notification_id || '').trim()
  if (!notificationId) return json({ error: 'no_notification' }, 400)
  const dryRun = body.dry_run === true

  const noticeRes = await fetch(
    `${SUPABASE_URL}/rest/v1/notifications?select=id,title,message,date_label,links,published&id=eq.${encodeURIComponent(notificationId)}&limit=1`,
    { headers: serviceHeaders },
  )
  const notices = await noticeRes.json().catch(() => [])
  const notice: Notice | null = Array.isArray(notices) && notices[0] ? notices[0] : null
  if (!notice) return json({ error: 'no_such_notification' }, 404)
  if (notice.published === false) return json({ error: 'not_published' }, 409)

  const recRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/announcement_recipients`, {
    method: 'POST',
    headers: serviceHeaders,
    body: JSON.stringify({}),
  })
  if (!recRes.ok) return json({ error: 'recipients_failed', status: recRes.status }, 502)
  const recipients = (await recRes.json().catch(() => [])) as { email: string; name: string }[]
  if (!Array.isArray(recipients)) return json({ error: 'recipients_failed' }, 502)

  if (dryRun) {
    return json({ ok: true, dry_run: true, notification: notice.id, recipients: recipients.length })
  }

  const results: Record<string, unknown>[] = []
  for (const person of recipients) {
    const claim = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_announcement`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({ p_notification_id: notice.id, p_email: person.email }),
    })
    const won = await claim.json().catch(() => false)
    if (!won) {
      results.push({ email: person.email, skipped: 'already_sent' })
      continue
    }
    const { subject, html, text } = announcementMail(notice, person.name)
    // One way to send: the row is written before the mail leaves, so the
    // console's sent box shows every announcement, per address.
    const sent = await sendLoggedMail({
      to: person.email,
      toName: person.name,
      subject,
      html,
      text,
      template: 'announcement',
      regId: null,
      createdBy: email,
    })
    if (!sent.ok) {
      await fetch(`${SUPABASE_URL}/rest/v1/rpc/release_announcement`, {
        method: 'POST',
        headers: serviceHeaders,
        body: JSON.stringify({ p_notification_id: notice.id, p_email: person.email }),
      })
      results.push({ email: person.email, error: 'resend_failed', status: sent.status })
      continue
    }
    results.push({ email: person.email, sent: true })
  }

  const sentCount = results.filter((r) => r.sent).length
  const skipped = results.filter((r) => r.skipped).length
  const failed = results.filter((r) => r.error).length
  return json({ ok: true, notification: notice.id, recipients: recipients.length, sent: sentCount, skipped, failed })
}
