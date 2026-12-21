import { useEffect } from 'react'
import { emitGlitchBurst } from '../utils/glitchBus'

/**
 * The page-load trigger for the hackathon glitch, and nothing else.
 *
 * It starts a burst when the page loads and repeats it, so a visitor who lands
 * sees the effect without touching anything. It draws nothing itself: no
 * overlay, no scanline across the page. The glitch stays inside the box around
 * each hackathon mention, and a page with no mention does nothing at all.
 *
 * Reduced motion: no bursts.
 */
const EVERY = 9000
const FIRST = 600

const hasHackathonMention = () => Boolean(document.querySelector('.glitch, #hackathon, [data-glitch-section]'))

export default function PageGlitch() {
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
    const burst = () => {
      if (!hasHackathonMention()) return
      emitGlitchBurst()
    }
    const first = setTimeout(burst, FIRST)
    const loop = setInterval(burst, EVERY)
    return () => {
      clearTimeout(first)
      clearInterval(loop)
    }
  }, [])

  return null
}
