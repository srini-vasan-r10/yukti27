/**
 * One-tap "add the fest to your calendar".
 *
 * The file is built in the browser from the edition's own dates, so there is no
 * endpoint to trust and no server clock in the middle. It is an all-day block
 * from the first date to the last, stamped in UTC with the dates fixed, because
 * an all-day event is what a three-day fest actually is.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000

function stamp(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return null
  return `${m[1]}${m[2]}${m[3]}`
}

function nextDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1))
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
}

/** Escapes the characters an ICS text field treats as syntax. */
function esc(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
}

export function festIcs(edition) {
  const start = stamp(edition && edition.start_date)
  const end = nextDay((edition && edition.end_date) || (edition && edition.start_date))
  if (!start || !end) return null
  const name = String((edition && edition.name) || 'YUKTI')
  const theme = String((edition && edition.theme) || '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//YUKTI//Fest calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${name.replace(/\s+/g, '-').toLowerCase()}-${start}@yuktitsm.com`,
    `DTSTAMP:${start}T000000Z`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${esc(name + (theme ? ` '27 · ${theme}` : ''))}`,
    'LOCATION:Thiagarajar School of Management\\, Thiruparankundram\\, Madurai 625005',
    'DESCRIPTION:29th edition of YUKTI at TSM Madurai. Management\\, cultural and hackathon arenas.',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
  return lines.join('\r\n')
}

/** Hands the .ics to the browser as a download. Nothing leaves the device. */
export function downloadFestIcs(edition) {
  const body = festIcs(edition)
  if (!body) return false
  const blob = new Blob([body], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'yukti-27.ics'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** 'YYYY-MM-DD' + '08:30 AM IST' -> the same moment in UTC, as YYYYMMDDTHHMMSSZ. */
function utcFromIst(iso, time) {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  const t = /^(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(String(time || ''))
  if (!d || !t) return null
  let hour = Number(t[1]) % 12
  if (t[3].toUpperCase() === 'PM') hour += 12
  const ms = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), hour, Number(t[2])) - IST_OFFSET_MS
  const u = new Date(ms)
  const p2 = (n) => String(n).padStart(2, '0')
  return `${u.getUTCFullYear()}${p2(u.getUTCMonth() + 1)}${p2(u.getUTCDate())}T${p2(u.getUTCHours())}${p2(u.getUTCMinutes())}00Z`
}

/** Adds two hours to a UTC stamp written as YYYYMMDDTHHMMSSZ. */
function plusTwoHours(stampUtc) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(String(stampUtc || ''))
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])) + 2 * 60 * 60 * 1000)
  const p2 = (n) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}00Z`
}

/** One arena on a delegate's own docket. The day comes from the arena's own
 * schedule; where a reporting time exists the entry starts at that time, and
 * where it does not the entry is the fest's day, all-day, with the arena name.
 */
export function arenaIcs(arena, fallbackDates) {
  if (!arena) return null
  const day = stamp(arena.date)
  const startUtc = utcFromIst(arena.date, arena.reportingTime)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//YUKTI//Arena calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${String(arena.id || arena.title || 'arena').replace(/\s+/g, '-').toLowerCase()}@yuktitsm.com`,
    `DTSTAMP:${startUtc || `${day || '20270128'}T000000Z`}`,
  ]
  if (startUtc) {
    const endUtc = plusTwoHours(startUtc)
    if (!endUtc) return null
    lines.push(`DTSTART:${startUtc}`)
    lines.push(`DTEND:${endUtc}`)
  } else if (day) {
    lines.push(`DTSTART;VALUE=DATE:${day}`)
    lines.push(`DTEND;VALUE=DATE:${nextDay(arena.date)}`)
  } else {
    const s2 = stamp(fallbackDates && fallbackDates.start)
    const e2 = nextDay(fallbackDates && fallbackDates.end)
    if (!s2 || !e2) return null
    lines.push(`DTSTART;VALUE=DATE:${s2}`)
    lines.push(`DTEND;VALUE=DATE:${e2}`)
  }
  lines.push(
    `SUMMARY:${esc(arena.title || 'YUKTI arena')}`,
    'LOCATION:Thiagarajar School of Management\\, Thiruparankundram\\, Madurai 625005',
    `DESCRIPTION:${esc(`YUKTI '27 · ${arena.title || ''}${arena.reportingTime ? ` · reporting ${arena.reportingTime}` : ''}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  )
  return lines.join('\r\n')
}

export function downloadArenaIcs(arena, fallbackDates) {
  const body = arenaIcs(arena, fallbackDates)
  if (!body) return false
  const blob = new Blob([body], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${String((arena && (arena.id || arena.title)) || 'yukti-arena').replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
