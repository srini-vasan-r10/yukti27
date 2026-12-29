/**
 * When a team's name can still be changed.
 *
 * The owner's rule: editable until 23:59 on the night before that team's first
 * event day, then locked. "First event day" is the earliest event date among
 * the arenas on the docket, because a team whose first arena runs on the 28th
 * must be settled before the 28th, whatever else they entered. When no arena
 * carries a date yet, the fest's own first day stands in, so the window can
 * never be accidentally open forever.
 *
 * The server enforces the same rule in set_team_name(); this only decides what
 * the delegate is offered.
 */
import { EDITION_DEFAULTS } from './editionStore'
import { eventById } from './registrationEvents'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** { day: 'YYYY-MM-DD', locksAt: epoch ms } for a docket's arenas. */
export function teamNameWindow(items) {
  const dates = (Array.isArray(items) ? items : [])
    .map((item) => {
      const event = eventById(item && item.event_id)
      return event && event.scheduleMeta ? event.scheduleMeta.date : null
    })
    .filter(Boolean)
    .sort()
  const day = dates[0] || EDITION_DEFAULTS.start_date
  // 00:00 IST on the event day, one second earlier is the last open moment.
  const locksAt = new Date(`${day}T00:00:00+05:30`).getTime() - 1000
  return { day, locksAt }
}

export function isTeamNameOpen(items, now = Date.now()) {
  return now < teamNameWindow(items).locksAt
}

/** '2027-01-28' -> '28 Jan 2027'. */
export function formatDay(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || ''))
  if (!m) return String(day || '')
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}
