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
  // operator's own token has to travel with the read. All three go at once:
  // three round trips one after another was most of the wait before the mail
  // even started.
  const [endpointRaw, keyRaw, fromRaw] = await Promise.all([
    readSiteValue('pass_mail_endpoint', token),
    readSiteValue('pass_mail_key', token),
    readSiteValue('pass_mail_from', token),
  ])
  const endpoint = (endpointRaw || '').trim()
  const key = (keyRaw || '').trim()
  if (!endpoint || !key) return null
  return { endpoint, key, from: (fromRaw || '').trim() || DEFAULT_MAIL_FROM }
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
 * The console's press: issue the pass, then hand the screen back at once so the
 * operator is not held on a spinner while the pass is drawn and mailed. `done`
 * resolves with the result the waiting version used to return.
 *
 * The send is claimed in the database only once the PDF is drawn, so a tab
 * closed mid-draw leaves the docket unsent and the button working; a claim taken
 * just before the mail goes is given back if the mail fails.
 */
export async function startPassSend(regId, token, email) {
  // The provider lookup and the pass itself do not depend on each other, so they
  // travel together instead of one after the other.
  const [provider, pass] = await Promise.all([mailProvider(token), issuePass(regId, token)])
  const target = (pass && pass.email) || email || ''
  const done = (async () => {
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
  })()
  return { started: true, pass, target, done }
}

/**
 * Verify-then-send in one press, waiting for the mail to leave. Kept for callers
 * that want the finished answer rather than the immediate one.
 */
export async function sendPass(regId, token, email) {
  const started = await startPassSend(regId, token, email)
  return started.done ? started.done : started
}
