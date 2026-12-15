/**
 * YUKTI '27 — the delegate pass.
 *
 * The pass exists once a human has verified the payment. Issuing is idempotent;
 * sending is claimed in the database first (claim_pass_send only updates a row
 * whose pass_sent_at is still null), so pressing the button twice, or two
 * committee members pressing it at the same second, can only ever mail once.
 *
 * The mail provider is one config value each: pass_mail_endpoint and
 * pass_mail_key in site_config. While they are empty, sendPass() reports that
 * nothing was sent instead of pretending.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'
import { readSiteValue } from './paymentProofService'
import { renderPassPdf } from './passPdf'

const REST = `${SUPABASE_URL}/rest/v1`
const PASS_MAIL = `${SUPABASE_URL}/functions/v1/pass-mail`

export const DEFAULT_PASS_BASE = 'https://www.yuktitsm.com/p/'
export const DEFAULT_MAIL_FROM = 'sv100204@gmail.com'
export const PASS_MAIL_FROM_NAME = "YUKTI '27 - TSM Madurai"

const authHeaders = (token) => ({
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
  'Content-Type': 'application/json',
})

async function failMessage(res, fallback) {
  let detail = ''
  try {
    const body = await res.json()
    detail = body.error_description || body.msg || body.message || body.error || body.hint || ''
  } catch {
    detail = ''
  }
  return detail || `${fallback} (HTTP ${res.status})`
}

const rpc = async (fn, body, token) => {
  const res = await fetch(`${REST}/rpc/${fn}`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(await failMessage(res, `The console could not run ${fn}`))
  return res.json()
}

/* ── where a pass lives ─────────────────────────────────────── */

export async function passBaseUrl() {
  const value = await readSiteValue('pass_base_url')
  const base = (value || DEFAULT_PASS_BASE).trim()
  return base.endsWith('/') ? base : `${base}/`
}

/** The address the QR points at. One URL, so a printed pass keeps working. */
export async function passUrl(code) {
  if (!code) return ''
  return `${await passBaseUrl()}${encodeURIComponent(code)}`
}

/** The public read: what the desk gets when it scans the QR. */
export async function fetchPassByCode(code) {
  if (!code) return null
  try {
    return await rpc('get_pass_by_code', { p_code: code }, null)
  } catch {
    return null
  }
}

/* ── the console side ───────────────────────────────────────── */

/** Verifying is what makes the pass real. Idempotent: the date is set once. */
export const issuePass = (regId, token) => rpc('issue_pass', { p_reg_id: regId }, token)

/** The database claim. The only thing that decides whether a mail may go out. */
export const claimPassSend = (regId, to, token) =>
  rpc('claim_pass_send', { p_reg_id: regId, p_to: to }, token)

/** A send that failed after the claim gives the claim back. */
export const releasePassSend = (regId, token) => rpc('release_pass_send', { p_reg_id: regId }, token)

export const checkInPass = (code, token) => rpc('check_in_pass', { p_code: code }, token)

/* ── the mail ───────────────────────────────────────────────── */

/**
 * Sends the pass through whatever provider the committee configures. Returns
 * { sent, reason } and never throws for a missing provider: the caller shows the
 * reason to the operator.
 */
/** The configured provider, or null. Read before the send is claimed. */
async function mailProvider(token) {
  // The key is hidden from anyone who is not signed in to the console, so the
  // operator's own token has to travel with the read.
  const endpoint = ((await readSiteValue('pass_mail_endpoint', token)) || '').trim()
  const key = ((await readSiteValue('pass_mail_key', token)) || '').trim()
  if (!endpoint || !key) return null
  const from = ((await readSiteValue('pass_mail_from', token)) || '').trim() || DEFAULT_MAIL_FROM
  return { endpoint, key, from }
}

