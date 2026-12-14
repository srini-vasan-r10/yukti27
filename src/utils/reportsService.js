/**
 * YUKTI '27 — the two committee reports.
 *
 * Audit: who approved or rejected what, by name and register number, because
 * the volunteer logins are shared between shifts.
 * Finance: how much has come in, how much is pending, split by arena, handle
 * and day.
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

export async function auditSummary(fromIso, toIso, token) {
  const res = await fetch(`${REST}/rpc/audit_summary`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_from: fromIso, p_to: toIso }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not load the audit'))
  const data = await res.json()
  return { people: data?.people || [], recent: data?.recent || [] }
}

export async function financeSummary(token) {
  const res = await fetch(`${REST}/rpc/finance_summary`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not load the money view'))
  return res.json()
}

/** When each console account was made and when it last signed in. Super admin only. */
export async function accountActivity(token) {
  const res = await fetch(`${REST}/rpc/account_activity`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not load the sign-in history'))
  const rows = await res.json()
  return Array.isArray(rows) ? rows : []
}
