import React, { useEffect, useMemo, useState } from 'react'
import { HACKATHON_EVENT } from '../utils/confluenceData'
import '../styles/home-v3.css'

/**
 * The YUKTI '27 home page, third pass.
 *
 * A fest programme, not a product page: no glitch, no sparkles, no floating
 * status pill, no feature-demo microcopy. Everything below is either the
 * edition's own data (dates, theme, venue, prize pool) or read from the event
 * list, so nothing on the page can go stale on its own.
 *
 * The event sheet is fixed-positioned and no ancestor of it carries a
 * transform, filter or perspective: that is what made the v2 sheet open blank
 * when it was raised from a scrolled page.
 */

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const DAY_MS = 24 * 60 * 60 * 1000

function parts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) }
}

/** "28–30 January 2027" from the edition's two ISO dates. */
function dateRange(start, end) {
  const a = parts(start)
  const b = parts(end)
  if (!a || !b) return ''
  if (a.m === b.m && a.y === b.y) {
    return a.d === b.d
      ? `${a.d} ${MONTHS[a.m]} ${a.y}`
      : `${a.d}–${b.d} ${MONTHS[a.m]} ${a.y}`
  }
  return `${a.d} ${MONTHS[a.m]} – ${b.d} ${MONTHS[b.m]} ${b.y}`
}

/** "28 January 2027" for one ISO day. */
function oneDay(iso) {
  const p = parts(iso)
  return p ? `${p.d} ${MONTHS[p.m]} ${p.y}` : ''
}

/** Midnight at the start of day one, in the fest's own timezone. */
function openingMoment(iso) {
  const p = parts(iso)
  if (!p) return Date.now()
  const mm = String(p.m + 1).padStart(2, '0')
  const dd = String(p.d).padStart(2, '0')
  return new Date(`${p.y}-${mm}-${dd}T00:00:00+05:30`).getTime()
}

function prizeValue(text) {
  return Number(String(text || '').replace(/[^0-9]/g, '')) || 0
}

function inr(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN')
}

/** The biggest purses first: these are the two or three we preview. */
function flagships(list, take) {
  return [...(list || [])]
    .filter((ev) => ev && ev.id !== 'hackathon-nexus')
    .sort((a, b) => prizeValue(b.prizes) - prizeValue(a.prizes))
    .slice(0, take)
}

function roundName(round) {
  if (!round) return ''
  return typeof round === 'string' ? round : round.name || ''
}

