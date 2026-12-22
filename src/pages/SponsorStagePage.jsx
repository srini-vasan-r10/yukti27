import React, { useEffect, useRef, useState } from 'react'
import SEOHead from '../utils/SEOHead'
import '../styles/sponsor-stage.css'

/**
 * YUKTI — the sponsor reveal stage.
 *
 * A hidden page: no nav link, no footer link, no sitemap entry, noindex and
 * nofollow, reachable only by its own URL. A closed theatre curtain sits on the
 * stage. It opens on one partner's logo, holds it five seconds, closes, and
 * opens on the next, looping for as long as the page is open. Nothing is
 * clicked: the stage comes in on load and runs by itself.
 *
 * It is the reveal for partners who have not been announced yet, so the two
 * logos here are placeholders until real ones are signed.
 *
 * TIERS: the sponsor hierarchy is not decided yet, so every entry carries a
 * `tier` field that is null for now. When a logo is confirmed as a title or an
 * event sponsor, set `tier` on that entry; the plate already puts it on the
 * element as `data-tier` and `ss-tier-<tier>`, so a size or emphasis rule is a
 * CSS addition and the animation does not change.
 *
 * The path is set in one place, STAGE_PATH in App.jsx, alongside the matching
 * robots.txt line and the Vercel header rule.
 */

const HOLD_MS = 5000
const CLOSE_MS = 1100
const ENTER_MS = 700

const LOGOS = [
  { id: 'zoho', name: 'Zoho', src: '/stage/zoho.svg', tier: null },
  { id: 'freshworks', name: 'Freshworks', src: '/stage/freshworks.svg', tier: null },
]

export default function SponsorStagePage() {
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const [entered, setEntered] = useState(false)
  const firstCycle = useRef(true)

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
        <div className="ss-frame">
          <div className="ss-proscenium">
            <div className="ss-spot" aria-hidden="true" />

            <div
              className="ss-plate"
              data-tier={current.tier || 'unset'}
            >
              {LOGOS.map((logo, i) => (
                <img
                  key={logo.id}
                  src={logo.src}
                  alt={i === index ? logo.name : ''}
                  aria-hidden={i === index ? 'false' : 'true'}
                  className={[
                    'ss-logo',
                    i === index ? 'on' : '',
                    logo.tier ? `ss-tier-${logo.tier}` : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  draggable="false"
                />
              ))}
            </div>

            <div className="ss-curtain l" aria-hidden="true" />
            <div className="ss-curtain r" aria-hidden="true" />

            <div className="ss-valance" aria-hidden="true">
              <svg viewBox="0 0 100 10" preserveAspectRatio="none">
                <path
                  d="M0 0 H100 V2.2 Q87.5 9.4 75 2.2 Q62.5 9.4 50 2.2 Q37.5 9.4 25 2.2 Q12.5 9.4 0 2.2 Z"
                  fill="#3d1157"
                  stroke="rgba(197,155,60,0.65)"
                  strokeWidth="0.28"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </div>

            <div className="ss-floor" aria-hidden="true" />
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
