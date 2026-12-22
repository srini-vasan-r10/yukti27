import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ResultsGate from '../components/ResultsGate'
import { loadResults } from '../utils/resultsStore'

/**
 * YUKTI — results, as slides.
 *
 * One event per slide, ten seconds each, with the animated mark between
 * them, looping. The slides run in the same order the events sit in
 * public/results.json, which is the schedule order, so the deck runs 1:1 with
 * the schedule.
 *
 * Built for a 42-inch screen on a wall read from about ten feet: a fixed
 * 1920x1080 canvas scaled to the window, so a laptop shows the same design as
 * the TV. No site chrome, no nav.
 *
 * The data lives in public/results.json so the committee can edit it as a file;
 * the page reads it on load. An event with no result yet gets a quiet line
 * saying the result is awaited, never a made-up name.
 *
 * Controls: click or Right steps straight to the next event, Left steps back,
 * Escape leaves. Stepping by hand skips the logo card, since whoever is driving
 * it does not need the interstitial. It pauses while the pointer is over it,
 * while the tab is hidden and while the window is blurred, and picks up where
 * it left off.
 *
 * It is not a public page. The address lives in site_config beside the console's
 * (key: winners_path), it is linked from nowhere, kept out of the sitemap,
 * disallowed in robots.txt and noindex, and the page itself opens only for an
 * account that already holds a console role. Everyone else gets a sign-in card.
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const EVENT_MS = 10000
const LOGO_MS = 5000
const TICK_MS = 50

function dayLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return ''
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}

const filled = (value) => Boolean(value && String(value).trim())

const hasResult = (event) => filled(event?.winner?.name) || filled(event?.runnerUp?.name)

/**
 * The 22 events keep schedule order. Rotating a loop cannot change the gaps
 * between the slides that carry results - the gap set is the same wherever the
 * loop starts - so the start is chosen to open the deck on the first event that
 * already has a result, which puts the earliest result first and the longest
 * result-free stretch at the end of the loop. Until something is in, that is
 * the first event.
 */
function loopStart(events) {
  const first = events.findIndex(hasResult)
  return first > 0 ? first : 0
}

