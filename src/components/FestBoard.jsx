import { useEffect, useMemo, useState } from 'react'
import {
  FEST_DAYS,
  festDateLabel,
  festDayNumber,
  festNow,
  istClock,
  istDayIso,
  istMinutes,
  minutesFromIstLabel,
  minutesLabel,
} from '../utils/festMode'
import { placesOf, subscribeResults } from '../utils/resultsStore'

/**
 * Fest mode: what is on right now, what is next, and the results as they land.
 *
 * The schedule side is public/results.json - one date and start time per
 * arena - and the winners are whatever the committee has posted to
 * public.event_results. Both are read through the same store the results pages
 * use, so a result entered on the desk appears here on the next poll with no
 * deploy.
 *
 * The file has a start time per arena but no finish time, so an arena is shown
 * as running for BLOCK_MINUTES after it starts. That is a display window, not a
 * published end time: the board never prints an end time it was not given.
 */
const BLOCK_MINUTES = 120

/** How many running arenas the board names before it starts counting them. */
const LIVE_SHOWN = 3

/** How many results a phone shows before it counts the rest. */
const PHONE_RESULTS = 3

function useNow() {
  const [now, setNow] = useState(() => festNow())
  useEffect(() => {
    const id = setInterval(() => setNow(festNow()), 30000)
    return () => clearInterval(id)
  }, [])
  return now
}

function untilLabel(minutes) {
  if (minutes <= 0) return 'now'
  if (minutes < 60) return `in ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `in ${hours} h` : `in ${hours} h ${rest} min`
}

function venueLine(event) {
  return event.venue ? event.venue : ''
}

export default function FestBoard() {
  const now = useNow()
  const [data, setData] = useState(null)

  // The board only ever shows real results. A payload flagged as sample data is
  // refused outright, so the invented preview file can never reach the page.
  useEffect(
    () => subscribeResults({ intervalMs: 30000, onData: (next) => setData(next?.sample ? null : next) }),
    [],
  )

  const dayIso = istDayIso(now)
  const nowMinutes = istMinutes(now)
  const dayNumber = festDayNumber(dayIso)

  const today = useMemo(() => {
    const events = Array.isArray(data?.events) ? data.events : []
    return events
      .filter((event) => event.date === dayIso)
      .map((event) => ({ ...event, start: minutesFromIstLabel(event.time) }))
      .filter((event) => event.start !== null)
      .sort((a, b) => a.start - b.start)
  }, [data, dayIso])

  const live = today.filter((event) => event.start <= nowMinutes && nowMinutes < event.start + BLOCK_MINUTES)
  const upcoming = today.filter((event) => event.start > nowMinutes)
  const next = upcoming[0] || null
  const after = upcoming.slice(1, 3)

  const results = useMemo(() => {
    const events = Array.isArray(data?.events) ? data.events : []
    const rows = []
    events
      .slice()
      .sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time)))
      .forEach((event) => {
        placesOf(event).forEach((place) => {
          rows.push({ key: `${event.id}-${place.key}`, event: event.title, place: place.label, team: place.name, college: place.college })
        })
      })
    return rows
  }, [data])

  const dayTotal = FEST_DAYS.length
  const header = dayNumber
    ? `Day ${dayNumber} of ${dayTotal} · ${festDateLabel(dayIso)}`
    : festDateLabel(dayIso)

  return (
    <section className="fb-band" id="live" aria-label="YUKTI live board">
      <div className="fb-inner">
        <header className="fb-head">
          <span className="fb-state mono">
            <span className="fb-dot" aria-hidden="true" />
            Live
          </span>
          <span className="fb-day mono">{header}</span>
          <span className="fb-clock mono">{istClock(now)} IST</span>
        </header>

        <div className={next ? 'fb-grid' : 'fb-grid fb-grid-single'}>
          <div className="fb-pane">
            <h2 className="fb-title mono">Happening now</h2>
            {live.length === 0 ? (
              <p className="fb-empty">
                {next ? `${next.title} is next up, ${untilLabel(next.start - nowMinutes)}.` : 'All of today\u2019s arenas have started.'}
              </p>
            ) : (
              <ul className="fb-list">
                {live.slice(0, LIVE_SHOWN).map((event) => (
                  <li className="fb-row" key={event.id}>
                    <span className="fb-row-title">{event.title}</span>
                    <span className="fb-row-meta mono">
                      On now · started {minutesLabel(event.start)}
                      {venueLine(event) ? ` · ${venueLine(event)}` : ''}
                    </span>
                  </li>
                ))}
                {live.length > LIVE_SHOWN && (
                  <li className="fb-more mono">+ {live.length - LIVE_SHOWN} more running</li>
                )}
              </ul>
            )}
          </div>

          {next && (
          <div className="fb-pane fb-pane-next">
            <h2 className="fb-title mono">Next up</h2>
            {(
              <>
                <p className="fb-next-time">
                  {minutesLabel(next.start)}
                  <span className="fb-next-in mono">{untilLabel(next.start - nowMinutes)}</span>
                </p>
                <p className="fb-next-title">{next.title}</p>
                {venueLine(next) && <p className="fb-next-venue mono">{venueLine(next)}</p>}
                {after.length > 0 && (
                  <ul className="fb-after">
                    {after.map((event) => (
                      <li key={event.id} className="mono">
                        <span>{minutesLabel(event.start)}</span>
                        {event.title}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          )}
        </div>

        <div className="fb-ticker">
          <span className="fb-ticker-label mono">Results</span>
          {results.length === 0 ? (
            <p className="fb-ticker-empty">
              No results posted yet. As each arena finishes, the committee posts its winners and they appear here.
            </p>
          ) : (
            <>
              <div className="fb-ticker-window">
                <div className="fb-ticker-track">
                  {[0, 1].map((pass) => (
                    <div className="fb-ticker-set" key={pass} aria-hidden={pass === 1 ? 'true' : undefined}>
                      {results.map((row) => (
                        <span className="fb-ticker-item" key={`${pass}-${row.key}`}>
                          <span className="fb-ticker-place mono">{row.place}</span>
                          <span className="fb-ticker-team">{row.team}</span>
                          {row.college && (
                            <>
                              <span className="fb-ticker-sep" aria-hidden="true">·</span>
                              <span className="fb-ticker-college">{row.college}</span>
                            </>
                          )}
                          <span className="fb-ticker-sep" aria-hidden="true">·</span>
                          <span className="fb-ticker-event mono">{row.event}</span>
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              {results.length > PHONE_RESULTS && (
                <span className="fb-ticker-more mono">+ {results.length - PHONE_RESULTS} more results</span>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}