function Countdown({ startMs }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])

  const left = Math.max(0, startMs - now)
  const cells = [
    { label: 'Days', value: Math.floor(left / DAY_MS) },
    { label: 'Hours', value: Math.floor((left % DAY_MS) / 3600000) },
    { label: 'Minutes', value: Math.floor((left % 3600000) / 60000) },
    { label: 'Seconds', value: Math.floor((left % 60000) / 1000) },
  ]

  return (
    <section className="hv3-countdown" aria-label="Countdown to day one">
      <div className="hv3-wrap hv3-countdown-row">
        <div className="hv3-countdown-lead">
          <span className="hv3-label">Day one opens in</span>
        </div>
        <div className="hv3-clock">
          {cells.map((cell) => (
            <div className="hv3-clock-cell" key={cell.label}>
              <span className="hv3-clock-value">{String(cell.value).padStart(2, '0')}</span>
              <span className="hv3-clock-label">{cell.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function EventSheet({ event, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])

  const rounds = Array.isArray(event.rounds) ? event.rounds : []

  return (
    <div className="hv3-sheet-layer" role="presentation">
      <button className="hv3-sheet-backdrop" aria-label="Close" onClick={onClose} />
      <aside className="hv3-sheet" role="dialog" aria-modal="true" aria-label={event.title}>
        <div className="hv3-sheet-top">
          <span className="hv3-label">Arena {event.num || ''}</span>
          <button className="hv3-sheet-close" onClick={onClose} aria-label="Close">Close</button>
        </div>
        <h3 className="hv3-sheet-title">{event.title}</h3>
        {event.domain ? <p className="hv3-sheet-domain">{event.domain}</p> : null}

        <dl className="hv3-sheet-facts">
          <div><dt>Prize</dt><dd>{event.prizes || 'As printed on the poster'}</dd></div>
          <div><dt>Team</dt><dd>{event.teamSize || 'See track page'}</dd></div>
          <div><dt>Entry</dt><dd>{event.fee || 'See track page'}</dd></div>
          <div><dt>Day</dt><dd>{oneDay(event.scheduleMeta && event.scheduleMeta.date) || 'January 2027'}</dd></div>
        </dl>

        {rounds.length > 0 && (
          <div className="hv3-sheet-rounds">
            <span className="hv3-label">Rounds</span>
            <ol>
              {rounds.map((round, i) => (
                <li key={i}>
                  <strong>{roundName(round)}</strong>
                  {round && round.desc ? <span>{round.desc}</span> : null}
                </li>
              ))}
            </ol>
          </div>
        )}

        <p className="hv3-sheet-note">
          Full rules, venue and reporting time for this arena are on its track page.
        </p>
      </aside>
    </div>
  )
}

export default function HomeV3({
  edition,
  counts,
  managementEvents,
  culturalEvents,
  registrationOpen,
  onRegister,
  onHackathon,
  onHackathonBrief,
  onNavigate,
}) {
  const [openEvent, setOpenEvent] = useState(null)

  const startIso = (edition && edition.start_date) || '2027-01-28'
  const endIso = (edition && edition.end_date) || '2027-01-30'
  void endIso
  const startMs = useMemo(() => openingMoment(startIso), [startIso])

  const manFlags = useMemo(() => flagships(managementEvents, 3), [managementEvents])
  const culFlags = useMemo(() => flagships(culturalEvents, 3), [culturalEvents])

  const hackathon = HACKATHON_EVENT || null

  const manCount = (counts && counts.man) || (managementEvents || []).filter((e) => e.id !== 'hackathon-nexus').length
  const culCount = (counts && counts.cul) || (culturalEvents || []).length
  const totalArenas = (counts && counts.total) || manCount + culCount + 1
  const prizePool = (edition && edition.prize_pool) || 350000
  const venue = (edition && edition.venue) || 'TSM Campus, Thiruparankundram, Madurai'

  const registrationStatus = registrationOpen ? 'Open' : 'Closed'

  return (
    <div className="hv3">
      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="hv3-hero" id="home">
        <div className="hv3-wrap hv3-hero-grid">
          <div className="hv3-hero-main">
            <p className="hv3-eyebrow">
              <span>Thiagarajar School of Management · Madurai</span>
              <span className="hv3-eyebrow-sep" aria-hidden="true">/</span>
              <span>{edition ? `${edition.number}th edition` : '29th edition'}</span>
            </p>

            <h1 className="hv3-title">YUKTI <span className="hv3-title-year">’27</span></h1>

            <p className="hv3-theme">
              {(edition && edition.theme) || 'Intangibles'}
              <span className="hv3-theme-tag">{(edition && edition.tagline) || 'Infinite possibilities'}</span>
            </p>

            <p className="hv3-lede">
              Three days of case rooms and stage nights at TSM Madurai: {manCount} management
              arenas, {culCount} cultural tracks and a twelve-hour hackathon, all on one campus.
            </p>

            <div className="hv3-actions">
              <button className="hv3-btn" onClick={onRegister}>
                {(edition && edition.cta_primary) || "Register for YUKTI '27"}
              </button>
              <a className="hv3-btn hv3-btn-quiet" href="#tracks">See the events</a>
            </div>
          </div>

          <dl className="hv3-facts">
            <div>
              <dt>Dates</dt>
              <dd>{dateRange(startIso, endIso)}</dd>
            </div>
            <div>
              <dt>Venue</dt>
              <dd>{venue}</dd>
            </div>
            <div>
              <dt>Prize pool</dt>
              <dd>{inr(prizePool)}</dd>
            </div>
            <div>
              <dt>Arenas</dt>
              <dd>{totalArenas} in all</dd>
            </div>
          </dl>
        </div>
      </section>

      <Countdown startMs={startMs} />

      {/* ── The purse ────────────────────────────────────────── */}
      <section className="hv3-section hv3-purse">
        <div className="hv3-wrap hv3-purse-grid">
          <div className="hv3-purse-figure">
            <span className="hv3-label">Total prize pool</span>
            <strong>{inr(prizePool)}</strong>
            <p>Prize money for each arena is printed on its track page.</p>
          </div>
          <div className="hv3-purse-split">
            <div>
              <span className="hv3-count">{totalArenas}</span>
              <span className="hv3-count-label">Arenas</span>
            </div>
            <div>
              <span className="hv3-count">{manCount}</span>
              <span className="hv3-count-label">Management</span>
            </div>
            <div>
              <span className="hv3-count">{culCount}</span>
              <span className="hv3-count-label">Cultural</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── The two tracks ───────────────────────────────────── */}
      <section className="hv3-section" id="tracks">
        <div className="hv3-wrap">
          <header className="hv3-section-head">
            <span className="hv3-label">The two tracks</span>
            <h2>Compete, or take the stage</h2>
          </header>

          <div className="hv3-tracks">
            <article className="hv3-track">
              <div className="hv3-track-head">
                <h3>Management</h3>
                <span className="hv3-track-count">{manCount} events</span>
              </div>
              <p className="hv3-track-blurb">
                Strategy, finance, data, marketing, operations and people. Most arenas run in
                teams of two to four across the first two days.
              </p>
              <ul className="hv3-flags">
                {manFlags.map((ev) => (
                  <li key={ev.id}>
                    <button className="hv3-flag" onClick={() => setOpenEvent(ev)}>
                      <span className="hv3-flag-name">{ev.title}</span>
                      <span className="hv3-flag-meta">{ev.domain}</span>
                      <span className="hv3-flag-prize">{ev.prizes}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <button className="hv3-track-link" onClick={() => onNavigate && onNavigate('management')}>
                All {manCount} management events
                <span aria-hidden="true">→</span>
              </button>
            </article>

            <article className="hv3-track">
              <div className="hv3-track-head">
                <h3>Cultural</h3>
                <span className="hv3-track-count">{culCount} tracks</span>
              </div>
              <p className="hv3-track-blurb">
                Music, dance, theatre, film and design. Solo slots and stage teams, closing with
                the finals on the last evening.
              </p>
              <ul className="hv3-flags">
                {culFlags.map((ev) => (
                  <li key={ev.id}>
                    <button className="hv3-flag" onClick={() => setOpenEvent(ev)}>
                      <span className="hv3-flag-name">{ev.title}</span>
                      <span className="hv3-flag-meta">{ev.teamSize}</span>
                      <span className="hv3-flag-prize">{ev.prizes}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <button className="hv3-track-link" onClick={() => onNavigate && onNavigate('cultural')}>
                All {culCount} cultural tracks
                <span aria-hidden="true">→</span>
              </button>
            </article>
          </div>
        </div>
      </section>

      {/* ── Hackathon: its own strip, its status inside it ───── */}
      <section className="hv3-hack" id="hackathon">
        <div className="hv3-wrap hv3-hack-strip">
          <div className="hv3-hack-main">
            <span className="hv3-label">YUKTI ’27 · Hackathon</span>
            <h2 className="hv3-hack-title">Hackathon</h2>
            <p className="hv3-hack-sub">
              {(hackathon && hackathon.domain) || 'AI for Business Reinvention'} · teams of 2–3 ·
              open to engineering students
            </p>
            <p className="hv3-hack-status">
              <span className="hv3-status-mark" aria-hidden="true" />
              Registration {registrationStatus.toLowerCase()} · {(hackathon && hackathon.duration) || '12 hours'} ·{' '}
              {hackathon && hackathon.scheduleMeta && hackathon.scheduleMeta.date
                ? oneDay(hackathon.scheduleMeta.date)
                : '29 January 2027'}
            </p>
          </div>

          <div className="hv3-hack-side">
            <div className="hv3-hack-prize">
              <span>Prize pool</span>
              <strong>{(hackathon && hackathon.prizes) || '₹50,000'}</strong>
            </div>
            <div className="hv3-hack-actions">
              <button className="hv3-btn" onClick={onHackathon}>Enter the Hackathon</button>
              <button className="hv3-hack-link" onClick={onHackathonBrief || onHackathon}>
                Read the brief <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Venue and contact ────────────────────────────────── */}
      <section className="hv3-section hv3-venue" id="venue">
        <div className="hv3-wrap hv3-venue-grid">
          <div>
            <span className="hv3-label">Venue</span>
            <p className="hv3-venue-address">{venue}</p>
          </div>
          <div>
            <span className="hv3-label">Questions</span>
            <p className="hv3-venue-contact">
              <a href="mailto:yukti@tsm.ac.in">yukti@tsm.ac.in</a>
              <br />
              Events team: <a href="tel:+917871658505">Naveen Raj R S · 78716 58505</a>
            </p>
          </div>
        </div>
      </section>

      {openEvent && <EventSheet event={openEvent} onClose={() => setOpenEvent(null)} />}
    </div>
  )
}
