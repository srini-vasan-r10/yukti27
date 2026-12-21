import { useEffect, useRef } from 'react'
import { onGlitchBurst } from '../utils/glitchBus'

/**
 * The hackathon section's own glitch.
 *
 * On the same page-load burst as the mentions, every piece of text inside this
 * zone scrambles: the eyebrow, the theme line, the body paragraphs, the brief
 * card's rows, the buttons. It holds a beat of the real text, randomises again,
 * then settles - and never reaches outside the zone.
 *
 * The elements that carry their own treatment (the boxed mention, the encrypted
 * price, the scrambling link) are left to themselves.
 *
 * It can also run its own loop instead of waiting for the page burst: the bell's
 * hackathon row passes `cycle` so it keeps scrambling while the bell is open,
 * with only a short clean window of real text between bursts.
 */
const GLYPHS = '0123456789abcdefABCDEFxX{}[]<>/\\|=+-*_#@$%&:;.,?~^'
const BURST = 1600
const BEAT_FROM = 900
const BEAT_TO = 1120
const TICK = 60

const rand = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]
const scrambleText = (text) => text.replace(/[^\s]/g, rand)

export default function GlitchZone({ as: Tag = 'div', className = '', cycle = null, children, ...rest }) {
  const ref = useRef(null)
  const cycleBurst = cycle ? Number(cycle.burst) || BURST : null
  const cycleClean = cycle && Number.isFinite(Number(cycle.clean)) ? Number(cycle.clean) : 1000
  const cycling = Boolean(cycle)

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
        if (t > BURST) {
          restore()
          root.classList.remove('is-glitching')
          clearInterval(tick)
          return
        }
        if (t > BEAT_FROM && t < BEAT_TO) {
          restore()
          return
        }
        nodes.forEach((n, i) => { n.nodeValue = scrambleText(originals[i]) })
      }, TICK)

      setTimeout(() => {
        restore()
        root.classList.remove('is-glitching')
        clearInterval(tick)
      }, BURST + 400)
    }

    if (cycling) {
      const first = setTimeout(burst, 120)
      const loop = setInterval(burst, cycleBurst + cycleClean)
      return () => {
        clearTimeout(first)
        clearInterval(loop)
      }
    }

    return onGlitchBurst(burst)
  }, [cycling, cycleBurst, cycleClean])

  return (
    <Tag ref={ref} className={`glitch-zone ${className}`.trim()} {...rest}>
      {children}
    </Tag>
  )
}
