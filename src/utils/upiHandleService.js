/**
 * YUKTI '27 — the one collection QR.
 *
 * There is a single bank-issued handle (20261214000042-qrp@cbin) and it takes
 * unlimited payments, so there is nothing to pool, cap or rotate. The delegate's
 * page asks the database where to pay; the console shows the same handle and
 * whether it is switched on.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

const REST = `${SUPABASE_URL}/rest/v1`

const authHeaders = (token) => ({
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
  'Content-Type': 'application/json',
})

async function failMessage(res, fallback) {
  let detail = ''
  try {
    const body = await res.json()
    detail = body.message || body.error_description || body.msg || body.error || body.hint || ''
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

/** Which handle this docket pays into. Idempotent: a docket keeps its handle. */
export const claimHandle = (regId, token) => rpc('claim_upi_handle', { p_reg_id: regId }, token)

/** The collection handle and whether it is active. Treasurer and super admin only. */
export async function collectionHandle(token) {
  const row = await rpc('collection_upi_handle', {}, token)
  return row && row.handle ? row : null
}

export async function saveHandle(id, patch, token) {
  const res = await fetch(`${REST}/upi_handles?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { ...authHeaders(token), Prefer: 'return=representation' },
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not save the handle'))
  return (await res.json())[0]
}
