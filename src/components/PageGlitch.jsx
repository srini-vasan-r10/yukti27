import { useEffect, useState } from 'react'
import { emitGlitchBurst } from '../utils/glitchBus'

/**
 * The site-wide glitch on page load.
 *
 * Only on a page that carries a hackathon mention: a scanline and static
 * overlay across the whole viewport, and the hackathon section itself takes a
 * burst at the same moment (the mentions scramble on the same beat). It repeats
 * on its own, and it never touches the other sections' words. Any other page
 * stays completely clean.
 *
 * Reduced motion: nothing at all.
 */
const BURST = 1100
const EVERY = 9000
const FIRST = 600

const sectionTargets = () => document.querySelectorAll('#hackathon, [data-glitch-section]')

/**
 * The burst belongs to the hackathon, not to the site. A page that carries no
 * hackathon mention stays completely clean: no overlay, no scanline, nothing on
 * load.
 */
const hasHackathonMention = () => Boolean(document.querySelector('.glitch, #hackathon, [data-glitch-section]'))

export default function PageGlitch() {
  const [on, setOn] = useState(false)

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
    let off
    const burst = () => {
      if (!hasHackathonMention()) {
        setOn(false)
        return
      }
      setOn(true)
      sectionTargets().forEach((el) => el.classList.add('is-glitching'))
      emitGlitchBurst()
      clearTimeout(off)
      off = setTimeout(() => {
        setOn(false)
        sectionTargets().forEach((el) => el.classList.remove('is-glitching'))
      }, BURST)
    }
    const first = setTimeout(burst, FIRST)
    const loop = setInterval(burst, EVERY)
    return () => {
      clearTimeout(first)
      clearInterval(loop)
      clearTimeout(off)
    }
  }, [])

  if (!on) return null
  return (
    <div className="page-glitch" aria-hidden="true">
      <span className="page-glitch__static" />
      <span className="page-glitch__scan" />
      <span className="page-glitch__tear" />
    </div>
  )
}
