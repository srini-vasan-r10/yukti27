/**
 * The Christmas edition switch.
 *
 * The seasonal layer runs on a window, not a flag, so it turns itself off: on
 * from 22 December 2026 until 00:00 IST on 1 January 2027, then the site is
 * exactly as it was, with no deploy on the day.
 *
 * The boundaries are written with an explicit +05:30 offset so a visitor's own
 * timezone can never move them.
 *
 * OVERRIDE is the manual switch, for changing the season without touching the
 * dates: 'on' forces the layer on, 'off' forces it off, null follows the window.
 */
const OVERRIDE = null // 'on' | 'off' | null

const WINDOW_START = new Date('2026-12-22T00:00:00+05:30').getTime()
const WINDOW_END = new Date('2027-01-01T00:00:00+05:30').getTime()

export const CHRISTMAS_EDITION =
  OVERRIDE === 'on'
    ? true
    : OVERRIDE === 'off'
      ? false
      : Date.now() >= WINDOW_START && Date.now() < WINDOW_END
