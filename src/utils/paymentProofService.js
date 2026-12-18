/**
 * YUKTI '27 — UPI payment proof.
 *
 * A delegate who pays by UPI sends a screenshot and the UTR. Nothing here
 * confirms a payment: the docket goes to "Payment Submitted" and stays there
 * until a committee member opens the proof in the console and verifies it.
 *
 * Where the screenshot lives is one function: uploadProof(). It writes to
 * Supabase storage today; when the Drive service account arrives, that function
 * points at Drive and nothing else changes.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

const REST = `${SUPABASE_URL}/rest/v1`
const STORAGE = `${SUPABASE_URL}/storage/v1`

/** The single switch for the screenshot's destination. */
const PROOF_STORAGE_TARGET = 'supabase' // 'supabase' | 'drive'

export const PROOF_MAX_BYTES = 5 * 1024 * 1024
export const PROOF_ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
export const PROOF_ACCEPT_ATTR = 'image/png,image/jpeg,image/webp,application/pdf'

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

/* ── runtime config ─────────────────────────────────────────── */

/** One named value from site_config, or '' when it is missing. */
export async function readSiteValue(key, token) {
  try {
    const res = await fetch(`${REST}/rpc/get_config`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ config_key: key }),
    })
    if (!res.ok) return ''
    const value = await res.json()
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}

/** The committee's UPI handle. Empty means UPI is not switched on yet. */
export const readUpiHandle = () => readSiteValue('upi_id')

/* ── the code the delegate types back ───────────────────────── */

export async function ensurePaymentCode(regId, token) {
  const res = await fetch(`${REST}/rpc/ensure_payment_code`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_reg_id: regId }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not issue the payment code'))
  const code = await res.json()
  return String(code || '')
}

/* ── the UPI intent ─────────────────────────────────────────── */

/**
 * The deep link a phone opens straight into a UPI app, with the amount and the
 * delegate's docket number already in the note, so the payment lands in the
 * committee's UPI statement against that docket. Nothing is charged by the link
 * itself: the delegate confirms inside their own app.
 *
 * The docket rides in two fields. tn is the plain note, which most apps keep.
 * tr is the merchant transaction reference, the field NPCI lists for merchant
 * collections, and the one most likely to survive to the payee's side; some
 * apps (PhonePe among them) drop tn on a merchant QR but still carry tr.
 */
export function buildUpiUri({ vpa, amount, note, payee = 'YUKTI 27 TSM' }) {
  const params = new URLSearchParams({
    pa: vpa,
    pn: payee,
    am: Number(amount).toFixed(2),
    cu: 'INR',
    tn: note,
    tr: note,
  })
  // URLSearchParams writes a space as "+", which a strict UPI parser reads as a
  // literal plus, so the payee would render as "YUKTI+27+TSM". Spaces go as %20.
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`
}

/* ── where the screenshot goes ──────────────────────────────── */

const extensionFor = (file) => {
  const byType = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  }
  if (byType[file.type]) return byType[file.type]
  const name = String(file.name || '')
  const dot = name.lastIndexOf('.')
  return dot > -1 ? name.slice(dot + 1).toLowerCase() : 'jpg'
}

/** One function owns the destination, so Drive is a change here and nowhere else. */
export async function uploadProof({ file, regId, email, token }) {
  if (!file) throw new Error('Attach the payment screenshot first.')
  if (file.size > PROOF_MAX_BYTES) {
    throw new Error('That file is larger than 5 MB. Send a smaller screenshot.')
  }
  if (!PROOF_ACCEPTED.includes(file.type)) {
    throw new Error('Send a PNG, JPG, WEBP or PDF file.')
  }

  const drive = null // the console forwards to Drive on verify; see forwardProofToDrive
  if (drive) {
    const base64 = await fileToBase64(file)
    const out = await postToGoogle(drive, {
      kind: 'file',
      filename: `${regId}.${extensionFor(file)}`,
      mime: file.type,
      code: regId,
      email,
      content: base64,
    })
    if (!out.ok) throw new Error(out.message || 'The Drive upload did not go through.')
    return out.path || out.link || `gdrive:${regId}`
  }
  if (PROOF_STORAGE_TARGET === 'drive') {
    // Wired when the committee hands over the Google service account. The
    // caller passes the same arguments, so the switch is one line above.
    throw new Error('Drive upload is not switched on yet.')
  }

  const folder = String(email || '').trim().toLowerCase()
  if (!folder) throw new Error('Sign in again before sending the payment.')
  const path = `${folder}/${regId}-${Date.now()}.${extensionFor(file)}`

  const res = await fetch(`${STORAGE}/object/payment-proofs/${encodeURI(path)}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type,
      'x-upsert': 'false',
    },
    body: file,
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not upload the screenshot'))
  return path
}

/** Ties the uploaded screenshot and the UTR to the delegate's own docket. */
export async function attachProof({ regId, path, utr, token }) {
  const res = await fetch(`${REST}/rpc/attach_payment_proof`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_reg_id: regId, p_path: path, p_utr: utr }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not attach the payment proof'))
  return res.json()
}

/** A short-lived link to the screenshot, for a committee member's eyes only. */
export async function proofSignedUrl(path, token) {
  if (!path) return ''
  const res = await fetch(`${STORAGE}/object/sign/payment-proofs/${encodeURI(path)}`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ expiresIn: 900 }),
  })
  if (!res.ok) return ''
  const body = await res.json().catch(() => null)
  const signed = body?.signedURL || body?.signedUrl || ''
  return signed ? `${STORAGE}${signed.startsWith('/') ? '' : '/'}${signed}` : ''
}

