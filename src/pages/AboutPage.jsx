import React from 'react'
import '../styles/about.css'
import { EVENTS } from '../utils/eventsStore'
import { useEdition, editionBadge, datesLong, rupees, festName } from '../utils/editionStore'
import { REGISTRATION_OPEN } from '../utils/featureFlags'

/**
 * YUKTI ’27 — the About page.
 *
 * Every sentence on this page is already on the site or in the committee
 * brochures: the "About YUKTI ’27" and "ABOUT TSM" pages that both brochures
 * carry, and the copy the home page and the registration page have shipped
 * since the SEO pass (prerender.js). Nothing new is claimed here. The dates,
 * the prize pool and the arena counts come from the edition the site is
 * pointing at and from the live event list, so the page follows the console
 * the way the rest of the site does.
 *
 * The look is the site's own: the same subpage hero as the events and sponsors
 * pages, and the frosted panel, split grid, pull quote, pillars and why-cards
 * the home page used before it was trimmed. No new palette, no new type.
 */
export default function AboutPage({ onBackToHome, onOpenRegister }) {
  const edition = useEdition()
  // The same counting rule the home page uses: the hackathon is an arena in the
  // total and in neither of the two lists.
  const counts = {
    man: EVENTS.filter((e) => e.type === 'man' && !e.archived && e.id !== 'hackathon-nexus').length,
    cul: EVENTS.filter((e) => e.type === 'cul' && !e.archived).length,
    hack: EVENTS.filter((e) => e.id === 'hackathon-nexus' && !e.archived).length,
  }
  counts.total = counts.man + counts.cul + counts.hack

  return (
    <div className="subpage-wrapper about-page">
      <section className="subpage-hero">
        <div className="subpage-hero-content">
          <button className="back-breadcrumb-btn" onClick={onBackToHome}>
            ← Return to YUKTI ’27 Confluence
          </button>
          <div className="eyebrow mono" style={{ marginTop: '1rem' }}>
            {editionBadge(edition)}
          </div>
          <h1 className="subpage-title">
            About <span className="gold">{festName(edition)}</span>
          </h1>
          <p className="subpage-lead">
            For more than two decades, YUKTI has stood as South India’s hallmark national summit where
            ambitious business scholars, startup innovators, and elite creative performers unite.
          </p>

          <div className="subpage-quick-stats">
            <div>
              <strong>{datesLong(edition)}</strong>
              <small>TSM Campus, Madurai</small>
            </div>
            <div>
              <strong>{counts.total} Arenas</strong>
              <small>
                {counts.man} management · {counts.cul} cultural · {counts.hack} hackathon
              </small>
            </div>
            <div>
              <strong>Prizes worth {rupees(edition.prize_pool)}</strong>
              <small>Across all YUKTI ’27 arenas</small>
            </div>
          </div>
        </div>
      </section>

      <div className="subpage-content-container">
        <div className="about-stack">
          {/* ── About YUKTI ’27 — both brochures' own "About YUKTI ’27" page ── */}
          <section className="about-frosted-container" aria-labelledby="about-summit-title">
            <span className="mono gold">About YUKTI ’27</span>
            <h2 className="about-title" id="about-summit-title">
              The summit
            </h2>

            <blockquote className="about-quote">
              “The future is not about choosing between human and artificial intelligence, but about
              discovering what they can achieve together.”
            </blockquote>

            <p className="about-description">
              YUKTI ’27 creates a dynamic platform for students to participate in management competitions,
              celebrate cultural talent, and interact with industry professionals. It empowers emerging
              talent to explore ideas, showcase their abilities, strengthen their confidence, and build
              meaningful connections with students from diverse institutions.
            </p>
            <p className="about-description">
              Conceived and hosted by Thiagarajar School of Management (TSM), Madurai — an autonomous
              institution established in 1962 and accredited NAAC A+ and NBA — YUKTI ’27 explores the
              thematic crucible of INTANGIBLES — Infinite Possibilities.
            </p>
            <p className="about-description">
              We examine the critical inflection point where data intelligence intersects human intuition,
              testing how future corporate leaders harness unseen value, reputational capital, and adaptive
              resilience in high-stakes corporate environments.
            </p>

            <div className="about-pillars-row">
              <div className="pillar-item">
                <span className="pillar-icon mono" aria-hidden="true">
                  01
                </span>
                <div className="pillar-text-group">
                  <span className="pillar-heading">Our mission</span>
                  <p className="pillar-desc">
                    YUKTI ’27 empowers students to transcend boundaries, embrace diverse perspectives, and
                    transform ideas into meaningful impact.
                  </p>
                </div>
              </div>
              <div className="pillar-item">
                <span className="pillar-icon mono" aria-hidden="true">
                  02
                </span>
                <div className="pillar-text-group">
                  <span className="pillar-heading">The theme</span>
                  <p className="pillar-desc">
                    INTANGIBLES: where human creativity, critical thinking and judgement combine with AI’s
                    capabilities.
                  </p>
                </div>
              </div>
              <div className="pillar-item">
                <span className="pillar-icon mono" aria-hidden="true">
                  03
                </span>
                <div className="pillar-text-group">
                  <span className="pillar-heading">The edition</span>
                  <p className="pillar-desc">
                    The {edition.number}th summit, {datesLong(edition)}, at the TSM campus in Madurai.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* ── About TSM — both brochures' own "ABOUT TSM" page ── */}
          <section className="about-frosted-container" aria-labelledby="about-tsm-title">
            <div className="about-split-grid">
              <div>
                <span className="mono gold">The host institution</span>
                <h2 className="about-title" id="about-tsm-title">
                  About TSM
                </h2>
                <p className="about-description">
                  Thiagarajar School of Management (TSM), established in 1962, is one of India’s reputed
                  management institutions, with a legacy of academic excellence, industry relevance and
                  leadership development.
                </p>
                <p className="about-description">
                  Spread across a 17-acre fully residential campus in Madurai, TSM consistently ranks among
                  the top 100 B-schools in India (NIRF) and holds an A+ accreditation from NAAC, reinforcing
                  its reputation for quality.
                </p>
                <p className="about-description">
                  With strong corporate-linked MBA and PGDM programmes, global collaborations, and
                  specialisations in high-demand areas such as Finance, Operations, HR, Marketing, Analytics
                  and Entrepreneurship, TSM attracts ambitious students from across the country. It produces
                  industry-ready professionals every year, supported by an extensive alumni network across
                  leading organisations that strengthens industry engagement and professional visibility.
                </p>
              </div>

              <div className="about-crest-showcase">
                <div className="tsm-crest-frame">
                  <span className="crest-halo" aria-hidden="true" />
                  <img
                    src="/tsm-logo.webp"
                    alt="Thiagarajar School of Management crest"
                    className="about-tsm-crest-img"
                    width="160"
                    height="160"
                    loading="lazy"
                  />
                </div>
                <div className="tsm-legacy-badge">
                  <strong>Thiagarajar School of Management</strong>
                  <span>Madurai, Tamil Nadu · Estd 1962</span>
                  <span className="mono gold">NAAC A+ &amp; NBA ACCREDITED</span>
                </div>
              </div>
            </div>
          </section>

          {/* ── Why take part — the same claims the site already makes ── */}
          <section className="about-why" aria-labelledby="about-why-title">
            <span className="mono gold">Why take part</span>
            <h2 className="about-title" id="about-why-title">
              Why students enter
            </h2>
            <div className="about-why-grid">
              <article className="why-card">
                <h3>A national stage</h3>
                <p>
                  Over 1,800 delegates representing 60+ premier B-schools and undergraduate institutions
                  converge for three days of intense competition, boardroom simulations, and cultural
                  mastery.
                </p>
              </article>
              <article className="why-card">
                <h3>{counts.total} arenas</h3>
                <p>
                  {counts.man} management events, {counts.cul} cultural events and the hackathon: finance,
                  marketing, human resources, analytics, operations, entrepreneurship, research, business
                  quiz, sports auction, turnaround strategy, music, dance, runway, advertising, film,
                  photography, reels and a cipher hunt.
                </p>
              </article>
              <article className="why-card">
                <h3>Prizes worth {rupees(edition.prize_pool)}</h3>
                <p>
                  Prizes are worth {rupees(edition.prize_pool)} in all, and every registered participant
                  gets a complimentary ₹50 food coupon (single use).
                </p>
              </article>
              <article className="why-card">
                <h3>What every delegate gets</h3>
                <p>
                  The delegate pass with its scannable gate entry QR, the preliminary problem brief for each
                  arena you enter, the delegate kit, and the ₹50 food coupon.
                </p>
              </article>
            </div>

            {REGISTRATION_OPEN && (
              <div className="subpage-cta-banner about-cta">
                <div>
                  <h3>Registration is open</h3>
                  <p>Pick every arena you want to enter, and pay once for the total.</p>
                </div>
                <button className="btn" onClick={onOpenRegister}>
                  {edition.cta_primary}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
