import React, { useCallback, useEffect, useRef, useState } from 'react'
import { onGlitchBurst } from '../utils/glitchBus'

/**
 * YUKTI ’27 — the glitch treatment for the hackathon.
 *
 * Clean and normal by default. On a mouse hover the mention gets a small box
 * drawn around it, an RGB split and a scanline burst, and then the words
 * scramble: character by character they flip into crypto-looking glyphs, hold
 * there a moment, then the real text shows for a split second before it
 * randomises again. It reads as encryption, not as a fade, and it never
 * settles while the pointer is on it.
 *
 * Touch and keyboard: no-op. On a phone the text is simply the text, and
 * nothing is hidden behind a hover that cannot happen.
 * Reduced motion: the box still appears on hover so the state is visible, but
 * there is no flicker and no scrambling - the words stay readable.
 */

const GLYPHS = '0123456789abcdefABCDEFxX{}[]<>/\\|=+-*_#@$%&:;.,?~^'

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const canHover = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

/**
 * Mobile view: no hover exists there, so the mention glitches on its own. The
 * phone reads the width, and a touch device also counts even when the phone is
 * showing the site in its desktop mode (which reports no hover, coarse pointer).
 */
const isMobileView = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(max-width: 767px)').matches ||
    window.matchMedia?.('(hover: none) and (pointer: coarse)').matches)

const AMBIENT_EVERY = 5500 // ms between bursts on a phone
const AMBIENT_SCRAMBLE = 1500 // ms of scrambling inside a burst

const randomGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]

/** Scrambles every character except spaces, so the word shape survives. */
const scrambleOf = (text) =>
  text
    .split('')
    .map((char) => (char === ' ' ? ' ' : randomGlyph()))
    .join('')

/** One tick of the scramble: a few characters flip to new glyphs, in place. */
const flipSome = (glyphs, source) => {
  const next = [...glyphs]
  const flips = 1 + Math.floor(Math.random() * Math.max(1, Math.ceil(source.length / 4)))
  for (let i = 0; i < flips; i += 1) {
    const at = Math.floor(Math.random() * next.length)
    if (source[at] !== ' ') next[at] = randomGlyph()
  }
  return next
}

const TICK = 55 // ms per character flip
const SCRAMBLE_TICKS = 20 // ~1.1s of flipping
const REVEAL_TICKS = 4 // ~0.2s of the real text, then it randomises again

