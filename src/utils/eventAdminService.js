/**
 * YUKTI '27 — the console side of the event editor.
 *
 * A save writes the field to the database and logs the value it replaced, so a
 * wrong fee can be traced to a person and put back.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'
import { applyOverrides } from './eventsStore'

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

export async function saveEvent(eventId, fields, token) {
  const res = await fetch(`${REST}/rpc/save_event_override`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_event_id: eventId, p_fields: fields }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not save the event'))
  return res.json()
}

export async function eventChanges(token, eventId) {
  const res = await fetch(`${REST}/rpc/event_changes`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_event_id: eventId || null, p_limit: 80 }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not read the change history'))
  const rows = await res.json()
  return Array.isArray(rows) ? rows : []
}

export async function refreshEvents(token) {
  const res = await fetch(`${REST}/event_overrides?select=*`, { headers: authHeaders(token) })
  if (!res.ok) return []
  const rows = await res.json()
  applyOverrides(rows)
  return rows
}

/* ── the event list itself, one row per track ──────────────── */
export async function saveEventRow(fields, token) {
  const res = await fetch(`${REST}/rpc/save_event`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p: fields }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not save the event'))
  return res.json()
}

/**
 * Open or close one arena's entry. A closed arena stays on the site, listed and
 * explained, but it cannot be ticked in the registration picker and never
 * becomes a docket line, so it cannot be paid for.
 */
export async function setEventEntryOpen(eventId, entryOpen, by, token) {
  const res = await fetch(`${REST}/rpc/set_event_entry_open`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_event_id: eventId, p_entry_open: entryOpen, p_by: by }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not change the entry switch'))
  return res.json()
}

export async function setEventArchived(eventId, archived, by, token) {
  const res = await fetch(`${REST}/rpc/set_event_archived`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_event_id: eventId, p_archived: archived, p_by: by }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not archive the event'))
  return res.json()
}

export async function copyEditionEvents(from, to, by, token) {
  const res = await fetch(`${REST}/rpc/copy_edition_events`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ p_from: Number(from), p_to: Number(to), p_by: by }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not copy the event list'))
  return res.json()
}
