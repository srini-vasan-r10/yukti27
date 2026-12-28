import React, { useEffect, useMemo, useRef, useState } from 'react'
import { lastGoodResults, placesOf, sameResults, subscribeResults } from '../utils/resultsStore'
import { RESULTS_SAMPLE } from '../utils/featureFlags'

/**
 * YUKTI '27 — results for a delegate's phone.
 *
 * One card per arena, in schedule order, with the track filter on top and an
 * anchor for every arena (#the-apex-manager) so a card can be shared as a link.
 * It reads the same source as the deck, so a result the committee posts shows
 * here and on the wall screen without a deploy.
 *
 * While RESULTS_SAMPLE is on this shows public/results-sample.json: invented
 * team names, labelled as a preview, so the layout can be looked at before the
 * fest. Nothing here invents a result when the real source is empty - an arena
 * with nothing posted says so.
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function dayLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return ''
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'man', label: 'Management' },
  { id: 'cul', label: 'Cultural' },
]

function Card({ event, onCopy }) {
  const places = placesOf(event)
  const when = [dayLabel(event.date), event.time].filter(Boolean).join(' · ')

  return (
    <article className="rc-card" id={event.id}>
      <div className="rc-card-head">
        {/* The hackathon carries no track chip: it is not a management arena and
            it is not a category of its own either. */}
        {event.type === 'man' || event.type === 'cul' ? (
          <span className={`rc-tag${event.type === 'cul' ? ' is-cul' : ''}`}>
            {event.type === 'cul' ? 'Cultural' : 'Management'}
          </span>
        ) : (
          <span />
        )}
        {when && <span className="rc-when">{when}</span>}
      </div>

      <h2 className="rc-card-title">{event.title}</h2>
      {event.venue && <p className="rc-venue">{event.venue}</p>}

      {places.length === 0 ? (
        <p className="rc-awaited">Result awaited</p>
      ) : (
        <ol className="rc-places">
          {places.map((place) => (
            <li className={`rc-place rc-place-${place.key}`} key={place.key}>
              <span className="rc-rank">{place.label}</span>
              <span className="rc-place-body">
                <span className="rc-team">{place.name}</span>
                {(place.college || place.members) && (
                  <span className="rc-meta">{[place.college, place.members].filter(Boolean).join(' · ')}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}

      <button type="button" className="rc-share" onClick={() => onCopy(event.id)}>
        Copy link to this arena
      </button>
    </article>
  )
}

export default function ResultsCardsPage() {
  const [data, setData] = useState(() => lastGoodResults())
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [copied, setCopied] = useState('')
  const listRef = useRef(null)

  // The site header would sit on top of this page's own sticky bar, so the
  // page takes the screen while it is open and gives it back on the way out.
  useEffect(() => {
    document.body.classList.add('rc-open')
    return () => document.body.classList.remove('rc-open')
  }, [])

  // Same background behaviour as the deck: the cards on screen stay put while
  // a pull is out, and only swap when the answer actually changed.
  useEffect(() => {
    let stopped = false
    let received = false
    const off = subscribeResults({
      // No sample argument: the store decides, so ?sample=1 can ask for the
      // invented preview file on the results site without a rebuild.
      onData: (next) => {
        if (stopped) return
        received = true
        setError('')
        setData((current) => (sameResults(current, next) ? current : next))
      },
    })
    // Only a screen with nothing on it gets an error: a browser that has never
    // read the results and cannot reach them. A screen already showing them is
    // never taken off them.
    const patience = setTimeout(() => {
      if (!stopped && !received) setError((current) => current || 'The results could not be read just now.')
    }, 8000)
    return () => {
      stopped = true
      clearTimeout(patience)
      off()
    }
  }, [])

  const events = data?.events || []
  // The hackathon is neither management nor cultural, so it is counted in All
  // and in neither of the others. Nothing here adds it to the management count.
  const counts = useMemo(
    () => ({
      all: events.length,
      man: events.filter((e) => e.type === 'man').length,
      cul: events.filter((e) => e.type === 'cul').length,
    }),
    [events],
  )
  const shown = useMemo(
    () => (filter === 'all' ? events : events.filter((e) => e.type === filter)),
    [events, filter],
  )

  // A shared link lands on its arena once the cards are up.
  useEffect(() => {
    if (!data) return
    const id = (window.location.hash || '').replace('#', '')
    if (!id) return
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ block: 'start' })
  }, [data])

  const copyLink = async (id) => {
    const url = `${window.location.origin}${window.location.pathname}#${id}`
    try {
      if (navigator.share) {
        await navigator.share({ title: 'YUKTI ’27 results', url })
        return
      }
    } catch {
      /* the sheet was dismissed; fall through to the clipboard */
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(id)
      window.setTimeout(() => setCopied(''), 1600)
    } catch {
      setCopied('')
    }
  }

  if (error) {
    return (
      <div className="rc-page">
        <p className="rc-empty">{error}</p>
      </div>
    )
  }

  return (
    <div className="rc-page">
      <header className="rc-head">
        <div className="rc-head-top">
          <a className="rc-back" href="https://www.yuktitsm.com/">← YUKTI ’27</a>
          {data?.sample && <span className="rc-sample">Sample data · preview only</span>}
        </div>
        <h1 className="rc-title">Results</h1>
        <p className="rc-sub">29th edition · 28–30 January 2027 · TSM Madurai</p>

        <div className="rc-filters" role="group" aria-label="Filter arenas by track">
          {FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`rc-filter${filter === option.id ? ' is-on' : ''}`}
              aria-pressed={filter === option.id}
              onClick={() => setFilter(option.id)}
            >
              {option.label}
              <span className="rc-filter-count">{counts[option.id]}</span>
            </button>
          ))}
        </div>
      </header>

      {/* The page says what it is before the first card: with nothing posted
          yet, every arena reads "Result awaited" and this line explains why
          that is the plan and not a fault. */}
      <p className="rc-notice">Live results will be published here during YUKTI ’27, 28-30 January 2027.</p>

      <main className="rc-list" ref={listRef}>
        {!data && <p className="rc-empty">Loading the results…</p>}
        {data && shown.length === 0 && <p className="rc-empty">No arenas in this track yet.</p>}
        {shown.map((event) => (
          <Card key={event.id} event={event} onCopy={copyLink} />
        ))}
      </main>

      {copied && <p className="rc-toast" role="status">Link copied</p>}
    </div>
  )
}
