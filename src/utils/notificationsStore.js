/**
 * YUKTI — the bell.
 *
 * Notifications are rows now, posted from the console, so the committee can
 * announce something without a deploy. The shipped JSON stays as the fallback
 * for a project whose table is still empty, so the bell is never blank.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'
import { isNewYearShowing, NEW_YEAR_NOTICE } from './newYear'

/**
 * A few notifications must read plainly: they are the sentences that tell
 * people what is actually happening. A row can say so
 * itself with plain = true; these ids do it for the shipped ones.
 */
const PLAIN_IDS = new Set(['notif-hackathon-announced', 'notif-mxxbdaij'])
const ANNOUNCEMENT_IDS = new Set(['notif-hackathon-announced', 'notif-mxxbdaij'])

export const isPlainNotification = (row) =>
  Boolean(row && row.plain) || PLAIN_IDS.has(String((row && row.id) || ''))

/** The deliberate announcement: its own card, plain words, and a link that never stops scrambling. */
export const isAnnouncementNotification = (row) =>
  Boolean(row && row.announcement) || ANNOUNCEMENT_IDS.has(String((row && row.id) || ''))

/**
 * A row can carry a window (starts_at / ends_at, from the table; startsAt /
 * endsAt in the shipped JSON). The database already hides a row outside its
 * window through the read policy, so this is the belt to that braces: the bell
 * must never show a notice before its minute, whichever source it came from.
 */
const inWindow = (row, now = Date.now()) => {
  const from = row.starts_at || row.startsAt
  const until = row.ends_at || row.endsAt
  if (from && new Date(from).getTime() > now) return false
  if (until && new Date(until).getTime() <= now) return false
  return true
}

export async function loadNotifications() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/notifications?select=*&published=eq.true&order=sort_order.asc`,
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
    )
    if (res.ok) {
      const rows = await res.json()
      if (Array.isArray(rows) && rows.length > 0) {
        return rows.filter((row) => inWindow(row)).map((row) => ({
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
    return Array.isArray(data) ? data.filter((row) => inWindow(row)) : []
  } catch {
    return []
  }
}

/**
 * The bell, for the page that draws it.
 *
 * The same list as above, plus the New Year row while its window is open (and
 * while it is being previewed on a laptop): the card and the notice go up and
 * come down together, and neither needs a deploy or a post in the entry desk at
 * midnight. The live notice card reads the plain list above, so a seasonal row
 * never arrives as a corner pop-up.
 */
export async function loadBellNotifications() {
  const rows = await loadNotifications()
  return isNewYearShowing() ? [NEW_YEAR_NOTICE, ...rows] : rows
}
