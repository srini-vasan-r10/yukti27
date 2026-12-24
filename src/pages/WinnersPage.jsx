import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ResultsGate from '../components/ResultsGate'
import { lastGoodResults, sameResults, subscribeAnnouncements, subscribeResults } from '../utils/resultsStore'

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
// How long a special announcement holds the wall before the loop takes over again.
const ANNOUNCE_MS = 15000
// The mark card closes on its own black before an announcement takes the wall:
// a short beat with nothing on screen, so the letter close and the announcement
// never share a frame.
const BLACK_BEAT_MS = 350
// The hackathon card types itself out, one glyph at a time, at a human pace:
// short gaps through ordinary letters, a beat after a space, a capital or a
// punctuation mark, the odd quick double and the odd hesitation. The rhythm is
// seeded by character position, so a re-render never reshuffles it.
const TYPE_GAP = 0.3
// The beat between the last glyph of the command and the console answering it,
// and how long after that the trophy starts drawing. Nothing else on the card
// is visible before `entered`, so the card is bare apart from the prompt.
const ENTER_BEAT = 0.35
const ART_LEAD = 0.06
// fastfetch prints its logo line by line; the trophy draws the same way.
const ART_LINE_STEP = 0.05
const jitter = (i) => {
  const x = Math.sin(i * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
function humanLine(text, start, mistake) {
  const chars = [...String(text || '')]
  const items = []
  let t = start
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]
    let gap = 0.062 + jitter(i) * 0.022
    if (ch === ' ') gap += 0.045
    if (/[A-Z]/.test(ch)) gap += 0.028
    if (/[\u20b9:,.'\-]/.test(ch)) gap += 0.032
    if (jitter(i + 99) < 0.1) gap = 0.02
    if (jitter(i + 7) < 0.05) gap += 0.085
    t += gap
    if (mistake && i === mistake.index) {
      // a wrong key, a held beat, backspace, then the right one
      items.push({ ch: mistake.wrong, at: t, until: t + mistake.hold, kind: 'wrong' })
      t += mistake.hold + 0.08
    }
    items.push({ ch, at: t, kind: 'char' })
  }
  return { items, end: t }
}
function typePlan(entries, start = 0.5) {
  let t = start
  const plan = {}
  for (const entry of entries) {
    const line = humanLine(entry.text, t, entry.mistake)
    plan[entry.key] = line
    t = line.end + TYPE_GAP
  }
  plan.end = t
  return plan
}
// One glyph at a time, on its own delay, so a line always finishes on its last
// character. The typo is its own span: it appears, holds, then goes away.
const Typed = ({ line }) => (
  <>
    {(line?.items || []).map((item, i) =>
      item.kind === 'wrong' ? (
        <span
          key={i}
          className="wk-char is-wrong"
          style={{
            animationDelay: `${item.at}s`,
            animationDuration: `${Math.max(0.05, item.until - item.at)}s`,
          }}
        >
          {item.ch}
        </span>
      ) : (
        <span key={i} className="wk-char" style={{ animationDelay: `${item.at}s` }}>
          {item.ch === ' ' ? '\u00a0' : item.ch}
        </span>
      ),
    )}
  </>
)
const TROPHY = [
  { text: '      .------------.', tone: 'g' },
  { text: '      |            |', tone: 'g' },
  { text: '      |            |', tone: 'g' },
  { text: '      \\            /', tone: 'g' },
  { text: '       \\          /', tone: 'g' },
  { text: "        '--------'", tone: 'g' },
  { text: '           \\  /', tone: 's' },
  { text: '            ||', tone: 's' },
  { text: "          .-''-.", tone: 's' },
  { text: '         /      \\', tone: 's' },
  { text: "        '--------'", tone: 's' },
]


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
function MarkLayer({ active, paused, elapsed = 0, duration = 0, onClipLength }) {
  const videoRef = useRef(null)
  const [clipReady, setClipReady] = useState(false)

  // Nothing of the mark exists while an event slide is on screen: the video
  // element is only in the page for the length of its own gap. The file is
  // fetched into the browser's cache once, as bytes, with no element playing or
  // buffering behind a slide.
  useEffect(() => {
    const warm = fetch('/yukti-mark-loop.mp4', { cache: 'force-cache' })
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

  // The close of the card: once the medallion has finished its pulses and
  // glows, it fades out and the name spells itself in, one letter at a time.
  // It all happens inside the card's own time, so the rotation is not stretched.
  const outro = active && duration > 0 && elapsed >= Math.max(0, duration - 2100)
  const letters = 'YUKTI ’27'.split('')

  return (
    <div className={`wk-mark-layer${active ? ' is-on' : ''}`} aria-hidden={!active}>
      <div className={`wk-logo-wrap${clipReady ? ' is-video' : ''}${outro ? ' is-outro' : ''}`}>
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
            <source src="/yukti-mark-loop.mp4" type="video/mp4" />
          </video>
        )}
      </div>
      <div className={`wk-mark-outro${outro ? ' is-on' : ''}`} aria-hidden="true">
        <span className="wk-mark-letters">
          {letters.map((ch, i) => (
            <span
              key={`${ch}-${i}`}
              className="wk-mark-letter"
              style={{ animationDelay: `${(0.45 + i * 0.1).toFixed(2)}s` }}
            >
              {ch === ' ' ? '\u00A0' : ch}
            </span>
          ))}
        </span>
      </div>
    </div>
  )
}

function Deck({ onBackToHome }) {
  const [data, setData] = useState(() => lastGoodResults())
  const [announcement, setAnnouncement] = useState(null)
  const [announceLeaving, setAnnounceLeaving] = useState(false)
  // The hackathon gets the console treatment; every other arena gets the nebula.
  const isTerminal = /hackathon/i.test(announcement?.event_title || '') || announcement?.event_id === 'hackathon-nexus'
  const termPlace = announcement?.position === 'runner_up' ? 'RUNNER-UP' : 'WINNER'
  // The command is typed first and nothing else is on the card while it is
  // being typed: the console only answers once it has been entered. ENTER_BEAT
  // is the pause between the last glyph and the moment the command lands.
  const termPlan = (() => {
    const prompt = typePlan([
      { key: 'prompt', text: 'yukti@tsm:~$ hackathon --results', mistake: { index: 19, wrong: 'r', hold: 0.46 } },
    ])
    const entered = prompt.prompt.end + ENTER_BEAT
    const out = typePlan(
      [
        { key: 'head', text: 'Hackathon Results' },
        { key: 'place', text: termPlace },
        { key: 'team', text: announcement?.team_name || '' },
        { key: 'college', text: 'COLLEGE' },
        { key: 'collegeValue', text: announcement?.college || '' },
      ],
      entered + ART_LEAD,
    )
    return { ...prompt, ...out, entered }
  })()
  // Which announcements this screen has already shown. Kept per browser so a
  // reload, a second screen or a double press never replays one.
  // A pressed announcement waits here until a mark card has played out, and
  // the deck remembers that the loop still owes the next slide once it is done.
  const pendingAnnouncement = useRef(null)
  const advanceAfterAnnouncement = useRef(false)
  const gateAnnouncement = useRef(null)
  // Fresh results wait here until the mark card is up: a poll can change the
  // data, but never the card the room is reading.
  const pendingData = useRef(null)
  const shownAnnouncements = useRef(null)
  if (shownAnnouncements.current === null) {
    try {
      const held = JSON.parse(localStorage.getItem('yk27.announce.seen') || '[]')
      shownAnnouncements.current = new Set(Array.isArray(held) ? held.map(String) : [])
    } catch {
      shownAnnouncements.current = new Set()
    }
  }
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

  // The results keep arriving in the background: on a timer, when the window
  // comes back into focus, and when the tab becomes visible again. Nothing is
  // unmounted and nothing shows a loading state - the slide on screen stays
  // exactly where it is until a newer answer is actually different.
  useEffect(() => {
    let stopped = false
    let received = false
    const hasData = { current: false }
    const off = subscribeResults({
      sample: false,
      onData: (next) => {
        if (stopped) return
        received = true
        setError('')
        // The first answer paints; after that a new answer waits for the mark
        // card, so the slide on the wall never changes under the room's eyes.
        if (!hasData.current) {
          hasData.current = true
          setData(next)
          return
        }
        setData((current) => {
          if (sameResults(current, next)) return current
          pendingData.current = next
          return current
        })
      },
    })
    // Nothing on screen at all is the only case worth an error: a browser that
    // has never read the results and cannot reach them.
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

  const events = useMemo(() => (Array.isArray(data?.events) ? data.events : []), [data])
  // Schedule order, rotated to a starting point that spreads the results out.
  // Announcements are polled far faster than the results: one of these is meant
  // to interrupt the loop while the room is watching, so four seconds is the
  // outside. The results themselves keep their slower twenty-five.
  useEffect(() => {
    let stopped = false
    const off = subscribeAnnouncements({
      onAnnouncement: (rows) => {
        if (stopped) return
        // Queued, never cut in: the slide on the wall finishes in full, the mark
        // card plays, and only then does the announcement take over.
        const next = rows.find((row) => row && row.id != null && !shownAnnouncements.current.has(String(row.id)))
        if (!next) return
        shownAnnouncements.current.add(String(next.id))
        try {
          localStorage.setItem('yk27.announce.seen', JSON.stringify([...shownAnnouncements.current].slice(-60)))
        } catch {
          /* private mode: it still plays, it just cannot remember across reloads */
        }
        if (!pendingAnnouncement.current) pendingAnnouncement.current = next
      },
    })
    return () => {
      stopped = true
      off()
    }
  }, [])

  // New results are folded in while the mark card is on the wall: nothing on
  // screen can change, and the next slide arrives already carrying them.
  useEffect(() => {
    if (phase !== 'logo') return
    const next = pendingData.current
    if (!next) return
    pendingData.current = null
    setData(next)
  }, [phase])

  // The black beat: the mark card has closed, nothing is on screen, and after a
  // short pause the announcement takes the wall from there.
  useEffect(() => {
    if (phase !== 'gate') return undefined
    const id = setTimeout(() => {
      const next = gateAnnouncement.current
      gateAnnouncement.current = null
      if (next) setAnnouncement(next)
    }, BLACK_BEAT_MS)
    return () => clearTimeout(id)
  }, [phase])

  // It holds, then it leaves. The loop clock is frozen for the whole thing, so
  // the slide underneath carries on from the same point when it goes.
  useEffect(() => {
    if (!announcement) return undefined
    const hold = setTimeout(() => setAnnounceLeaving(true), ANNOUNCE_MS)
    const leave = setTimeout(() => {
      setAnnouncement(null)
      setAnnounceLeaving(false)
      // The slide that was held back by the announcement starts now.
      if (advanceAfterAnnouncement.current) {
        advanceAfterAnnouncement.current = false
        setElapsed(0)
        setPhase('event')
        setIndex((current) => (current + 1) % total)
      }
    }, ANNOUNCE_MS + 700)
    return () => {
      clearTimeout(hold)
      clearTimeout(leave)
    }
  }, [announcement])

  // The rotation is frozen the first time results arrive, by event id, so a
  // background pull can never re-rotate the deck under the room's eyes. An
  // arena that turns up later joins the loop only while the mark card is up,
  // which is the one moment nothing is being read off the screen.
  const orderIdsRef = useRef([])
  const [orderTick, setOrderTick] = useState(0)
  const order = useMemo(() => {
    const ids = orderIdsRef.current
    if (ids.length === 0 || events.length === 0) return []
    const byId = new Map(events.map((event) => [event.id, event]))
    return ids.map((id) => byId.get(id)).filter(Boolean)
  }, [events, orderTick])
  useEffect(() => {
    if (events.length === 0) return
    const ids = orderIdsRef.current
    if (ids.length === 0) {
      const start = loopStart(events)
      orderIdsRef.current = [...events.slice(start), ...events.slice(0, start)].map((event) => event.id)
      setOrderTick((n) => n + 1)
      return
    }
    const known = new Set(ids)
    const extra = events.filter((event) => !known.has(event.id)).map((event) => event.id)
    if (extra.length > 0 && phase === 'logo') {
      orderIdsRef.current = [...ids, ...extra]
      setOrderTick((n) => n + 1)
    }
  }, [events, phase])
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
  const paused = manualPaused || tabHidden || !focused || Boolean(announcement) || phase === 'gate'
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
          // The mark card has played out. A waiting announcement takes the wall
          // here, over the mark card, and the next slide is not mounted until it
          // is gone - so no other arena's card can appear for even one frame.
          const waiting = pendingAnnouncement.current
          if (waiting) {
            pendingAnnouncement.current = null
            advanceAfterAnnouncement.current = true
            setAnnounceLeaving(false)
            // Nothing on the wall for a beat: the card is gone, the next slide
            // is not mounted, and the announcement comes up out of that black.
            gateAnnouncement.current = waiting
            setPhase('gate')
            return 0
          }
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
        <MarkLayer active={phase === 'logo'} paused={paused} elapsed={elapsed} duration={duration} onClipLength={setMarkMs} />

        {announcement && (
          <div
            className={`wk-announce${announceLeaving ? ' is-leaving' : ''}${isTerminal ? ' is-terminal' : ''}`}
            data-place={announcement.position === 'runner_up' ? 'runner-up' : 'winner'}
            role="status"
            aria-live="polite"
          >
            {isTerminal ? (
              /* The hackathon reads as his console, not as a stage card: a prompt
                 types itself, the header prints, and the result arrives as a
                 fastfetch-style block - label column, value column - with a
                 cursor blinking at the end. Monospace, gold on black, no nebula.
                 Everything animates on clip-path and opacity, so nothing on this
                 card is laid out or repainted per frame. */
              <>
                <video
                  className="wk-term-glow"
                  src="/announce-morph.mp4"
                  poster="/announce-morph-poster.png"
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="auto"
                  aria-hidden="true"
                />
                <div className="wk-term">
                <div className="wk-term-chrome" aria-hidden="true">
                  <span /><span /><span />
                  <em>yukti@tsm — results</em>
                </div>
                <div className="wk-term-body">
                  <p className="wk-term-prompt">
                    <Typed line={termPlan.prompt} />
                  </p>
                  <p className="wk-term-head">
                    <Typed line={termPlan.head} />
                  </p>
                  <div className="wk-term-cols">
                    <pre className="wk-term-art" aria-hidden="true">
                      {TROPHY.map((line, i) => (
                        <span
                          key={i}
                          className={line.tone === 's' ? 'is-silver' : undefined}
                          style={{ animationDelay: `${(termPlan.entered + i * ART_LINE_STEP).toFixed(3)}s` }}
                        >
                          {line.text}
                        </span>
                      ))}
                    </pre>
                    <div className="wk-term-grid">
                      <span className="wk-term-label">
                        <Typed line={termPlan.place} />
                      </span>
                      <span className="wk-term-value is-big">
                        <Typed line={termPlan.team} />
                      </span>
                      {announcement.college ? (
                        <>
                          <span className="wk-term-label">
                            <Typed line={termPlan.college} />
                          </span>
                          <span className="wk-term-value">
                            <Typed line={termPlan.collegeValue} />
                          </span>
                        </>
                      ) : null}
                      <span aria-hidden="true" />
                      <span
                        className="wk-term-caret"
                        aria-hidden="true"
                        style={{ animationDelay: `${termPlan.end}s` }}
                      >
                        █
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              </>
            ) : (
              <>
            <video
              className="wk-announce-glow"
              src={announcement.position === 'runner_up' ? '/announce-morph-silver.mp4' : '/announce-morph.mp4'}
              poster={announcement.position === 'runner_up' ? '/announce-morph-silver-poster.png' : '/announce-morph-poster.png'}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
            />
            <div className="wk-announce-body">
              <p className="wk-announce-event">{announcement.event_title}</p>
              <p className="wk-announce-place">
                {announcement.position === 'runner_up'
                  ? 'Runner-up'
                  : announcement.position === 'third'
                    ? 'Third place'
                    : 'Winner'}
              </p>
              <h1
                className={`wk-announce-team${
                  String(announcement.team_name || '').length > 26
                    ? ' is-long'
                    : String(announcement.team_name || '').length > 16
                      ? ' is-medium'
                      : ''
                }`}
              >
                {announcement.team_name}
              </h1>
              {announcement.college ? <p className="wk-announce-college">{announcement.college}</p> : null}
            </div>
              </>
            )}
          </div>
        )}

        {/* The slide clock, as a ring: the outline traces round as the card runs
            out and closes exactly when it is due to advance. Only the stroke
            fills - the inside stays empty. It reads `elapsed`, so it freezes
            with the clock during an announcement and carries on in step. */}
        <div className={`wk-ring${paused ? ' is-paused' : ''}${phase === 'gate' ? ' is-hidden' : ''}`} aria-hidden="true">
          <svg viewBox="0 0 64 64" width="72" height="72">
            <circle className="wk-ring-track" cx="32" cy="32" r="26" />
            <circle
              className="wk-ring-fill"
              cx="32"
              cy="32"
              r="26"
              style={{ strokeDasharray: 163.36, strokeDashoffset: 163.36 * (1 - progress) }}
            />
          </svg>
        </div>

        {/* No label on the card: the ring below is the whole read-out, and a
            tap anywhere on the wall still pauses and resumes. */}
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