export async function sendPassEmail(pass, provider, pdf) {
  const conf = provider || (await mailProvider())
  if (!conf) {
    return { sent: false, reason: 'no_mail_provider' }
  }
  if (!pdf || !pdf.base64) {
    return { sent: false, reason: 'no_pdf' }
  }
  const { endpoint, key } = conf
  // One config value holds the sender, so swapping to a college address later
  // is a single row change, not a code change.
  const from = conf.from || DEFAULT_MAIL_FROM
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      // The Apps Script web app reads text/plain and answers 200 either way, so
      // the body's ok flag is the result, not the status code.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        secret: key,
        kind: 'mail',
        to: pass.email,
        subject: `YUKTI '27 - your delegate pass (${pass.code || pass.reg_id})`,
        body: [
          `Hello ${pass.name || 'delegate'},`,
          '',
          'Your YUKTI \'27 delegate pass is attached as a PDF. Show it at the desk: they check the code and the name on it.',
          '',
          `Code: ${pass.code || pass.reg_id}`,
          pass.team_name ? `Team: ${pass.team_name}` : '',
          '',
          'YUKTI \'27, TSM Madurai',
        ].filter(Boolean).join('\n'),
        from,
        fromName: PASS_MAIL_FROM_NAME,
        pdfBase64: pdf.base64,
        filename: pdf.filename,
      }),
    })
    if (!res.ok) {
      return { sent: false, reason: `provider_error_${res.status}` }
    }
    let answer = null
    try {
      answer = await res.json()
    } catch {
      answer = null
    }
    if (!answer || answer.ok !== true) {
      return { sent: false, reason: answer && answer.error ? `provider_${answer.error}` : 'provider_refused' }
    }
    return { sent: true, messageId: answer.messageId || '' }
  } catch {
    return { sent: false, reason: 'network_error' }
  }
}

/**
 * Our own mailer, used when no Apps Script endpoint is configured. The
 * function reads the address off the caller's session, so a delegate can only
 * ever mail their own pass and the recipient is never taken from here.
 */
async function mailThroughFunction(pass, pdf, token) {
  try {
    const res = await fetch(PASS_MAIL, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({
        reg_id: pass.reg_id,
        pdf_base64: pdf.base64,
        filename: pdf.filename,
      }),
    })
    const body = await res.json().catch(() => ({}))
    if (res.ok && body && body.sent === true) return { sent: true, to: body.to || pass.email }
    return { sent: false, reason: (body && body.error) || `http_${res.status}` }
  } catch {
    return { sent: false, reason: 'network_error' }
  }
}

/**
 * The delegate's own button: mail the pass on this session's docket to the
 * address that signed in. Nothing is claimed on the console side, because a
 * delegate asking for their own copy must not mark the docket as mailed.
 */
export async function emailMyPass(pass, url, token) {
  if (!token) return { sent: false, reason: 'signed_out' }
  if (!pass || !pass.reg_id) return { sent: false, reason: 'no_pass' }
  let pdf
  try {
    pdf = await renderPassPdf(pass, url)
  } catch {
    return { sent: false, reason: 'pdf_failed' }
  }
  return mailThroughFunction(pass, pdf, token)
}

/**
 * Verify-then-send in one press: issue the pass, claim the send, mail it, and
 * give the claim back if the mail did not go.
 */
export async function sendPass(regId, token, email) {
  const provider = await mailProvider(token)
  const pass = await issuePass(regId, token)
  const target = (pass && pass.email) || email || ''
  // Draw the PDF before the claim: a pass that cannot be attached is not sent.
  let pdf
  try {
    pdf = await renderPassPdf(pass, await passUrl(pass.code || pass.reg_id))
  } catch {
    return { sent: false, already: false, pass, reason: 'pdf_failed' }
  }
  const claim = await claimPassSend(regId, target, token)
  if (!claim || claim.sent !== true) {
    return { sent: false, already: true, pass, reason: 'already_sent' }
  }
  const passSentAt = claim.sent_at || ''
  // A configured Apps Script endpoint wins; otherwise our own function sends it.
  const mail = provider ? await sendPassEmail(pass, provider, pdf) : await mailThroughFunction(pass, pdf, token)
  if (!mail.sent) {
    try {
      await releasePassSend(regId, token)
    } catch {
      /* the operator can retry; the pass still exists */
    }
    return { sent: false, already: false, pass, reason: mail.reason }
  }
  return { sent: true, pass, passSentAt }
}
