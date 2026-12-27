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
