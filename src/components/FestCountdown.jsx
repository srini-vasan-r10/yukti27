import { useEffect, useState } from 'react'
import { datesRange } from '../utils/editionStore'

/**
 * Days / hours / minutes / seconds to the fest opening, as a flip clock.
 *
 * Everything is computed in the browser from the edition's own dates - there is
 * no API call and no server clock to trust. The opening is 00:00 IST on the
 * start date: the site's schedule gives each event its own reporting time but
 * no single moment when the fest opens, so the day itself is the target.
 *
 * The clock never counts below zero. On the opening day it becomes the day
 * counter, and once the run is over the clock is replaced by the dates.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
const DAY_MS = 86400000
const TICK_MS = 200

/** 'YYYY-MM-DD' -> midnight IST on that day, as an epoch. */
function midnightIst(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return null
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - IST_OFFSET_MS
}

function pad(value) {
  return String(Math.max(0, value)).padStart(2, '0')
}

/** One tile per digit. A tile remounts only when its own digit changes, so the
 *  tens of the seconds flip once every ten seconds and the ones every second. */
function Tiles({ value }) {
  const digits = pad(value).split('')
  return (
    <span className="cd-tiles">
      {digits.map((digit, i) => (
        <span className="cd-tile" key={`${i}-${digit}`}>
          <span className="cd-digit">{digit}</span>
        </span>
      ))}
    </span>
  )
}

export default function FestCountdown({ edition, compact = false, threeUnits = false }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [])

  const start = midnightIst(edition?.start_date)
  const end = midnightIst(edition?.end_date)
  if (start === null) return null
  const endExclusive = (end === null ? start : end) + DAY_MS
  const dates = datesRange(edition || {}) || ''

  const remaining = start - now
  const running = now >= start && now < endExclusive
  const over = now >= endExclusive

  const total = Math.max(0, Math.floor(remaining / 1000))
  const units = [
    { key: 'days', label: 'Days', value: Math.floor(total / 86400) },
    { key: 'hours', label: 'Hours', value: Math.floor((total % 86400) / 3600) },
    { key: 'minutes', label: 'Minutes', value: Math.floor((total % 3600) / 60) },
    { key: 'seconds', label: 'Seconds', value: total % 60 },
  ]
  const dayNo = Math.floor((now - start) / DAY_MS) + 1
  const dayCount = Math.round((endExclusive - start) / DAY_MS)

  const spoken = running
    ? `YUKTI is on. Day ${dayNo} of ${dayCount}, ${dates}.`
    : over
      ? `YUKTI ran ${dates}.`
      : `${units[0].value} days, ${units[1].value} hours, ${units[2].value} minutes to YUKTI, ${dates}.`

  // Phone: the same live numbers as one small pill that floats over the page
  // instead of a card that takes a row of the hero.
  if (compact) {
    return (
      <section className="cd-pill" aria-label="Countdown to the fest">
        {over ? (
          <span className="cd-pill-row">YUKTI ran {dates}</span>
        ) : running ? (
          <span className="cd-pill-row">Day {dayNo} of {dayCount}</span>
        ) : (
          <span className="cd-pill-row">
            {units.filter((unit) => unit.key !== 'seconds').map((unit) => (
              <span key={unit.key}>
                <b>{pad(unit.value)}</b>
                <i>{unit.key === 'days' ? 'd' : unit.key === 'hours' ? 'h' : unit.key === 'minutes' ? 'm' : 's'}</i>
              </span>
            ))}
          </span>
        )}
        <span className="sr-only" aria-live="off">{spoken}</span>
      </section>
    )
  }

  return (
    <section className="cd-band" aria-label="Countdown to the fest">
      <div className="cd-card-wrap">
        <p className="cd-eyebrow mono">
          {running ? 'YUKTI is on' : over ? 'YUKTI \u201927' : 'The summit begins in'}
        </p>

        {over ? (
          <p className="cd-over">Thank you, Madurai</p>
        ) : running ? (
          <p className="cd-live">
            Day <strong>{dayNo}</strong> <span>of {dayCount}</span>
          </p>
        ) : (
          <div className="cd-clock">
            {(threeUnits ? units.filter((unit) => unit.key !== 'seconds') : units).map((unit) => (
              <div className="cd-unit" key={unit.key}>
                <Tiles value={unit.value} />
                <span className="cd-label mono">{unit.label}</span>
              </div>
            ))}
          </div>
        )}

        <p className="cd-date mono">{dates} · TSM Madurai</p>
        <span className="sr-only" aria-live="off">{spoken}</span>
      </div>
    </section>
  )
}
