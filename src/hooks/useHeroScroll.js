import { useEffect } from 'react'

/**
 * Publishes the hero's scroll progress as a CSS variable.
 *
 * `--hero-p` runs 0 -> 1 across the first viewport, which is how far the hero
 * has been pushed up. Everything scroll-driven in hero-v2.css reads it, so the
 * scroll listener lives in one place and the browser only ever gets one style
 * write per frame.
 *
 * Skipped entirely when the visitor asked for reduced motion: the variable then
 * stays unset and every `var(--hero-p, 0)` falls back to a still frame.
 */
export default function useHeroScroll(enabled) {
  useEffect(() => {
    if (!enabled) return undefined
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (media.matches) return undefined

    const root = document.documentElement
    let raf = 0

    const write = () => {
      raf = 0
      const h = window.innerHeight || 1
      const p = Math.min(1, Math.max(0, window.scrollY / h))
      root.style.setProperty('--hero-p', p.toFixed(4))
    }

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(write)
    }

    write()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })

    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) window.cancelAnimationFrame(raf)
      root.style.removeProperty('--hero-p')
    }
  }, [enabled])
}
