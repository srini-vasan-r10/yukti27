/**
 * YUKTI '27 — the delegate pass.
 *
 * The pass exists once a human has verified the payment. Issuing is idempotent;
 * sending is claimed in the database first (claim_pass_send only updates a row
 * whose pass_sent_at is still null), so pressing the button twice, or two
 * committee members pressing it at the same second, can only ever mail once.
 *
 * The mail goes out through our own pass-mail edge function, which sends from
 * noreply@yuktitsm.com over Resend. The old Apps Script route is gone: it sent
 * as a personal Gmail account, and a mail that cannot send is better than one
 * that shows a committee member's own address to a delegate.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'
import { readSiteValue } from './paymentProofService'
import { renderPassPdf } from './passPdf'

const REST = `${SUPABASE_URL}/rest/v1`
const PASS_MAIL = `${SUPABASE_URL}/functions/v1/pass-mail`

export const DEFAULT_PASS_BASE = 'https://www.yuktitsm.com/p/'
export const DEFAULT_MAIL_FROM = 'noreply@yuktitsm.com'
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
    return await rpc('pass_by_code', { p_code: code }, null)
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
 * Our own mailer: the pass-mail edge function, which sends from
 * noreply@yuktitsm.com over Resend. The function reads the address off the
 * docket, so a delegate can only ever mail their own pass and the recipient is
 * never taken from the browser.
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
  const pass = await issuePass(regId, token)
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
    const mail = await mailThroughFunction(pass, pdf, token)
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
 * The console's one Send: the documents the operator ticked, in one mail.
 *
 * The pass PDF is drawn here as always; the receipt PDF comes from the receipt
 * function so it carries the verified figures. The pass send is claimed only when
 * the pass is ticked, and given back if the mail fails.
 */
export async function mailDocuments(regId, wants, token, email) {
  if (!token) return { sent: false, reason: 'signed_out' }
  if (!wants || (!wants.pass && !wants.receipt)) return { sent: false, reason: 'nothing_ticked' }

  const files = []
  let pass = null
  if (wants.pass) {
    pass = await issuePass(regId, token)
    const pdf = await renderPassPdf(pass, await passUrl(pass.code || regId))
    files.push({ filename: pdf.filename || `YUKTI27-PASS-${regId}.pdf`, base64: pdf.base64 })
  }
  if (wants.receipt) {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/receipt`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ reg_id: regId }),
    })
    if (!res.ok) return { sent: false, reason: 'receipt_failed' }
    const buf = new Uint8Array(await res.arrayBuffer())
    let binary = ''
    for (let i = 0; i < buf.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
    }
    files.push({ filename: `YUKTI27-RECEIPT-${regId}.pdf`, base64: btoa(binary) })
  }

  let claimed = false
  let passAlready = false
  if (wants.pass) {
    const claim = await claimPassSend(regId, email || (pass && pass.email) || '', token)
    if (!claim || claim.sent !== true) {
      // The pass went out once already. A receipt ticked at the same time still
      // goes: refusing both would block a receipt the delegate has never had.
      passAlready = true
      const withoutPass = files.filter((f) => !/PASS/i.test(f.filename))
      files.length = 0
      files.push(...withoutPass)
      if (!wants.receipt || files.length === 0) return { sent: false, already: true, reason: 'already_sent' }
    } else {
      claimed = true
    }
  }

  const res = await fetch(PASS_MAIL, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ reg_id: regId, files, kind: wants.receipt && !wants.pass ? 'receipt' : 'mixed' }),
  })
  const body = await res.json().catch(() => ({}))
  if (!(res.ok && body && body.sent === true)) {
    if (claimed) {
      try {
        await releasePassSend(regId, token)
      } catch {
        /* the operator can retry */
      }
    }
    return { sent: false, reason: (body && body.error) || `http_${res.status}` }
  }
  return { sent: true, to: body.to || email || '', count: files.length, passAlready }
}

/**
 * Verify-then-send in one press, waiting for the mail to leave. Kept for callers
 * that want the finished answer rather than the immediate one.
 */
export async function sendPass(regId, token, email) {
  const started = await startPassSend(regId, token, email)
  return started.done ? started.done : started
}