export default function GlitchText({
  text,
  as: Tag = 'span',
  className = '',
  box = true,
  children,
  ...rest
}) {
  const value = typeof text === 'string' ? text : typeof children === 'string' ? children : ''
  const [phase, setPhase] = useState('idle') // idle | box | scramble
  const [shown, setShown] = useState(value)
  const timers = useRef([])

  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }

  // Development only: ?glitch=box or ?glitch=scramble pins the effect open so it
  // can be captured in a screenshot. It is stripped from the production build.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const forced = new URLSearchParams(window.location.search).get('glitch')
    if (forced !== 'box' && forced !== 'scramble') return
    setPhase(forced)
    if (forced === 'scramble') setShown(scrambleOf(value))
    // Bring the section into frame for the capture.
    document.documentElement.style.scrollBehavior = 'auto'
    if (!document.getElementById('capture-only-reveal')) {
      const shotStyle = document.createElement('style')
      shotStyle.id = 'capture-only-reveal'
      shotStyle.textContent = '.reveal{opacity:1 !important;transform:none !important}'
      document.head.appendChild(shotStyle)
    }
    const pin = setInterval(() => {
      const target = document.getElementById('hackathon')
      if (target) target.scrollIntoView({ block: 'center', behavior: 'auto' })
    }, 250)
    setTimeout(() => clearInterval(pin), 9000)
    const bring = () => {
      const target = document.getElementById('hackathon')
      if (!target) return
      target.scrollIntoView({ block: 'start', behavior: 'instant' })
      window.scrollBy(0, -120)
    }
    ;[300, 900, 1600, 2400, 3200].forEach((ms) => setTimeout(bring, ms))
  }, [value])

  useEffect(() => () => clearTimers(), [])
  useEffect(() => setShown(value), [value])

  // The scramble itself: flipping glyphs, a beat of the real text, then round
  // again, for as long as the mention is held.
  useEffect(() => {
    if (phase !== 'scramble' || reducedMotion()) return undefined
    let glyphs = scrambleOf(value).split('')
    let tick = 0
    const id = setInterval(() => {
      tick += 1
      const step = tick % (SCRAMBLE_TICKS + REVEAL_TICKS)
      if (step === 0) {
        glyphs = scrambleOf(value).split('')
        setShown(glyphs.join(''))
        return
      }
      if (step >= SCRAMBLE_TICKS) {
        setShown(value) // the split-second of the real text
        return
      }
      glyphs = flipSome(glyphs, value)
      setShown(glyphs.join(''))
    }, TICK)
    return () => clearInterval(id)
  }, [phase, value])

  // Page load is the trigger, on desktop and on phone alike: the site-wide burst
  // starts, this mention scrambles on the same beat, holds a moment, then
  // settles - and comes back with the next burst. Desktop keeps the hover as a
  // secondary re-trigger.
  useEffect(
    () =>
      onGlitchBurst(() => {
        if (reducedMotion()) return
        clearTimers()
        setPhase('box')
        timers.current.push(setTimeout(() => setPhase('scramble'), 240))
        timers.current.push(
          setTimeout(() => {
            setPhase('idle')
            setShown(value)
          }, 1900),
        )
      }),
    [value],
  )

  const enter = useCallback(() => {
    if (!canHover()) return
    clearTimers()
    setPhase('box')
    if (reducedMotion()) return
    timers.current.push(setTimeout(() => setPhase('scramble'), 240))
  }, [])

  const leave = useCallback(() => {
    clearTimers()
    setPhase('idle')
    setShown(value)
  }, [value])

  return (
    <Tag
      {...rest}
      className={`glitch glitch--${phase}${box ? '' : ' glitch--nobox'} ${className}`.trim()}
      aria-label={value}
      data-text={value}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={enter}
      onBlur={leave}
    >
      {box && (
        <svg className="glitch__box" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 100">
          <rect x="0.6" y="0.6" width="98.8" height="98.8" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <span className="glitch__text" aria-hidden="true">
        {phase === 'scramble' ? shown : value}
      </span>
      <span className="glitch__scan" aria-hidden="true" />
    </Tag>
  )
}

/**
 * Wraps every "hackathon" inside a longer piece of text - a notification line,
 * a sentence - so a mention that arrives as data still carries the treatment.
 */
export function Glitchify({ text, className = '' }) {
  const value = typeof text === 'string' ? text : ''
  if (!/hackathon/i.test(value)) return <>{value}</>
  return (
    <>
      {value.split(/(hackathon)/i).map((part, index) =>
        /^hackathon$/i.test(part) ? (
          <GlitchText key={`${part}-${index}`} text={part} className={className} />
        ) : (
          <React.Fragment key={`text-${index}`}>{part}</React.Fragment>
        ),
      )}
    </>
  )
}

/**
 * The hackathon's price, permanently encrypted.
 *
 * It never resolves: no beat of the real number, no reveal, nothing to read off
 * the page or off a screenshot - and there is no way to pay it either (see
 * registrationEvents isBookable). Under reduced motion it holds one static mask
 * instead of flickering, so the number still never appears.
 */
export function GlitchPrice({ text, className = '' }) {
  const value = typeof text === 'string' ? text : ''
  const still = reducedMotion()
  const [shown, setShown] = useState(() => (still ? '' : scrambleOf(value)))

  useEffect(() => {
    if (still) return undefined
    let glyphs = scrambleOf(value).split('')
    const id = setInterval(() => {
      glyphs = flipSome(glyphs, value)
      setShown(glyphs.join(''))
    }, 70)
    return () => clearInterval(id)
  }, [value, still])

  return (
    <span className={`glitch-price${still ? ' is-still' : ''} ${className}`.trim()}>
      <span className="glitch-price__glyphs" aria-hidden="true">
        {still ? '₹ — — —' : shown}
      </span>
      <span className="glitch-price__scan" aria-hidden="true" />
      <span
        style={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          clip: 'rect(0 0 0 0)',
          whiteSpace: 'nowrap',
        }}
      >
        Price withheld.
      </span>
    </span>
  )
}

/**
 * A link whose words never stop scrambling.
 *
 * The sentence above it is the plain truth; the link is the one thing that keeps
 * running randomised, so it reads as a pointer to something not settled yet. It
 * stays clickable and keeps its real destination.
 */
export function GlitchLink({ text, className = '' }) {
  const value = typeof text === 'string' ? text : ''
  const still = reducedMotion()
  const [shown, setShown] = useState(() => (still ? value : scrambleOf(value)))

  useEffect(() => {
    if (still) return undefined
    let glyphs = scrambleOf(value).split('')
    const id = setInterval(() => {
      glyphs = flipSome(glyphs, value)
      setShown(glyphs.join(''))
    }, 70)
    return () => clearInterval(id)
  }, [value, still])

  return (
    <span className={`glitch-link${still ? ' is-still' : ''} ${className}`.trim()}>
      <span aria-hidden="true">{still ? value : shown}</span>
      <span aria-hidden="true" className="glitch-link__arrow">
        {' '}
        &rarr;
      </span>
    </span>
  )
}
