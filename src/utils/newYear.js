/**
 * The New Year card.
 *
 * A window, not a switch, on the same pattern as the Christmas edition: on
 * from 00:00 IST on 1 January 2027 until 00:00 IST on 2 January, so it comes
 * up at midnight and is gone by the next one with no deploy in between. Both
 * bounds carry an explicit +05:30 offset, so a visitor's own timezone can never
 * move them, and IST keeps that offset all year (no daylight saving).
 *
 * PREVIEW — '?ny=1' shows the card outside the window so it can be looked at
 * and photographed before midnight. It answers only on a loopback address
 * (localhost, 127.0.0.1, ::1): on yuktitsm.com, on yukti27.vercel.app and on a
 * preview deployment the flag is ignored, so it cannot put the card in front of
 * a visitor before midnight or after the day is over.
 */
const IST = '+05:30'

export const NEW_YEAR_START = new Date(`2027-01-01T00:00:00${IST}`).getTime()
export const NEW_YEAR_END = new Date(`2027-01-02T00:00:00${IST}`).getTime()

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/i

/** The preview flag: a query flag that only answers on this machine. */
export function previewRequested(
  search = typeof window === 'undefined' ? '' : window.location.search,
  host = typeof window === 'undefined' ? '' : window.location.hostname,
) {
  if (!LOOPBACK.test(String(host || ''))) return false
  const flag = new URLSearchParams(search).get('ny')
  return flag === '1' || flag === 'on'
}

/** Is the card due right now? */
export function isNewYearActive(now = Date.now()) {
  return now >= NEW_YEAR_START && now < NEW_YEAR_END
}

/** Should it be on the screen: in its window, or previewed on this machine? */
export function isNewYearShowing(now = Date.now()) {
  return isNewYearActive(now) || previewRequested()
}

/**
 * The bell's row for the same window. It rides in the bundle rather than in the
 * table so the one deploy that adds the card also adds the notice, and nothing
 * has to be posted at midnight. The store shows it only while the window is
 * open, so it leaves the bell by itself on 2 January.
 */
export const NEW_YEAR_NOTICE = {
  id: 'notif-newyear-2027',
  title: 'Happy New Year from YUKTI ’27',
  message: 'Wishing you a good year ahead. We are counting down to 28 January, and we will see you at TSM Madurai.',
  time: '1 Jan 2027',
  type: 'info',
  plain: true,
  links: [],
}