function Slide({ event, index, total, dayText }) {
  const winner = event.winner || {}
  const runnerUp = event.runnerUp || {}
  const kind = event.type === 'cul' ? 'Cultural' : event.type === 'man' ? 'Management' : ''
  const facts = [dayText, event.time, filled(event.venue) ? event.venue : 'Venue awaited'].filter(Boolean)
  const results = [
    filled(winner.name) ? { label: 'Winner', name: winner.name, college: winner.college } : null,
    filled(runnerUp.name) ? { label: 'Runner-up', name: runnerUp.name, college: runnerUp.college } : null,
  ].filter(Boolean)

  return (
    <div className="wk-slide">
      <div className="wk-slide-head">
        <span className="wk-kicker">YUKTI ’27 · Results</span>
        <span className="wk-count">
          {String(index + 1).padStart(2, '0')} <span>/ {String(total).padStart(2, '0')}</span>
        </span>
      </div>

      <div className="wk-slide-body">
        {kind && <span className="wk-kind">{kind}</span>}
        <h1 className="wk-title">{event.title}</h1>
        <p className="wk-facts">
          {facts.map((fact, i) => (
            <span key={i} className="wk-fact">
              {fact}
            </span>
          ))}
        </p>

        {results.length === 0 ? (
          <p className="wk-awaited">Result awaited</p>
        ) : (
          <div className={`wk-places${results.length === 1 ? ' is-single' : ''}`}>
            {results.map((result) => (
              <div className="wk-place" key={result.label}>
                <span className="wk-place-label">{result.label}</span>
                <span className="wk-place-name">{result.name}</span>
                {filled(result.college) && <span className="wk-place-meta">{result.college}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * The mark, between events.
 *
 * It is an animated reveal when the clip is there, and the still crest until
 * then or if the clip will not play, so the card is never blank. The video stays
 * mounted for the whole run and keeps looping; the card only shows or hides it,
 * so the animation never restarts and never stops between events. The clip's own
 * length sets how long the card is up.
 */
function MarkLayer({ active, onClipLength }) {
  const videoRef = useRef(null)
  const [clipReady, setClipReady] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    // Some browsers ignore the autoplay attribute until play() is asked for.
    const attempt = video.play?.()
    if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {})
  }, [])

  return (
    <div className={`wk-mark-layer${active ? ' is-on' : ''}`} aria-hidden={!active}>
      <div className={`wk-logo-wrap${clipReady ? ' is-video' : ''}`}>
        <img src="/yukti-logo.webp" alt="YUKTI ’27" className="wk-logo-img" />
        <video
          ref={videoRef}
          className="wk-mark-video"
          poster="/yukti-mark-poster.png"
          muted
          playsInline
          autoPlay
          loop
          preload="auto"
          disablePictureInPicture
          onLoadedMetadata={(e) => {
            const seconds = e.currentTarget.duration
            if (Number.isFinite(seconds) && seconds > 1 && seconds < 20) onClipLength?.(Math.round(seconds * 1000))
          }}
          onCanPlay={() => setClipReady(true)}
          onError={() => setClipReady(false)}
        >
          <source src="/yukti-mark-loop.webm" type="video/webm" />
          <source src="/yukti-mark-loop.mp4" type="video/mp4" />
        </video>
      </div>
    </div>
  )
}

function Deck({ onBackToHome }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState('event')
  const [elapsed, setElapsed] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [tabHidden, setTabHidden] = useState(false)
  const [focused, setFocused] = useState(true)
  // The deck is drawn on a fixed 1920x1080 canvas and scaled to fit whatever it
  // is opened on, so the TV at the venue and a laptop show the same design.
  const [scale, setScale] = useState(1)
  // How long the mark card is up: the clip's own length once it reports one.
  const [markMs, setMarkMs] = useState(LOGO_MS)

  // Desktop only, as asked: the slides are made for a projector, and the phone
  // view of the rest of the site is not touched by this page at all.
  const [wide, setWide] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 821px)').matches,
  )

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 821px)')
    const onChange = (event) => setWide(event.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / 1920, window.innerHeight / 1080))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  useEffect(() => {
    let cancelled = false
    loadResults({ sample: false })
      .then((json) => {
        if (!cancelled) setData(json)
      })
      .catch(() => {
        if (!cancelled) setError('The results could not be read just now.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const events = useMemo(() => (Array.isArray(data?.events) ? data.events : []), [data])
  // Schedule order, rotated to a starting point that spreads the results out.
  const order = useMemo(() => {
    if (events.length === 0) return []
    const start = loopStart(events)
    return [...events.slice(start), ...events.slice(0, start)]
  }, [events])
  const total = order.length
  const duration = phase === 'logo' ? markMs : EVENT_MS

  /** By hand: straight to the next event, never through the logo card. */
  const step = useCallback(
    (delta) => {
      if (!total) return
      setPhase('event')
      setElapsed(0)
      setIndex((current) => (current + delta + total) % total)
    },
    [total],
  )

  // The clock. It only accumulates while nothing is holding it, so a slide that
  // was paused at 3.2s carries on from 3.2s rather than restarting.
  const paused = hovered || tabHidden || !focused
  useEffect(() => {
    if (!wide || paused || total === 0) return undefined
    const id = setInterval(() => {
      setElapsed((ms) => {
        const next = ms + TICK_MS
        if (next < duration) return next
        // Event over: show the mark. Mark over: the next event.
        if (phase === 'event') setPhase('logo')
        else {
          setPhase('event')
          setIndex((current) => (current + 1) % total)
        }
        return 0
      })
    }, TICK_MS)
    return () => clearInterval(id)
  }, [wide, paused, total, phase, duration])

  // Pause when the tab goes away or the window loses focus.
  useEffect(() => {
    const onVisibility = () => setTabHidden(document.visibilityState === 'hidden')
    const onBlur = () => setFocused(false)
    const onFocus = () => setFocused(true)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  // Hand stepping: click, arrows, Escape out.
  useEffect(() => {
    if (!wide) return undefined
    const onKey = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault()
        step(1)
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault()
        step(-1)
      } else if (e.key === 'Escape') {
        onBackToHome?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [wide, step, onBackToHome])

  // No scrolling behind the deck.
  useEffect(() => {
    if (!wide) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [wide])

  if (!wide) {
    return (
      <div className="subpage-wrapper" style={{ background: 'var(--bg)', position: 'relative' }}>
        <div className="blueprint-top-bar">
          <button className="back-breadcrumb-btn" onClick={onBackToHome}>
            ← Return to YUKTI ’27 Confluence
          </button>
        </div>
        <div className="blueprint-container" style={{ maxWidth: '560px' }}>
          <h1 style={{ fontSize: '1.5rem', margin: '6px 0 8px' }}>Results &amp; schedule</h1>
          <p style={{ color: '#b6a8cb' }}>
            This page runs as a slide show on a projector. Open it on a computer to see it.
          </p>
        </div>
      </div>
    )
  }

  if (error || !data || total === 0) {
    return (
      <div className="wk-stage">
        <p className="wk-error">{error || (data ? 'Nothing in the results file yet.' : 'Loading…')}</p>
      </div>
    )
  }

  const event = order[index]
  const progress = Math.min(1, elapsed / duration)

  return (
    <div
      className="wk-stage"
      onClick={() => step(1)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      role="presentation"
    >
      <div className="wk-canvas" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {phase === 'event' && (
          <Slide key={`event-${index}`} event={event} index={index} total={total} dayText={dayLabel(event.date)} />
        )}
        <MarkLayer active={phase === 'logo'} onClipLength={setMarkMs} />

        <div className={`wk-progress${phase === 'logo' ? ' is-logo' : ''}`} aria-hidden="true">
          <div className="wk-progress-fill" style={{ transform: `scaleX(${progress})` }} />
        </div>
        {phase === 'event' && <div className="wk-hint">{paused ? 'Paused' : 'Auto-advancing · 10s'}</div>}
      </div>
    </div>
  )
}

export default function WinnersPage({ onBackToHome }) {
  return (
    <ResultsGate>
      <Deck onBackToHome={onBackToHome} />
    </ResultsGate>
  )
}
