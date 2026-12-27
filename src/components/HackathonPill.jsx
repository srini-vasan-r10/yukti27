import React, { useEffect, useRef, useState } from 'react'
import { HACKATHON_PILL_WINDOW } from '../utils/edition'
import '../styles/hackathon-pill.css'

/**
 * YUKTI ’27 — the hackathon pill.
 *
 * A small chip at the top right of the page: the hackathon is back, it says so
 * with a green dot, and it glitches for two seconds when the page loads and
 * then settles.
 *
 * Tapping it plays one glitch at random — an RGB split, a jitter, a character
 * scramble of the label or a short flicker — for a moment, then it settles
 * back. The same variant never comes twice in a row, so each tap feels
 * different. Nothing opens and nothing navigates: the pill is the whole thing.
 *
 * The window is the pill's own (src/utils/edition.js). It runs to 00:00 IST on
 * 1 January 2027 and then the pill stops rendering, with nothing deployed on
 * the day and no flag for anyone to flip.
 *
 * The load glitch runs once per page load, not on every render or route
 * change: the module keeps a note of the first pass, so a second mount starts
 * settled. Reduced motion: no load glitch, no tap glitch, the pill is simply
 * there.
 */

const LOAD_MS = 2000
const TICK = 55

// How long each tap variant runs. Also the list of variants.
const VARIANTS = {
  split: 750,
  jitter: 650,
  scramble: 900,
  flicker: 700,
}
const NAMES = Object.keys(VARIANTS)

// The load glitch is the two together; a tap plays one of them.
const EFFECT_CLASS = {
  load: 'is-split is-jitter',
  split: 'is-split',
  jitter: 'is-jitter',
  scramble: 'is-scramble',
  flicker: 'is-flicker',
}

const LABEL = 'HACKATHON IS ONLINE'
const GLYPHS = '0123456789abcdefABCDEFxX{}[]<>/\\|=+-*_#@$%&:;.,?~^'
const randomGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]

// One load glitch per page load: this outlives a mount, so coming back to a
// page does not replay it.
let glitchedThisLoad = false

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function HackathonPill() {
  // The pill is live exactly as long as the seasonal layer is.
  const live = HACKATHON_PILL_WINDOW
  const [effect, setEffect] = useState(() => {
    if (!HACKATHON_PILL_WINDOW || typeof window === 'undefined') return null
    if (reducedMotion() || glitchedThisLoad) return null
    return 'load'
  })
  const [label, setLabel] = useState(LABEL)
  const lastVariant = useRef('')

  // While the pill is on screen the page carries a class of its own, so the
  // subpage heroes can make room for it at the top. It leaves with the pill,
  // and the pages go back to exactly the spacing they had.
  useEffect(() => {
    if (!live) return undefined
    document.body.classList.add('hack-pill-live')
    return () => document.body.classList.remove('hack-pill-live')
  }, [live])

  // The load pass is spent once per page load, marked here rather than while
  // the first state is worked out, so a development double render still plays
  // it and a route change back to the page does not.
  useEffect(() => {
    if (effect === 'load') glitchedThisLoad = true
  }, [effect])

  // Two seconds for the load, a moment for a tap, then settled.
  useEffect(() => {
    if (!effect) return undefined
    const ms = effect === 'load' ? LOAD_MS : VARIANTS[effect]
    const timer = window.setTimeout(() => setEffect(null), ms)
    return () => window.clearTimeout(timer)
  }, [effect])

  // The scramble resolves the label left to right out of random glyphs.
  useEffect(() => {
    if (effect !== 'scramble') {
      setLabel(LABEL)
      return undefined
    }
    const started = Date.now()
    const timer = window.setInterval(() => {
      const done = Math.min(1, (Date.now() - started) / VARIANTS.scramble)
      const revealed = Math.floor(done * LABEL.length)
      setLabel(
        LABEL.split('')
          .map((char, i) => (i < revealed || char === ' ' ? char : randomGlyph()))
          .join(''),
      )
    }, TICK)
    return () => {
      window.clearInterval(timer)
      setLabel(LABEL)
    }
  }, [effect])

  if (!live) return null

  const play = () => {
    if (reducedMotion()) return
    // A tap during a glitch starts the next one rather than stacking timers:
    // the effect is keyed by name, so setting it again re-runs the timer.
    const pool = NAMES.filter((name) => name !== lastVariant.current)
    const pick = pool[Math.floor(Math.random() * pool.length)]
    lastVariant.current = pick
    setEffect(null)
    // Let the settled frame land first, so a quick double tap still reads as
    // two separate bursts.
    window.setTimeout(() => setEffect(pick), 0)
  }

  return (
    <button
      type="button"
      className={`hack-pill${effect ? ` ${EFFECT_CLASS[effect]}` : ''}`}
      onClick={play}
      aria-label="Hackathon is online"
    >
      <span className="hack-pill-dot" aria-hidden="true" />
      <span className="hack-pill-text" data-text={LABEL}>{label}</span>
    </button>
  )
}
