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

const REST = `${SUPABASE_URL}/rest/v1`

export const DEFAULT_PASS_BASE = 'https://www.yuktitsm.com/p/'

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
async function mailProvider() {
  const endpoint = (await readSiteValue('pass_mail_endpoint') || '').trim()
  const key = (await readSiteValue('pass_mail_key') || '').trim()
  if (!endpoint || !key) return null
  return { endpoint, key }
}

export async function sendPassEmail(pass, provider) {
  const conf = provider || (await mailProvider())
  if (!conf) {
    return { sent: false, reason: 'no_mail_provider' }
  }
  const { endpoint, key } = conf
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      // The mail carries the pass as a PDF attachment, not a link and not a QR.
      body: JSON.stringify({
        to: pass.email,
        name: pass.name,
        code: pass.code,
        reg_id: pass.reg_id,
        arenas: (pass.arenas || []).map((a) => a.title),
        team_name: pass.team_name || '',
        attach: 'pass-pdf',
      }),
    })
    if (!res.ok) {
      return { sent: false, reason: `provider_error_${res.status}` }
    }
    return { sent: true }
  } catch {
    return { sent: false, reason: 'network_error' }
  }
}

/**
 * Verify-then-send in one press: issue the pass, claim the send, mail it, and
 * give the claim back if the mail did not go.
 */
export async function sendPass(regId, token, email) {
  // Check the provider before the claim: a send that cannot happen must not
  // leave the docket marked as mailed, even if the operator closes the tab.
  const provider = await mailProvider()
  const pass = await issuePass(regId, token)
  if (!provider) {
    return { sent: false, already: false, pass, reason: 'no_mail_provider' }
  }
  const target = (pass && pass.email) || email || ''
  const claim = await claimPassSend(regId, target, token)
  if (!claim || claim.sent !== true) {
    return { sent: false, already: true, pass, reason: 'already_sent' }
  }
  const mail = await sendPassEmail(pass, provider)
  if (!mail.sent) {
    try {
      await releasePassSend(regId, token)
    } catch {
      /* the operator can retry; the pass still exists */
    }
    return { sent: false, already: false, pass, reason: mail.reason }
  }
  return { sent: true, pass }
}
