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
 * Controls: tap or click anywhere pauses and resumes, in place, keeping the
 * slide and its elapsed time, and the corner control says which state it is in.
 * Arrows (or a swipe on a touch screen) step back and forward, Space pauses and
 * resumes, Escape leaves. Stepping by hand skips the mark card. It also pauses
 * itself while the tab is hidden or the window is blurred, and picks up where it
 * left off.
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
 * The 22 arenas keep schedule order. Rotating a loop cannot change the gaps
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
 * then or if the clip will not play, so the card is never blank.
 *
 * The clip is the reveal, so the card drives it rather than the other way round:
 * it starts on its first frame the moment the card comes up, the two hands
 * approach and touch, the clip holds on the contact frame for a beat, and only
 * then does the flare and the crest arrive. It never runs while the card is
 * away, so nobody ever walks in halfway through the reveal. The clip's own
 * length sets how long the card is up.
 */
function MarkLayer({ active, paused, onClipLength }) {
  const videoRef = useRef(null)
  const [clipReady, setClipReady] = useState(false)

  // Nothing of the mark exists while an event slide is on screen: the video
  // element is only in the page for the length of its own gap. The file is
  // fetched into the browser's cache once, as bytes, with no element playing or
  // buffering behind a slide.
  useEffect(() => {
    const warm = fetch('/yukti-mark-loop.webm', { cache: 'force-cache' })
    if (warm && typeof warm.catch === 'function') warm.catch(() => {})
  }, [])

  useEffect(() => {
    if (!active) setClipReady(false)
  }, [active])

  // A new card means a new element, and it starts on its first frame.
  useEffect(() => {
    const video = videoRef.current
    if (!video || !active) return
    try {
      video.currentTime = 0
    } catch {
      /* not seekable yet: it starts at the beginning anyway */
    }
    const attempt = video.play?.()
    if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {})
  }, [active])

  // Pausing the deck freezes the clip with it, and resuming carries on from
  // where it was rather than starting the reveal over.
  useEffect(() => {
    const video = videoRef.current
    if (!video || !active) return
    if (paused) {
      video.pause()
      return
    }
    const attempt = video.play?.()
    if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {})
  }, [paused, active])

  return (
    <div className={`wk-mark-layer${active ? ' is-on' : ''}`} aria-hidden={!active}>
      <div className={`wk-logo-wrap${clipReady ? ' is-video' : ''}`}>
        <img src="/yukti-logo.webp" alt="YUKTI ’27" className="wk-logo-img" />
        {active && (
          <video
            ref={videoRef}
            className="wk-mark-video"
            poster="/yukti-mark-poster.png"
            muted
            playsInline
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
        )}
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
  // Paused by hand: the corner control and a tap on the card both toggle this.
  const [manualPaused, setManualPaused] = useState(false)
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

  /** Pause or resume where it is: the slide keeps its place on the clock. */
  const togglePaused = useCallback(() => setManualPaused((value) => !value), [])

  // The clock. It only accumulates while nothing is holding it, so a slide that
  // was paused at 3.2s carries on from 3.2s rather than restarting.
  const paused = manualPaused || tabHidden || !focused
  useEffect(() => {
    if (!wide || paused || total === 0) return undefined
    // The clock follows the wall, not the number of ticks: a browser that
    // throttles timers in the background must not slow the deck down, and a
    // busy machine must not stretch a ten-second slide into twenty.
    let last = performance.now()
    const id = setInterval(() => {
      const now = performance.now()
      const delta = Math.max(0, now - last)
      last = now
      setElapsed((ms) => {
        const next = ms + delta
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

  // Keys: arrows step, Space pauses and resumes, Escape leaves.
  useEffect(() => {
    if (!wide) return undefined
    const onKey = (e) => {
      const onButton = document.activeElement && document.activeElement.tagName === 'BUTTON'
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault()
        step(1)
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault()
        step(-1)
      } else if (e.key === ' ' || e.key === 'k') {
        // A focused button already answers Space itself.
        if (onButton) return
        e.preventDefault()
        togglePaused()
      } else if (e.key === 'Escape') {
        onBackToHome?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [wide, step, togglePaused, onBackToHome])

  // A swipe steps; a tap toggles pause. The tap is handled here rather than by
  // the click, because a touch screen fires both and one tap must not do two
  // things.
  const touchRef = useRef({ x: 0, y: 0, t: 0 })
  const onTouchStart = useCallback((e) => {
    const touch = e.touches?.[0]
    if (!touch) return
    touchRef.current = { x: touch.clientX, y: touch.clientY, t: Date.now() }
  }, [])
  const onTouchEnd = useCallback(
    (e) => {
      const touch = e.changedTouches?.[0]
      const start = touchRef.current
      if (!touch || !start.t) return
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      touchRef.current = { x: 0, y: 0, t: 0 }
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        step(dx < 0 ? 1 : -1)
      } else if (Math.abs(dx) < 14 && Math.abs(dy) < 14) {
        togglePaused()
      }
    },
    [step, togglePaused],
  )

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
      onClick={() => togglePaused()}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      role="presentation"
    >
      <div className="wk-canvas" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {phase === 'event' && (
          <Slide key={`event-${index}`} event={event} index={index} total={total} dayText={dayLabel(event.date)} />
        )}
        <MarkLayer active={phase === 'logo'} paused={paused} onClipLength={setMarkMs} />

        <div
          className={`wk-progress${phase === 'logo' ? ' is-logo' : ''}${paused ? ' is-paused' : ''}`}
          aria-hidden="true"
        >
          <div className="wk-progress-fill" style={{ transform: `scaleX(${progress})` }} />
        </div>

        {/* The label and the control are the same thing: it always says which
            state the deck is in, and it is always the way out of that state. */}
        <button
          type="button"
          className={`wk-toggle${paused ? ' is-paused' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            togglePaused()
          }}
          aria-pressed={paused}
          aria-label={paused ? 'Resume the slide show' : 'Pause the slide show'}
        >
          {paused ? (
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
            </svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="7" y="5.5" width="3.4" height="13" fill="currentColor" />
              <rect x="13.6" y="5.5" width="3.4" height="13" fill="currentColor" />
            </svg>
          )}
          <span>{paused ? 'Paused · tap to resume' : phase === 'logo' ? 'Auto-advancing' : 'Auto-advancing · 10s'}</span>
        </button>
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
