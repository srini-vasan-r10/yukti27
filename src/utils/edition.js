/**
 * The hackathon pill's own window.
 *
 * The pill is a nudge towards the hackathon arena that runs over the winter
 * break and then takes itself down, so nobody has to deploy on the day. This
 * window used to be shared with the old seasonal layer; the seasonal layer is
 * gone, so the window now belongs to the pill alone and can be changed without
 * touching anything else.
 *
 * On from 22 December 2026 until 00:00 IST on 1 January 2027. The boundaries
 * carry an explicit +05:30 offset so a visitor's own timezone cannot move them.
 *
 * OVERRIDE is the manual switch: 'on' forces it on, 'off' forces it off, null
 * follows the window.
 */
const OVERRIDE = null // 'on' | 'off' | null

const WINDOW_START = new Date('2026-12-22T00:00:00+05:30').getTime()
const WINDOW_END = new Date('2027-01-01T00:00:00+05:30').getTime()

export const HACKATHON_PILL_WINDOW =
  OVERRIDE === 'on'
    ? true
    : OVERRIDE === 'off'
      ? false
      : Date.now() >= WINDOW_START && Date.now() < WINDOW_END
