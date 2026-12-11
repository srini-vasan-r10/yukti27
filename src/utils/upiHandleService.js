/**
 * YUKTI '27 — the pool of UPI handles.
 *
 * Each handle carries a cap for a rolling 24 hours: 15 payments and Rs 80,000 by
 * default. The database decides which handle a delegate is given and keeps
 * filling one until it is full, so nothing switches early. The committee edits
 * the pool from the console; nothing here is hard-coded.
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

/** Every handle with its count and total for the last 24 hours. */
export async function handleUsage(token) {
  const rows = await rpc('upi_handle_usage', {}, token)
  return Array.isArray(rows) ? rows : []
}

export async function createHandle(row, token) {
  const res = await fetch(`${REST}/upi_handles`, {
    method: 'POST',
    headers: { ...authHeaders(token), Prefer: 'return=representation' },
    body: JSON.stringify([row]),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not add the handle'))
  return (await res.json())[0]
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

export async function deleteHandle(id, token) {
  const res = await fetch(`${REST}/upi_handles?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not remove the handle'))
}
