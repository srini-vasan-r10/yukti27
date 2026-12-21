/**
 * YUKTI — the bell.
 *
 * Notifications are rows now, posted from the console, so the committee can
 * announce something without a deploy. The shipped JSON stays as the fallback
 * for a project whose table is still empty, so the bell is never blank.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

/**
 * A few notifications must read plainly, with no glitch on them at all: they are
 * the sentences that tell people what is actually happening. A row can say so
 * itself with plain = true; these ids do it for the shipped ones.
 */
const PLAIN_IDS = new Set(['notif-hackathon-announced', 'notif-mxxbdaij'])
const ANNOUNCEMENT_IDS = new Set(['notif-hackathon-announced', 'notif-mxxbdaij'])

export const isPlainNotification = (row) =>
  Boolean(row && row.plain) || PLAIN_IDS.has(String((row && row.id) || ''))

/** The deliberate announcement: its own card, plain words, and a link that never stops scrambling. */
export const isAnnouncementNotification = (row) =>
  Boolean(row && row.announcement) || ANNOUNCEMENT_IDS.has(String((row && row.id) || ''))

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
          plain: Boolean(row.plain),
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
