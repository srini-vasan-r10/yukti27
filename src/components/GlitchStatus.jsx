import React, { useEffect, useState } from 'react'

/**
 * The hackathon's state, said out loud and never at rest for long.
 *
 * The line is legible - it has to be, a visitor needs to read that the hackathon
 * is not confirmed - but every few seconds it glitches: a burst of RGB split,
 * scanlines and a brief scramble of the middle word, so the eye never takes it
 * for a settled, confirmed listing.
 *
 * Reduced motion: the line is simply printed, with no timer and no flicker.
 */

const WORD = 'NOT CONFIRMED YET'
const GLYPHS = '0123456789abcdefxX{}[]<>/\\|=+-*_#@$%&'
const scramble = (text) =>
  text
    .split('')
    .map((char) => (char === ' ' ? ' ' : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
    .join('')

export default function GlitchStatus({ label = 'Status', className = '' }) {
  const [glitching, setGlitching] = useState(false)
  const [shown, setShown] = useState(WORD)

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) return undefined
    let burst
    let settle
    const tick = () => {
      setGlitching(true)
      setShown(scramble(WORD))
      settle = setTimeout(() => {
        setShown(WORD)
      }, 420)
      burst = setTimeout(() => setGlitching(false), 700)
    }
    const loop = setInterval(tick, 5200)
    return () => {
      clearInterval(loop)
      clearTimeout(burst)
      clearTimeout(settle)
    }
  }, [])

  return (
    <span
      className={`glitch-status${glitching ? ' is-glitching' : ''} ${className}`.trim()}
      data-text={WORD}
    >
      <span className="glitch-status__label">{label}</span>
      <span className="glitch-status__word">{glitching ? shown : WORD}</span>
    </span>
  )
}
