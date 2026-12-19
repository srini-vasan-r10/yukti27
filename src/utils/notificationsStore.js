/**
 * YUKTI — the bell.
 *
 * Notifications are rows now, posted from the console, so the committee can
 * announce something without a deploy. The shipped JSON stays as the fallback
 * for a project whose table is still empty, so the bell is never blank.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

export async function loadNotifications() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/notifications?select=*&published=eq.true&order=sort_order.asc`,
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
    )
    if (res.ok) {
      const rows = await res.json()
      if (Array.isArray(rows) && rows.length > 0) {
        return rows.map((row) => ({
          id: row.id,
          title: row.title,
          message: row.message,
          time: row.date_label,
          type: row.type,
          links: Array.isArray(row.links) ? row.links : [],
          highlight: Boolean(row.highlight),
        }))
      }
    }
  } catch {
    /* fall through to the shipped file */
  }
  try {
    const res = await fetch('/notifications.json')
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}