/* ── the console side ───────────────────────────────────────── */

/** A human marks the money received. A volunteer, the treasurer or the super admin can. */
export async function verifyPaymentRpc(regId, token, note, name, regno) {
  const res = await fetch(`${REST}/rpc/verify_payment`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      p_reg_id: regId,
      p_note: note || null,
      p_name: name || null,
      p_regno: regno || null,
    }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not verify the payment'))
  const result = await res.json()
  // The screenshot is deleted through the Storage API: Postgres refuses a
  // direct delete on storage.objects. A failed delete must not undo a verify.
  const path = result && result.proof_path
  if (path) {
    try {
      await fetch(`${STORAGE}/object/payment-proofs/${encodeURI(path)}`, {
        method: 'DELETE',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      })
    } catch {
      /* the row is verified; the file can be swept later */
    }
  }
  return result
}

/* ── the Google side: Drive folder and the payments sheet ───── */

const fileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(new Error('Could not read that file.'))
    reader.readAsDataURL(file)
  })

/** The one Google Apps Script deployment, when the committee has set it up. */
async function googleWebhook(token) {
  const url = (await readSiteValue('google_webhook_url')).trim()
  const key = (await readSiteValue('google_webhook_key', token)).trim()
  if (!url || !key) return null
  return { url, key }
}

async function postToGoogle(webhook, payload) {
  try {
    // text/plain, never application/json: Apps Script does not answer the
    // preflight that application/json triggers. It always answers HTTP 200,
    // so success is ok:true in the body.
    const res = await fetch(webhook.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, secret: webhook.key }),
    })
    const body = await res.json().catch(() => ({}))
    if (body && body.ok === true) return body
    return { ok: false, message: body && (body.error || body.message) ? body.error || body.message : `Google answered ${res.status}` }
  } catch {
    return { ok: false, message: 'Could not reach the Google script.' }
  }
}

/**
 * The sheet row: one row per docket, updated on every verify and every send,
 * never appended twice. The script finds the row by the code in column A.
 */
export async function recordPayment(row, token) {
  const webhook = await googleWebhook(token)
  if (!webhook) return { ok: false, reason: 'no_google_webhook' }
  // Keys match the sheet's header row; the script ignores case and punctuation.
  return postToGoogle(webhook, {
    kind: 'row',
    row: {
      code: row.code || '',
      'delegate name': row.name || '',
      email: row.email || '',
      phone: row.phone || '',
      college: row.college || '',
      team: row.team_name || '',
      arenas: row.arenas || '',
      participants: Number(row.participants) || 1,
      amount: Number(row.amount) || 0,
      method: row.method || '',
      UTR: row.utr || '',
      'received at': row.payment_proof_uploaded_at || '',
      'paid to': row.paid_to_handle || '',
      'member name': row.paid_to_member || '',
      status: row.status || '',
      'verified by': row.verified_by || '',
      'verified at': row.verified_at || '',
      'pass sent at': row.pass_sent_at || '',
    },
  })
}

/**
 * The console sends the stored screenshot to Drive before it verifies, so the
 * file lands in the committee's Drive without the delegate's browser ever
 * holding the Drive secret.
 */
export async function forwardProofToDrive({ path, token, folder, filename, mime }) {
  if (!path) return { ok: false, reason: 'no_path' }
  const webhook = await googleWebhook(token)
  if (!webhook) return { ok: false, reason: 'no_google_webhook' }
  const signed = await proofSignedUrl(path, token)
  if (!signed) return { ok: false, reason: 'no_signed_url' }
  const blob = await (await fetch(signed)).blob()
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || '').slice(String(reader.result || '').indexOf(',') + 1))
    reader.onerror = () => reject(new Error('Could not read the screenshot.'))
    reader.readAsDataURL(blob)
  })
  return postToGoogle(webhook, {
    kind: 'file',
    folder: folder || 'YUKTI 27 Payment Proofs',
    filename: filename || path.split('/').pop(),
    mime: mime || blob.type || 'image/jpeg',
    base64,
  })
}

/** The instalments on a docket, with paid, balance and the cap in one call. */
export async function fetchDocketPayments({ regId, token }) {
  const res = await fetch(`${REST}/rpc/docket_payments`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_reg_id: regId }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not read the payments on this docket'))
  return res.json()
}

/**
 * One instalment: its own amount, its own proof, its own approval.
 *
 * A docket above the UPI cap is paid in several of these, and the pass is
 * issued only when the last one is verified.
 */
export async function submitInstalment({ regId, amount, path, utr, token, note }) {
  const res = await fetch(`${REST}/rpc/submit_instalment`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_reg_id: regId, p_amount: amount, p_utr: utr, p_proof_path: path, p_note: note || null }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not send this payment'))
  return res.json()
}

/** Every instalment row, for the console's money maths. */
export async function fetchPayments(token) {
  const res = await fetch(`${REST}/payments?select=reg_id,amount,status,utr,submitted_at,verified_at,reject_reason`, {
    headers: authHeaders(token),
  })
  if (!res.ok) return []
  const rows = await res.json().catch(() => [])
  return Array.isArray(rows) ? rows : []
}
