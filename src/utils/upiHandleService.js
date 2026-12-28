/**
 * YUKTI '27 — the collection handles, rotated in a fixed order.
 *
 * The money does not all land in one account. There are four slots in the
 * hierarchy the committee set (Kishore, Manikandan, Srinivasan, YUKTI), and the
 * database hands new dockets to the slot the rotation stands on: a handle takes
 * 15 dockets or ₹1,00,000, whichever comes first, and then the next slot that
 * can take money takes over. A handle nobody has proved with a real payment is
 * never used, which is why a slot carries "verified" beside "on".
 *
 * The delegate's page asks the database where to pay; the console reads the
 * slots and the per-account report. Nothing here decides the rotation.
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

/**
 * The four slots in order, each with what it has taken this round and in total,
 * and which slot the rotation is standing on. Treasurer, joint treasurer and
 * super admin only.
 */
export async function collectionHandles(token) {
  const payload = await rpc('collection_handles', {}, token)
  return payload && Array.isArray(payload.slots) ? payload : { slots: [], usable_count: 0, missing_handles: [] }
}

/** The same slots plus every docket against each handle, for the report. */
export async function collectionReport(token) {
  const payload = await rpc('collection_report', {}, token)
  return payload && Array.isArray(payload.slots)
    ? { ...payload, dockets: Array.isArray(payload.dockets) ? payload.dockets : [] }
    : { slots: [], dockets: [], usable_count: 0, missing_handles: [] }
}

/** Put the rotation on one slot by hand, and start that slot's count again. */
export const setCurrentHandle = (id, token) =>
  rpc('set_current_collection_handle', { p_id: id }, token)

/** One slot's editable fields. */
export async function saveHandle(id, patch, token) {
  const res = await fetch(`${REST}/upi_handles?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { ...authHeaders(token), Prefer: 'return=representation' },
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not save the handle'))
  return (await res.json())[0]
}
