/**
 * YUKTI '27 — the two console actions that leave a mark.
 *
 * A void changes a docket, and an export takes data off the site. Both go
 * through a database function that checks the caller's role itself, writes the
 * audit line, and refuses anything else. The page never decides on its own who
 * may do this: it only decides which buttons to show.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

const REST = `${SUPABASE_URL}/rest/v1`

const headers = (token) => ({
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
  'Content-Type': 'application/json',
})

async function rpc(fn, body, token) {
  const res = await fetch(`${REST}/rpc/${fn}`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let detail = ''
    try {
      const payload = await res.json()
      detail = payload.message || payload.error || payload.hint || ''
    } catch {
      detail = ''
    }
    throw new Error(detail || `Could not run ${fn} (HTTP ${res.status})`)
  }
  return res.json()
}

/** Voids one docket. The database refuses this to anyone but the two roles. */
export const voidDocket = (regId, reason, actorName, token) =>
  rpc('void_docket', {
    p_reg_id: regId,
    p_reason: reason,
    p_actor_name: actorName || null,
  }, token)

/**
 * Fills in a docket's own details (college, team, level/stream/course, contact).
 * Never money, never status: the database refuses anything else and writes the
 * before and after into the audit trail.
 */
export const updateDocketDetails = (regId, fields, actorName, token) =>
  rpc('console_update_docket', {
    p_reg_id: regId,
    p: fields || {},
    p_actor_name: actorName || null,
  }, token)

/** Records that a CSV left the building: who, which file, how many rows. */
export const logExport = (kind, rows, detail, actorName, token) =>
  rpc('log_console_export', {
    p_kind: kind,
    p_rows: rows,
    p_detail: detail || {},
    p_actor_name: actorName || null,
  }, token)

/** The last console actions, newest first. Row level security filters the rest. */
export async function fetchConsoleAudit(token, limit = 60) {
  const res = await fetch(
    `${REST}/console_audit?select=at,actor_email,actor_name,actor_role,action,target,detail&order=at.desc&limit=${Number(limit) || 60}`,
    { headers: headers(token) },
  )
  if (!res.ok) return []
  const rows = await res.json()
  return Array.isArray(rows) ? rows : []
}
