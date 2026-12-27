import { useEffect } from 'react'

/**
 * Two desktop-only touches that both come from the same pointer position, so
 * they share one listener and one animation frame:
 *
 * 1. The ambient light. --mx / --my are published on <html> and a fixed layer
 *    paints a soft gold bloom there. It is a light, not a glow on any element.
 * 2. Magnetic buttons. A .btn within reach of the pointer leans a few pixels
 *    towards it and settles back when it leaves.
 *
 * Skipped entirely on touch (there is no pointer to follow) and when the
 * visitor asked for reduced motion. Nothing here runs on a phone.
 */
const REACH = 70
const PULL = 7

export default function useAmbientPointer() {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!fine.matches || still.matches) return undefined

    const root = document.documentElement
    let raf = 0
    let px = window.innerWidth / 2
    let py = window.innerHeight / 3
    let buttons = []

    const collect = () => {
      buttons = Array.from(document.querySelectorAll('.btn'))
    }

    const paint = () => {
      raf = 0
      root.style.setProperty('--mx', px + 'px')
      root.style.setProperty('--my', py + 'px')

      buttons.forEach((el) => {
        const r = el.getBoundingClientRect()
        const cx = r.left + r.width / 2
        const cy = r.top + r.height / 2
        const dx = px - cx
        const dy = py - cy
        const dist = Math.hypot(dx, dy)
        if (dist < Math.max(r.width, r.height) / 2 + REACH) {
          const falloff = 1 - Math.min(dist / (Math.max(r.width, r.height) / 2 + REACH), 1)
          el.style.setProperty('--pull-x', (dx / (dist || 1)) * PULL * falloff + 'px')
          el.style.setProperty('--pull-y', (dy / (dist || 1)) * PULL * falloff + 'px')
        } else if (el.style.getPropertyValue('--pull-x')) {
          el.style.setProperty('--pull-x', '0px')
          el.style.setProperty('--pull-y', '0px')
        }
      })
    }

    const onMove = (e) => {
      px = e.clientX
      py = e.clientY
      if (!raf) raf = window.requestAnimationFrame(paint)
    }

    const onLeave = () => {
      root.style.removeProperty('--mx')
      root.style.removeProperty('--my')
    }

    collect()
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', collect, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    const observer = new MutationObserver(collect)
    observer.observe(document.body, { childList: true, subtree: true })

    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', collect)
      document.removeEventListener('pointerleave', onLeave)
      observer.disconnect()
      if (raf) window.cancelAnimationFrame(raf)
      root.style.removeProperty('--mx')
      root.style.removeProperty('--my')
      buttons.forEach((el) => {
        el.style.removeProperty('--pull-x')
        el.style.removeProperty('--pull-y')
      })
    }
  }, [])
}
