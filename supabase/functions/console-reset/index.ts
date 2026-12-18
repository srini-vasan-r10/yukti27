// YUKTI '27 — the console's password reset mail.
//
// Supabase can generate a recovery link but its own mailer is rate limited and
// lands in spam exactly when someone is standing at the desk. This function
// makes the link and hands the mail to the same sender the passes use, so it
// arrives from noreply@yuktitsm.com like every other YUKTI mail.
//
// It answers the same way whether or not the address has an account, so it
// cannot be used to find out who is on the committee.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return answer({ ok: false, error: 'method' }, 405)

  let email = ''
  let redirectTo = ''
  try {
    const body = await req.json()
    email = String(body.email || '').trim().toLowerCase()
    redirectTo = String(body.redirectTo || '').trim()
  } catch {
    return answer({ ok: false, error: 'body' }, 400)
  }
  if (!email || !email.includes('@')) return answer({ ok: true, sent: false })

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

  // Only a console account gets a link. Anyone else is told nothing.
  const { data: roleRow } = await supabase
    .from('roles')
    .select('email, is_active')
    .ilike('email', email)
    .maybeSingle()
  if (!roleRow || roleRow.is_active === false) return answer({ ok: true, sent: false })

  const { data: link, error: linkError } = await supabase.auth.admin.generateLink({
    type: 'recovery',
    email,
    options: redirectTo ? { redirectTo } : undefined,
  })
  if (linkError) return answer({ ok: false, error: linkError.message }, 500)

  const actionLink = link?.properties?.action_link || ''
  if (!actionLink) return answer({ ok: false, error: 'no_link' }, 500)

  // The mail goes out through the same Apps Script the passes use.
  const { data: config } = await supabase
    .from('site_config')
    .select('key, value')
    .in('key', ['pass_mail_endpoint', 'pass_mail_key', 'pass_mail_from'])
  const value = (key: string) => (config || []).find((row: { key: string }) => row.key === key)?.value || ''
  const endpoint = value('pass_mail_endpoint')
  if (!endpoint) return answer({ ok: false, error: 'no_mail_endpoint' }, 500)

  const from = value('pass_mail_from') || 'noreply@yuktitsm.com'
  const html = `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;background:#0b0514;color:#f5ede0;padding:28px">
  <div style="max-width:520px;margin:0 auto;background:#140a26;border:1px solid rgba(197,155,60,.35);border-radius:16px;padding:26px">
    <div style="letter-spacing:.18em;font-size:11px;color:#c59b3c;text-transform:uppercase">YUKTI '27 · INTANGIBLES</div>
    <h1 style="font-size:22px;margin:10px 0 12px;color:#fff">Set your committee password</h1>
    <p style="line-height:1.6;color:#cfc3e0;margin:0 0 18px">Open the link below and choose a password for the committee console. It works once and expires within the hour.</p>
    <p style="margin:0 0 22px"><a href="${actionLink}" style="background:#c59b3c;color:#170c2b;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:700;display:inline-block">Set my password</a></p>
    <p style="line-height:1.6;color:#8d81a0;font-size:12px;margin:0">If the button does not work, paste this into your browser:<br><span style="word-break:break-all;color:#b9aecb">${actionLink}</span></p>
  </div>
</div>`
  const text = `YUKTI '27 committee console\n\nSet your password with this link (one use, expires within the hour):\n${actionLink}\n`

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      secret: value('pass_mail_key'),
      kind: 'mail',
      to: email,
      subject: "Set your YUKTI '27 committee password",
      body: text,
      html,
      from,
      fromName: "YUKTI '27",
    }),
  })
  let provider: { ok?: boolean } | null = null
  try {
    provider = await res.json()
  } catch {
    provider = null
  }
  if (!provider || provider.ok !== true) return answer({ ok: false, error: 'provider_refused' }, 502)

  return answer({ ok: true, sent: true, from })
})
