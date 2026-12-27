/**
 * YUKTI '27 — an arena's day, time and venue, as data.
 *
 * The entry desk writes these rows; the winners deck and the delegate results
 * page read them through resultsStore, which lays them over public/results.json.
 * A save is live on the next pull, with no commit and no deploy.
 *
 * Only the super admin can write: the table's policy asks for is_super_admin(),
 * and the entry desk only opens for that account.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

export const EDITION = 29

const authHeaders = (token) => ({
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
  'Content-Type': 'application/json',
})

/** Every row the entry desk has written, so the form can show what is set. */
export async function loadScheduleRows() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/event_schedule?select=event_id,day,start_time,venue,updated_by,updated_at&edition_number=eq.${EDITION}`,
      { headers: authHeaders(), cache: 'no-store' },
    )
    if (!res.ok) return []
    const rows = await res.json()
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

/**
 * Write one arena's day, time and venue.
 *
 * A blank day clears the override, so the page falls back to the file's date.
 * A blank time or venue is saved as blank on purpose: an emptied venue must read
 * empty, not come back from the file after the committee cleared it.
 */
export async function saveScheduleRow(session, { eventId, day, time, venue }) {
  const token = session?.access_token
  if (!token) throw new Error('Sign in again: this browser has no session.')
  const body = [
    {
      event_id: eventId,
      edition_number: EDITION,
      day: day ? String(day).slice(0, 10) : null,
      start_time: String(time ?? ''),
      venue: String(venue ?? ''),
      updated_by: session?.user?.email || session?.email || '',
      updated_at: new Date().toISOString(),
    },
  ]
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/event_schedule?on_conflict=event_id,edition_number`,
    {
      method: 'POST',
      headers: { ...authHeaders(token), Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(body),
    },
  )
  if (!res.ok) {
    const detail = await res.json().catch(() => null)
    throw new Error(
      (detail && (detail.message || detail.hint || detail.details)) || `Could not save (HTTP ${res.status})`,
    )
  }
}
