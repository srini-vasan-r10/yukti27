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
export async function readSiteValue(key) {
  try {
    const res = await fetch(`${REST}/rpc/get_config`, {
      method: 'POST',
      headers: authHeaders(null),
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
 * docket code already in the note. Nothing is charged by the link itself: the
 * delegate confirms inside their own app.
 */
export function buildUpiUri({ vpa, amount, code, payee = 'Srinivasan' }) {
  const params = new URLSearchParams({
    pa: vpa,
    pn: payee,
    am: Number(amount).toFixed(2),
    cu: 'INR',
    tn: code,
  })
  return `upi://pay?${params.toString()}`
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

  const drive = await googleWebhook()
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

/** A human marks the money received. Only the treasurer and super admin can. */
export async function verifyPaymentRpc(regId, token) {
  const res = await fetch(`${REST}/rpc/verify_payment`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_reg_id: regId }),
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
async function googleWebhook() {
  const url = (await readSiteValue('google_webhook_url')).trim()
  const key = (await readSiteValue('google_webhook_key')).trim()
  if (!url || !key) return null
  return { url, key }
}

async function postToGoogle(webhook, payload) {
  try {
    // text/plain keeps Apps Script from answering a CORS preflight.
    const res = await fetch(webhook.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, key: webhook.key, sheet_id: await readSiteValue('payments_sheet_id') }),
    })
    if (!res.ok) return { ok: false, message: `Google answered ${res.status}` }
    const body = await res.json().catch(() => ({}))
    return { ok: body.ok !== false, ...body }
  } catch {
    return { ok: false, message: 'Could not reach the Google script.' }
  }
}

/**
 * The sheet row: one row per docket, updated on every verify and every send,
 * never appended twice. The script finds the row by the code in column A.
 */
export async function recordPayment(row) {
  const webhook = await googleWebhook()
  if (!webhook) return { ok: false, reason: 'no_google_webhook' }
  return postToGoogle(webhook, {
    kind: 'registration',
    row: [
      row.code || '',
      row.name || '',
      row.email || '',
      row.phone || '',
      row.college || '',
      row.team_name || '',
      row.arenas || '',
      Number(row.participants) || 1,
      Number(row.amount) || 0,
      row.method || '',
      row.utr || '',
      row.status || '',
      row.verified_by || '',
      row.verified_at || '',
      row.pass_sent_at || '',
    ],
  })
}
