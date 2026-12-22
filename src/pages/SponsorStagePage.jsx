import React, { useEffect, useMemo, useRef, useState } from 'react'
import SEOHead from '../utils/SEOHead'
import drawVelvet from '../utils/velvet'
import '../styles/sponsor-stage.css'

/**
 * YUKTI — the sponsor reveal stage.
 *
 * A hidden page: no nav link, no footer link, no sitemap entry, noindex and
 * nofollow, reachable only by its own URL.
 *
 * A velvet house curtain is closed on a dark stage. It opens with weight on
 * one partner's logo, holds five seconds, closes, and opens on the next, for as
 * long as the page is open. Nothing is clicked.
 *
 * The look is a real theatre rather than CSS stripes: the curtains are drawn
 * once into a canvas with generated folds (see utils/velvet.js), the light is
 * one cone from above with dust in it, the floor carries a soft reflection, and
 * a vignette darkens the corners. The logo has no card behind it; it sits in
 * the beam, with a glow and a thin gold rule under it.
 *
 * TIERS: the sponsor hierarchy is not decided yet, so every entry carries a
 * `tier` field that is null for now. When a logo is confirmed as a title or an
 * event sponsor, set `tier` on that entry; the figure already exposes it as
 * data-tier and ss-tier-<tier>, so a size or emphasis rule is a CSS addition
 * and the animation does not change.
 */

const HOLD_MS = 5000
const CLOSE_MS = 1300
const ENTER_MS = 700

const LOGOS = [
  { id: 'zoho', name: 'Zoho', src: '/stage/zoho.svg', tier: null },
  { id: 'freshworks', name: 'Freshworks', src: '/stage/freshworks.svg', tier: null },
]

// Dust in the beam. Fixed seeds so the page does not reshuffle on a re-render.
const MOTES = Array.from({ length: 20 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453
  const b = Math.sin(i * 78.233) * 12345.6789
  const c = Math.sin(i * 3.1415) * 9876.5432
  const frac = (v) => Math.abs(v - Math.floor(v))
  return {
    left: 42 + frac(a) * 16,
    top: 8 + frac(b) * 74,
    size: 1.4 + frac(c) * 2.6,
    delay: frac(a + c) * 9,
    duration: 9 + frac(b + c) * 10,
    drift: (frac(a + b) - 0.5) * 26,
  }
})

