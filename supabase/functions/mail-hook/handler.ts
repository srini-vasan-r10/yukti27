/**
 * YUKTI '27 — the sign-in code, written down.
 *
 * Supabase Auth builds and mails the sign-in code itself, so the site never
 * sees it: that is why the sent box could not show one. This function is
 * Supabase's "Send Email" auth hook: when it is switched on, Auth hands the
 * code to this function instead of mailing it, and this function mails it —
 * through the same sendMail() every other mail uses, so the code lands in
 * public.mail_log as a row the super admin can read, and the database deletes
 * that row fifteen minutes later.
 *
 * While the hook is off nothing here runs and sign-in keeps working exactly
 * as it does today. Switching it on is a dashboard change (Authentication →
 * Hooks → Send Email), not a deploy.
 *
 * POST (from Auth)  { user, email_data: { token, email_action_type, ... } }
 * → 200 {}
 *
 * Auth refuses the sign-in if this answers anything but 200, so the mail is
 * sent first and the row is written by the same call: if the provider refuses,
 * the person is told the code could not be sent rather than being handed a
 * code that never arrived.
 */
import { sendMail } from '../_shared/mail.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const HOOK_SECRET = Deno.env.get('SEND_EMAIL_HOOK_SECRET') || ''

const SITE = 'https://www.yuktitsm.com'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const esc = (v: unknown) =>
  String(v == null ? '' : v).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

/** standardwebhooks: HMAC-SHA256 over "id.timestamp.body", base64 in the secret. */
async function signatureOk(req: Request, raw: string): Promise<boolean> {
  if (!HOOK_SECRET) return true // not configured yet: Auth is the only caller
  const id = req.headers.get('webhook-id') || ''
  const ts = req.headers.get('webhook-timestamp') || ''
  const header = req.headers.get('webhook-signature') || ''
  if (!id || !ts || !header) return false
  const secret = HOOK_SECRET.startsWith('v1,') ? HOOK_SECRET.slice(3) : HOOK_SECRET.replace(/^whsec_/, '')
  const keyBytes = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${raw}`))
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)))
  return header.split(' ').some((part) => part === `v1,${expected}`)
}

function codeMail(code: string, action: string) {
  const what = action === 'recovery' ? 'reset your password' : action === 'email_change' ? 'confirm your new address' : 'sign in'
  const subject = `Your YUKTI '27 sign-in code`
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:0;background:#ffffff">
<div style="background:#1f0e2c;padding:18px 22px">
<div style="font-family:Georgia,serif;font-size:20px;color:#f3e6c8">YUKTI &rsquo;27</div>
<div style="font-size:11px;letter-spacing:1.5px;color:#c59b3c;text-transform:uppercase;margin-top:3px">Thiagarajar School of Management, Madurai</div>
</div>
<div style="padding:22px">
<p style="color:#3f3f46;font-size:14px;margin:0 0 12px">Use this code to ${esc(what)}.</p>
<div style="border:1px dashed #c59b3c;border-radius:8px;padding:14px;text-align:center;font-family:'Courier New',monospace;font-size:28px;letter-spacing:8px;color:#1f0e2c"><strong>${esc(code)}</strong></div>
<p style="color:#52525b;font-size:12px;margin:14px 0 0">The code works once and expires in a few minutes. If you did not ask for it, ignore this mail.</p>
<p style="color:#52525b;font-size:12px;margin:14px 0 0">YUKTI &rsquo;27, TSM Madurai. 28&ndash;30 January 2027. <a href="${SITE}" style="color:#c59b3c">yuktitsm.com</a></p>
</div></div>`
  const text = [
    `Use this code to ${what}: ${code}`,
    '',
    'The code works once and expires in a few minutes. If you did not ask for it, ignore this mail.',
    '',
    "YUKTI '27, TSM Madurai. 28-30 January 2027. https://www.yuktitsm.com",
  ].join('\n')
  return { subject, html, text }
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const raw = await req.text()
  if (!(await signatureOk(req, raw))) return json({ error: 'bad_signature' }, 401)

  let body: Record<string, any> = {}
  try { body = JSON.parse(raw) } catch { return json({ error: 'bad_body' }, 400) }

  const email = String(body?.user?.email || '').trim().toLowerCase()
  const data = body?.email_data || {}
  const code = String(data.token || '').trim()
  const action = String(data.email_action_type || 'magiclink')
  if (!email || !code) return json({ error: 'no_code' }, 400)

  const { subject, html, text } = codeMail(code, action)
  const sent = await sendMail({
    to: email,
    subject,
    html,
    text,
    template: action === 'recovery' ? 'password-reset' : 'signin-code',
    category: 'otp',
    createdBy: 'auth-hook',
  })
  if (!sent.ok) {
    // Auth must fail the sign-in rather than promise a code that never went.
    return json({ error: 'mail_failed', detail: sent.error || 'provider refused' }, 500)
  }
  return json({})
}

/** Kept for the console's own diagnostics: how many code rows are still live. */
export async function liveCodeCount(): Promise<number> {
  if (!SUPABASE_URL || !SERVICE_KEY) return 0
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/mail_log?select=id&category=eq.otp&created_at=gte.${encodeURIComponent(
      new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    )}`,
    { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, Prefer: 'count=exact' } },
  )
  const range = res.headers.get('content-range') || ''
  const total = Number(range.split('/')[1] || 0)
  return Number.isFinite(total) ? total : 0
}
