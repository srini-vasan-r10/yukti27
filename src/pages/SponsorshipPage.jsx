import React, { useEffect, useState } from 'react'
import '../styles/sponsorship.css'

/**
 * YUKTI ’27 — the sponsors page.
 *
 * Deliberately short: the sponsors, and one way to get the sponsorship
 * brochure. Nothing about packages, prices or numbers lives here.
 *
 * The sponsor list is data-driven so the wall grows by one entry per sponsor:
 * one sponsor fills the width, two or more sit as a second row, and nothing
 * about the layout has to change when the next one signs.
 */

const SPONSORS = [
  {
    name: 'HDFC Credila',
    eyebrow: 'Education loan specialist',
    line: 'With us for the 29th YUKTI, at TSM Madurai this January.',
    role: 'Sponsor, YUKTI ’27',
    logo: '/sponsors/hdfc-credila.svg',
    width: 15240,
    height: 5080,
  },
]

const BROCHURE = '/sponsorship-brochure.pdf'

export default function SponsorshipPage({ onBackToHome }) {
  // The brochure file is sent separately. Until it is in public/, the button
  // stays visible but inert, with the reason in plain words: no broken link,
  // no download that lands on the site's own HTML.
  const [brochureReady, setBrochureReady] = useState(false)

  useEffect(() => {
    let alive = true
    fetch(BROCHURE, { method: 'HEAD' })
      .then((res) => {
        const type = (res.headers.get('content-type') || '').toLowerCase()
        // A missing file falls through the host's catch-all rewrite and comes
        // back as the site's own HTML, so an HTML answer means it is not there yet.
        if (alive) setBrochureReady(res.ok && !type.includes('html'))
      })
      .catch(() => {
        if (alive) setBrochureReady(false)
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="subpage-wrapper sponsorship-page">
      <section className="subpage-hero sponsorship-hero">
        <div className="sponsorship-hero-inner">
          {/* The chip sits on the hero's own grid. In the shared top bar it
              lived in a 960px container while the hero content is 1120px, so
              the two never lined up. */}
          <button className="back-breadcrumb-btn sponsorship-back" onClick={onBackToHome}>
            ← Return to YUKTI ’27 Confluence
          </button>
          <p className="sponsorship-standfirst">
            YUKTI ’27 · the 29th summit · 28–30 January 2027 · TSM Madurai
          </p>
          <h1 className="subpage-title sponsorship-title">Our sponsors.</h1>
        </div>
      </section>

      <div className="subpage-content-container sponsorship-body">
        <section className="sponsor-wall" id="partners" aria-labelledby="partner-wall-title">
          <h2 className="sr-only" id="partner-wall-title">
            Sponsors of YUKTI ’27
          </h2>

          <div className="sponsor-wall-grid" data-count={SPONSORS.length}>
            {SPONSORS.map((sponsor) => (
              <article className="sponsor-card" key={sponsor.name}>
                <div className="sponsor-card-main">
                  <div className="sponsor-card-copy">
                    <span className="sponsor-eyebrow">{sponsor.eyebrow}</span>
                    <h2 className="sponsor-card-name">{sponsor.name}</h2>
                    <p className="sponsor-card-line">{sponsor.line}</p>
                  </div>
                  <div className="sponsor-plinth">
                    <img
                      className="sponsor-logo"
                      src={sponsor.logo}
                      alt={sponsor.name}
                      width={sponsor.width}
                      height={sponsor.height}
                      decoding="async"
                    />
                  </div>
                </div>
                <div className="sponsor-card-foot">
                  <span className="sponsor-foot-name">{sponsor.name}</span>
                  <span className="sponsor-foot-dot" aria-hidden="true">·</span>
                  <span className="sponsor-foot-role">{sponsor.role}</span>
                </div>
              </article>
            ))}
          </div>

          <div className="brochure-action">
            {brochureReady ? (
              <a className="btn brochure-btn" href={BROCHURE} download>
                Download the sponsorship brochure
              </a>
            ) : (
              <span className="btn brochure-btn brochure-btn-waiting" aria-disabled="true">
                Download the sponsorship brochure
              </span>
            )}
            {!brochureReady && (
              <p className="brochure-note">The brochure is on its way and will be here shortly.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