export default function SponsorStagePage() {
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const [entered, setEntered] = useState(false)
  const firstCycle = useRef(true)
  const leftRef = useRef(null)
  const rightRef = useRef(null)

  // The page is hidden; say so in the document itself as well as in the header.
  useEffect(() => {
    const prevTitle = document.title
    document.title = 'YUKTI ’27 · Partner reveal'
    const meta = document.querySelector('meta[name="robots"]')
    const prev = meta ? meta.getAttribute('content') : null
    if (meta) meta.setAttribute('content', 'noindex, nofollow')
    return () => {
      document.title = prevTitle
      if (meta && prev !== null) meta.setAttribute('content', prev)
    }
  }, [])

  // The cloth: drawn once at device resolution, again only when the size moves.
  useEffect(() => {
    const paint = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = leftRef.current?.parentElement?.clientWidth || 560
      const h = leftRef.current?.parentElement?.clientHeight || 900
      drawVelvet(leftRef.current, { seed: 20271225, side: 'left', width: w, height: h, dpr })
      drawVelvet(rightRef.current, { seed: 19980101, side: 'right', width: w, height: h, dpr })
    }
    paint()
    let timer = 0
    const onResize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(paint, 220)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // The stage comes in first, then the curtain opens on the first logo.
  useEffect(() => {
    const enter = setTimeout(() => setEntered(true), ENTER_MS)
    return () => clearTimeout(enter)
  }, [])

  // One partner at a time, for as long as the page is open: open, hold, close,
  // swap to the next logo, open again.
  useEffect(() => {
    if (!entered) return undefined
    if (open) {
      const hold = setTimeout(() => setOpen(false), HOLD_MS)
      return () => clearTimeout(hold)
    }
    const gap = setTimeout(() => {
      // The first opening is the first partner, not the one after it.
      if (firstCycle.current) firstCycle.current = false
      else setIndex((i) => (i + 1) % LOGOS.length)
      setOpen(true)
    }, CLOSE_MS)
    return () => clearTimeout(gap)
  }, [entered, open])

  // Both logos are small; fetching them up front keeps the reveal instant.
  useEffect(() => {
    LOGOS.forEach((l) => {
      const img = new Image()
      img.src = l.src
    })
  }, [])

  const current = LOGOS[index]
  const motes = useMemo(() => MOTES, [])

  return (
    <div className={`ss-page${entered ? ' in' : ''}`}>
      <SEOHead
        title="YUKTI ’27 · Partner reveal"
        description="The YUKTI ’27 partner reveal stage."
        path="/yk27-stage-4b91f7a2"
        noindex
      />

      <div className="ss-head">
        <img className="ss-crest" src="/tsmcrest.png" alt="" width="34" height="34" />
        <div>
          <div className="ss-word">YUKTI ’27</div>
          <div className="ss-eyebrow">Partner reveal</div>
        </div>
      </div>

      <div className={`ss-shell${open ? ' open' : ''}`}>
        {/* the wooden house, with its gold moulding */}
        <div className="ss-house">
          <div className="ss-opening">
            <div className="ss-wall" aria-hidden="true" />
            <div className="ss-beam" aria-hidden="true" />
            <div className="ss-pool" aria-hidden="true" />
            <div className="ss-floor" aria-hidden="true" />

            <div className="ss-figure" data-tier={current.tier || 'unset'}>
              <div className="ss-glow" aria-hidden="true" />
              <div className="ss-logo-stack">
                {LOGOS.map((logo, i) => (
                  <img
                    key={logo.id}
                    src={logo.src}
                    alt={i === index ? logo.name : ''}
                    aria-hidden={i === index ? 'false' : 'true'}
                    className={['ss-logo', i === index ? 'on' : '', logo.tier ? `ss-tier-${logo.tier}` : '']
                      .filter(Boolean)
                      .join(' ')}
                    draggable="false"
                  />
                ))}
              </div>
              <div className="ss-rule" aria-hidden="true" />
            </div>

            <div className="ss-reflection" aria-hidden="true">
              {LOGOS.map((logo, i) => (
                <img key={logo.id} src={logo.src} alt="" className={i === index ? 'on' : ''} draggable="false" />
              ))}
            </div>

            <div className="ss-motes" aria-hidden="true">
              {motes.map((m, i) => (
                <span
                  key={i}
                  style={{
                    left: `${m.left}%`,
                    top: `${m.top}%`,
                    width: `${m.size}px`,
                    height: `${m.size}px`,
                    animationDelay: `${m.delay}s`,
                    animationDuration: `${m.duration}s`,
                    '--drift': `${m.drift}px`,
                  }}
                />
              ))}
            </div>

            <div className="ss-curtain left" aria-hidden="true">
              <div className="ss-curtain-inner">
                <canvas ref={leftRef} />
              </div>
            </div>
            <div className="ss-curtain right" aria-hidden="true">
              <div className="ss-curtain-inner">
                <canvas ref={rightRef} />
              </div>
            </div>

            <div className="ss-vignette" aria-hidden="true" />

            {/* the valance, hanging across the top with its fringe and tassels */}
            <div className="ss-valance" aria-hidden="true">
              <svg viewBox="0 0 1200 130" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="ssSwag" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#5a1730" />
                    <stop offset="55%" stopColor="#3d0f20" />
                    <stop offset="100%" stopColor="#230711" />
                  </linearGradient>
                  <linearGradient id="ssValanceFold" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="rgba(0,0,0,0.42)" />
                    <stop offset="38%" stopColor="rgba(255,214,220,0.10)" />
                    <stop offset="62%" stopColor="rgba(0,0,0,0.12)" />
                    <stop offset="100%" stopColor="rgba(0,0,0,0.46)" />
                  </linearGradient>
                  <pattern id="ssValanceFolds" width="46" height="10" patternUnits="userSpaceOnUse">
                    <rect width="46" height="10" fill="url(#ssValanceFold)" />
                  </pattern>
                  <linearGradient id="ssSwagLight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(255,220,225,0.20)" />
                    <stop offset="100%" stopColor="rgba(255,220,225,0)" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 0 H1200 V54 Q1050 122 900 54 Q750 122 600 54 Q450 122 300 54 Q150 122 0 54 Z"
                  fill="url(#ssSwag)"
                />
                <path
                  d="M0 0 H1200 V54 Q1050 122 900 54 Q750 122 600 54 Q450 122 300 54 Q150 122 0 54 Z"
                  fill="url(#ssValanceFolds)"
                  opacity="0.55"
                />
                <path
                  d="M0 0 H1200 V54 Q1050 122 900 54 Q750 122 600 54 Q450 122 300 54 Q150 122 0 54 Z"
                  fill="url(#ssSwagLight)"
                />
                <path
                  d="M0 54 Q150 122 300 54 Q450 122 600 54 Q750 122 900 54 Q1050 122 1200 54"
                  fill="none"
                  stroke="rgba(197,155,60,0.85)"
                  strokeWidth="2.5"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d="M0 60 Q150 128 300 60 Q450 128 600 60 Q750 128 900 60 Q1050 128 1200 60"
                  fill="none"
                  stroke="rgba(245,215,127,0.30)"
                  strokeWidth="1.4"
                  vectorEffect="non-scaling-stroke"
                />
                {/* tassels at each swag point */}
                {[0, 300, 600, 900, 1200].map((x) => (
                  <g key={x} transform={`translate(${x}, 56)`}>
                    <path d="M0 0 L0 16" stroke="rgba(197,155,60,0.85)" strokeWidth="2" />
                    <path d="M-5 16 Q0 22 5 16 L3.5 34 Q0 38 -3.5 34 Z" fill="rgba(197,155,60,0.75)" />
                  </g>
                ))}
              </svg>
            </div>
          </div>
        </div>
      </div>

      <div className="ss-dots" aria-hidden="true">
        {LOGOS.map((logo, i) => (
          <span key={logo.id} className={i === index && open ? 'ss-dot on' : 'ss-dot'} />
        ))}
      </div>
    </div>
  )
}
