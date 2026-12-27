/**
 * Fest mode — the home page's live board, 28 to 30 January 2027.
 *
 * The board is the only part of the home page that changes with the calendar
 * rather than with a deploy: while the fest runs it shows what is on now, what
 * is next and every result the committee has posted, then it takes itself off
 * the page again. Before the window and after it, nothing renders at all.
 *
 * Every boundary carries an explicit +05:30 offset, so a visitor's own
 * timezone cannot move the day the board thinks it is.
 *
 * Nothing here invents a time or a winner: the schedule comes from
 * public/results.json (date and start time per event) and the results come
 * from the same store the results pages read.
 */
import { FEST_MODE_ENABLED } from './featureFlags'

const IST_MS = 5.5 * 60 * 60 * 1000

/** The three fest days, in order. Day 1 is index 0. */
export const FEST_DAYS = ['2027-01-28', '2027-01-29', '2027-01-30']

const WINDOW_START = Date.parse('2027-01-28T00:00:00+05:30')
const WINDOW_END = Date.parse('2027-01-31T00:00:00+05:30')

/** True while the fest is actually running. */
export function festRunning(now = Date.now()) {
  return now >= WINDOW_START && now < WINDOW_END
}

/** The IST calendar day a moment falls on, as 'YYYY-MM-DD'. */
export function istDayIso(now = Date.now()) {
  return new Date(now + IST_MS).toISOString().slice(0, 10)
}

/** Minutes since IST midnight. */
export function istMinutes(now = Date.now()) {
  const d = new Date(now + IST_MS)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

/** "11:04" on the IST clock. */
export function istClock(now = Date.now()) {
  const d = new Date(now + IST_MS)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

/** "08:30 AM IST" -> 510 minutes after IST midnight, or null if unreadable. */
export function minutesFromIstLabel(label) {
  const m = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(String(label || ''))
  if (!m) return null
  let hours = Number(m[1]) % 12
  if (/pm/i.test(m[3])) hours += 12
  return hours * 60 + Number(m[2])
}

/** 510 -> "8:30 AM". */
export function minutesLabel(minutes) {
  const h24 = Math.floor(minutes / 60)
  const mins = minutes % 60
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${String(mins).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`
}

const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER']

/** '2027-01-29' -> '29 JANUARY 2027'. */
export function festDateLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return ''
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}

/** The moment the board should treat as now. */
export function festNow() {
  return Date.now()
}

/** True only while the board is allowed to render on the home page. */
export function festBoardVisible() {
  return FEST_MODE_ENABLED && festRunning()
}

/** 1-based day number inside the fest window, or 0 outside it. */
export function festDayNumber(iso = istDayIso()) {
  const index = FEST_DAYS.indexOf(iso)
  return index === -1 ? 0 : index + 1
}
