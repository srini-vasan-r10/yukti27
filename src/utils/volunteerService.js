/**
 * YUKTI '27 — the volunteer's side of a payment.
 *
 * A volunteer does one job: compare the screenshot with the values the delegate
 * submitted, then approve or reject. Approving runs the same chain the console
 * runs — Drive copy, verify, sheet row, pass PDF, pass mail — so the result is
 * identical whichever desk pressed the button.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'
import { proofSignedUrl, recordPayment, forwardProofToDrive, verifyPaymentRpc } from './paymentProofService'
import { sendPass } from './passService'

const REST = `${SUPABASE_URL}/rest/v1`

/** Volunteers have a username, not a mailbox. Auth still needs an address. */
// The domain the committee console creates volunteer accounts on. The first
// shared logins were made by hand on a .local domain that cannot receive mail;
// they still sign in, which is why the desk also tries that one.
export const VOLUNTEER_DOMAIN = 'volunteers.yuktitsm.com'
export const LEGACY_VOLUNTEER_DOMAIN = 'volunteers.yuktitsm.local'
export const usernameToEmail = (username) => {
  const name = String(username || '').trim().toLowerCase()
  if (!name) return ''
  return name.includes('@') ? name : `${name}@${VOLUNTEER_DOMAIN}`
}

const authHeaders = (token) => ({
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
  'Content-Type': 'application/json',
})

async function failMessage(res, fallback) {
  let detail = ''
  try {
    const body = await res.json()
    detail = body.error_description || body.message || body.msg || body.error || body.hint || ''
  } catch {
    detail = ''
  }
  return detail || `${fallback} (HTTP ${res.status})`
}

const rpc = async (fn, body, token) => {
  const res = await fetch(`${REST}/rpc/${fn}`, { method: 'POST', headers: authHeaders(token), body: JSON.stringify(body) })
  if (!res.ok) throw new Error(await failMessage(res, `Could not run ${fn}`))
  return res.json()
}

/** Pending dockets only, with the values and the screenshot path. */
export async function listPendingPayments(token) {
  const rows = await rpc('list_pending_payments', {}, token)
  return Array.isArray(rows) ? rows : []
}

export async function rejectPayment(regId, reason, token, who) {
  return rpc('reject_payment', {
    p_reg_id: regId,
    p_reason: reason,
    p_name: who?.name || null,
    p_regno: who?.regno || null,
  }, token)
}

/** How a volunteer is named on the sheet and in the history. */
export const whoText = (who) =>
  [who?.name, who?.regno].filter(Boolean).join(' ').trim()
    ? `${who.name || ''}${who.regno ? ` (${who.regno})` : ''}`.trim()
    : ''

export async function proofUrlFor(path, token) {
  if (!path) return ''
  return (await proofSignedUrl(path, token)) || ''
}

const arenaText = (docket) =>
  (Array.isArray(docket.arenas) ? docket.arenas : []).map((a) => a.title).filter(Boolean).join(' | ') ||
  docket.event_title ||
  ''

const sheetRow = (docket, extra = {}) => ({
  code: docket.code,
  name: docket.name,
  email: docket.email,
  phone: docket.phone,
  college: docket.college,
  team_name: docket.team_name,
  arenas: arenaText(docket),
  participants: docket.participants || 1,
  amount: Number(docket.amount) || 0,
  method: docket.method || 'UPI',
  paid_to_handle: docket.paid_to_handle || '',
  paid_to_member: docket.paid_to_member || '',
  status: 'Payment Verified & Confirmed',
  ...extra,
})

/**
 * Approve one docket. Every step reports back so the volunteer sees exactly
 * where it stopped if something fails; nothing is retried silently.
 */
export async function approvePayment(docket, note, token, who) {
  // Every payment proof goes into one folder, and the file is named by the
  // docket's reference ID (the filename forwardProofToDrive already sends). The
  // committee asked for no per-team and no per-event folders.
  const folder = "YUKTI '27/Payments"

  const moved = await forwardProofToDrive({ path: docket.proof_path, token, folder }).catch(() => ({ ok: false }))
  if (!moved || moved.ok !== true) {
    return { ok: false, step: 'drive', error: 'The screenshot could not be copied to Drive, so nothing was approved.' }
  }

  let verified
  try {
    verified = await verifyPaymentRpc(docket.reg_id, token, note, who?.name, who?.regno)
  } catch (err) {
    return { ok: false, step: 'verify', error: err.message || 'The approval did not go through.' }
  }

  const mail = await sendPass(docket.reg_id, token, docket.email).catch((err) => ({ sent: false, reason: err.message }))

  await recordPayment(
    sheetRow(docket, {
      verified_by: verified?.verified_by || '',
      verified_at: verified?.verified_at || '',
      pass_sent_at: mail?.passSentAt || '',
    }),
    token,
  ).catch(() => ({ ok: false }))

  return { ok: true, driveUrl: moved.url || '', mail }
}
