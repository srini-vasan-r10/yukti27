/**
 * One arena, one calendar file.
 *
 * The date and the reporting time come from the event's own scheduleMeta in
 * events.json, so the file carries the real slot rather than a guess. The hall
 * is not confirmed yet, so the location is the campus, which is.
 */

const IST_OFFSET_MIN = 330

function parseStart(event) {
  const date = event?.scheduleMeta?.date
  if (!date) return null
  const m = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(event?.scheduleMeta?.reportingTime || '')
  let h = 9
  let min = 0
  if (m) {
    h = parseInt(m[1], 10) % 12
    min = parseInt(m[2], 10)
    if (/pm/i.test(m[3])) h += 12
  }
  const [y, mo, d] = date.split('-').map(Number)
  // The schedule is written in IST; the file stores UTC.
  return new Date(Date.UTC(y, mo - 1, d, h, min) - IST_OFFSET_MIN * 60000)
}

const stamp = (dt) =>
  dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

const esc = (s) =>
  String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')

export function eventIcs(event) {
  const start = parseStart(event)
  if (!start) return null
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//YUKTI 27//Arena//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + event.id + '@yuktitsm.com',
    'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(start),
    'DTEND:' + stamp(end),
    'SUMMARY:' + esc('YUKTI \'27 - ' + event.title),
    'LOCATION:' + esc('TSM Campus, Madurai'),
    'DESCRIPTION:' + esc(
      (event.shortDesc || '') +
      '\nReporting time: ' + (event.scheduleMeta?.reportingTime || '') +
      '\nHall: confirmed by the committee closer to the fest.'
    ),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.join('\r\n') + '\r\n'
}

export function downloadEventIcs(event) {
  const body = eventIcs(event)
  if (!body) return false
  const blob = new Blob([body], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'yukti27-' + event.id + '.ics'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
