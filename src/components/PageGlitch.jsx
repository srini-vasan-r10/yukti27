import { useEffect } from 'react'
import { emitGlitchBurst } from '../utils/glitchBus'

/**
 * The trigger for the hackathon glitch, and nothing else.
 *
 * It starts a burst when the page loads and keeps it cycling on its own, so a
 * visitor who lands sees the effect without touching anything and never needs a
 * hover or a tap. The gap between passes is randomised, so it never falls into a
 * metronome. It draws nothing itself: no overlay, no scanline across the page.
 * The glitch stays inside each hackathon mention, and a page with no mention
 * does nothing at all.
 *
 * Reduced motion: no bursts.
 */
const BURST = 1600
const FIRST = 500
const GAP_MIN = 700
const GAP_MAX = 1400

const hasHackathonMention = () => Boolean(document.querySelector('.glitch, #hackathon, [data-glitch-section]'))

const randomGap = () => GAP_MIN + Math.random() * (GAP_MAX - GAP_MIN)

export default function PageGlitch() {
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
    let timer = null
    let stopped = false

    const schedule = (delay) => {
      timer = setTimeout(() => {
        if (stopped) return
        if (hasHackathonMention()) emitGlitchBurst()
        // The next pass waits out this one, then a gap of its own length.
        schedule(BURST + randomGap())
      }, delay)
    }

    schedule(FIRST)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])

  return null
}
