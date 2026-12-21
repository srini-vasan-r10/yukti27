import { useEffect, useRef } from 'react'
import { onGlitchBurst } from '../utils/glitchBus'

/**
 * The hackathon section's own glitch.
 *
 * A burst scrambles every piece of text inside this zone: the eyebrow, the theme
 * line, the body paragraphs, the brief card's rows, the buttons. It stays
 * encrypted from the start of the pass to the end of it, then the real text
 * shows for about a second before the next pass. The elements that carry their
 * own treatment (the boxed mention, the encrypted price, the scrambling link)
 * are left to themselves, and nothing outside the zone is touched.
 *
 * The zone can either follow the page's bursts or run its own loop with
 * randomised gaps - the bell's hackathon row does the latter, so it keeps
 * cycling on its own without a hover or a tap.
 */
const GLYPHS = '0123456789abcdefABCDEFxX{}[]<>/\\|=+-*_#@$%&:;.,?~^'
const BURST = 1600
const TICK = 60
const CLEAN = 1000
const GAP_SPREAD = 0.35

const rand = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]
const scrambleText = (text) => text.replace(/[^\s]/g, rand)

export default function GlitchZone({ as: Tag = 'div', className = '', cycle = null, children, ...rest }) {
  const ref = useRef(null)
  const cycling = Boolean(cycle)
  const burstMs = cycle && Number(cycle.burst) ? Number(cycle.burst) : BURST
  const clean = cycle && Number.isFinite(Number(cycle.clean)) ? Number(cycle.clean) : CLEAN

  useEffect(() => {
    const burst = () => {
      const root = ref.current
      if (!root) return
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      const nodes = []
      let node = walker.nextNode()
      while (node) {
        if (node.nodeValue && node.nodeValue.trim()) {
          const parent = node.parentElement
          if (!parent || !parent.closest('.glitch, .glitch-price, .glitch-link')) nodes.push(node)
        }
        node = walker.nextNode()
      }
      if (!nodes.length) return

      const originals = nodes.map((n) => n.nodeValue)
      const restore = () => nodes.forEach((n, i) => { n.nodeValue = originals[i] })
      const started = performance.now()
      root.classList.add('is-glitching')

      const tick = setInterval(() => {
        const t = performance.now() - started
        if (t > burstMs) {
          restore()
          root.classList.remove('is-glitching')
          clearInterval(tick)
          return
        }
        nodes.forEach((n, i) => { n.nodeValue = scrambleText(originals[i]) })
      }, TICK)

      setTimeout(() => {
        restore()
        root.classList.remove('is-glitching')
        clearInterval(tick)
      }, burstMs + 400)
    }

    if (!cycling) return onGlitchBurst(burst)

    // Its own loop: a full pass of encrypted text, then a randomised gap of
    // about a second of the real text, round again.
    let timer = null
    let stopped = false
    const schedule = (delay) => {
      timer = setTimeout(() => {
        if (stopped) return
        burst()
        schedule(burstMs + clean * (1 - GAP_SPREAD + Math.random() * GAP_SPREAD * 2))
      }, delay)
    }
    schedule(150)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [cycling, burstMs, clean])

  return (
    <Tag ref={ref} className={`glitch-zone ${className}`.trim()} {...rest}>
      {children}
    </Tag>
  )
}
