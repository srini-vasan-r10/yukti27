/**
 * YUKTI '27 — the gate desk's two calls.
 *
 * A volunteer scans a pass QR, the page reads the docket behind the code, then
 * records allow or deny. Both calls run through the database functions, so the
 * volunteer on the row is the login that made the call, and the one-entry-per-
 * day rule is enforced by the unique index rather than by this page.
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
    detail = body.error_description || body.message || body.msg || body.error || body.hint || ''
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
  if (!res.ok) throw new Error(await failMessage(res, `Could not run ${fn}`))
  return res.json()
}

/**
 * What a pass QR carries is https://www.yuktitsm.com/p/YKT-XXXXXX. The same
 * code may also arrive bare, or as the link from the pass mail, so all of them
 * are reduced to the code here and again in the database.
 */
export function normalizePassCode(raw) {
  let text = String(raw || '').trim()
  if (!text) return ''
  text = text.replace(/[?#].*$/, '').replace(/\/+$/, '')
  const marker = text.toLowerCase().lastIndexOf('/p/')
  if (marker !== -1) text = text.slice(marker + 3)
  return text.trim().toUpperCase()
}

/** Everything about the docket behind a code, plus today's entry if any. */
export async function deskLookup(code, token) {
  const clean = normalizePassCode(code)
  if (!clean) return null
  return rpc('desk_lookup_pass', { p_code: clean }, token)
}

/** Records the decision. Throws with the database's own words when it refuses. */
export async function recordEntry({ code, decision, reason, note, who, scanned }, token) {
  return rpc(
    'record_gate_entry',
    {
      p_code: normalizePassCode(code) || null,
      p_decision: decision,
      p_reason: decision === 'deny' ? reason || null : null,
      p_note: note || null,
      p_name: who?.name || null,
      p_regno: who?.regno || null,
      p_scanned: scanned || null,
    },
    token,
  )
}

export const DENY_REASONS = [
  { id: 'wrong_code', label: 'Wrong code', hint: 'The QR is not a YUKTI pass, or it will not read.' },
  { id: 'unpaid', label: 'Not paid', hint: 'The docket is still waiting for its payment to be checked.' },
  { id: 'not_a_delegate', label: 'Not a delegate', hint: 'No docket carries this code.' },
  { id: 'other', label: 'Other', hint: 'Anything else. Say what in the note.' },
]

export const reasonLabel = (id) => (DENY_REASONS.find((r) => r.id === id)?.label || id || '')

/** Which fest day a date is, for the label above the entry count. */
export function dayLabel(iso) {
  if (!iso) return ''
  const key = String(iso).slice(0, 10)
  const days = { '2027-01-28': 'Day 1', '2027-01-29': 'Day 2', '2027-01-30': 'Day 3' }
  if (days[key]) return days[key]
  const d = new Date(`${key}T00:00:00`)
  if (Number.isNaN(d.getTime())) return key
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
