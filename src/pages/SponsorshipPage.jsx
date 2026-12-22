import React from 'react'
import '../styles/sponsorship.css'

/**
 * YUKTI ’27 — partnering with the summit.
 *
 * The page is written as an invitation from the committee, not a rate card: the
 * partner wall first, then what a package buys, then why the summit is worth a
 * partner's money, and the two ways to reach us.
 *
 * Two things are deliberately left as slots rather than guessed:
 *   - the partner logo (the committee sends the mark; nothing is redrawn here)
 *   - the package amounts and inclusions, which come from the sponsorship
 *     brochure. If those numbers are not in the repo, they stay marked, never
 *     invented.
 */

const SPONSORS = [
  {
    name: 'HDFC Credila',
    role: 'Sponsor, YUKTI ’27',
    logo: '/sponsors/hdfc-credila.svg',
    width: 15240,
    height: 5080,
  },
]

const TIERS = [
  {
    name: 'Title',
    line: 'The summit carries your name alongside it.',
    amount: null,
    inclusions: null,
  },
  {
    name: 'Associate',
    line: 'A seat beside the summit, across all three days.',
    amount: null,
    inclusions: null,
  },
  {
    name: 'Supporting',
    line: 'Support that the delegates see and remember.',
    amount: null,
    inclusions: null,
  },
  {
    name: 'Event',
    line: 'One track, one room, your name on it.',
    amount: null,
    inclusions: null,
  },
]

const FACTS = [
  { figure: '29th', label: 'edition of YUKTI, running since the first summit at TSM' },
  { figure: '28–30 Jan 2027', label: 'three days on the TSM Madurai campus' },
  { figure: '22', label: 'events: 12 management tracks, including the hackathon, and 10 cultural' },
  { figure: '₹3,50,000', label: 'prize pool across the summit' },
]

const CONTACTS = [
  { role: 'Sponsorship and partnerships', name: 'yukti@tsm.ac.in', href: 'mailto:yukti@tsm.ac.in' },
  { role: 'President', name: 'Balarohith · 93605 65212', href: 'tel:+919360565212' },
  { role: 'Vice President', name: 'Jahnvi · 99440 80046', href: 'tel:+919944080046' },
  { role: 'Events team', name: 'Naveen Raj R S · 78716 58505', href: 'tel:+917871658505' },
  { role: 'Events team', name: 'Boumya G · 99527 92004', href: 'tel:+919952792004' },
]

const DECK_MAIL =
  'mailto:yukti@tsm.ac.in?subject=' +
  encodeURIComponent('Sponsorship deck request · YUKTI ’27') +
  '&body=' +
  encodeURIComponent(
    'Hello YUKTI team,\n\nWe would like the YUKTI ’27 sponsorship deck.\n\nOrganisation:\nContact person:\nPhone:\n\nThank you.',
  )

export default function SponsorshipPage({ onBackToHome }) {
  return (
    <div className="subpage-wrapper sponsorship-page">
      <div className="blueprint-top-bar">
        <button className="back-breadcrumb-btn" onClick={onBackToHome}>
          ← Return to YUKTI ’27 Confluence
        </button>
      </div>

      {/* ── the invitation ─────────────────────────────────────────────── */}
      <section className="subpage-hero sponsorship-hero">
        <div className="sponsorship-hero-inner">
          <p className="sponsorship-standfirst">
            YUKTI ’27 · the 29th summit · Thiagarajar School of Management, Madurai
          </p>
          <h1 className="subpage-title sponsorship-title">
            Stand with the
            <br />
            twenty-ninth YUKTI.
          </h1>
          <p className="subpage-lead sponsorship-lead">
            Every January, students come to Madurai for three days of competition, argument and
            work that outlasts the weekend. YUKTI has run for twenty-eight editions because the
            people around it keep saying yes: colleges, judges, and the companies that decide
            this is worth their name.
          </p>
          <p className="subpage-lead sponsorship-lead">
            This is the invitation for the twenty-ninth. We would like you with us.
          </p>
          <div className="sponsorship-hero-actions">
            <a className="btn" href="#packages">
              See the packages
            </a>
            <a className="btn ghost" href={DECK_MAIL}>
              Ask for the deck
            </a>
          </div>
        </div>
      </section>

      <div className="subpage-content-container sponsorship-body">
        {/* ── the partner wall ─────────────────────────────────────────── */}
        <section className="sponsor-wall" id="partners" aria-labelledby="partner-wall-title">
          <header className="sponsor-wall-head">
            <h2 className="sponsor-section-title" id="partner-wall-title">
              Our sponsors
            </h2>
            <p className="sponsor-section-lead">
              HDFC Credila is sponsoring YUKTI ’27. Their name sits on the summit this January,
              and we are glad of it.
            </p>
          </header>

          {/* One plate per sponsor, in the committee's own order. The grid is
              built for more: each new sponsor is one more entry in SPONSORS,
              with no layout change. The logo sits on a light plinth because the
              mark carries a near-black tagline that would vanish on our purple. */}
          <div className="sponsor-wall-grid" data-count={SPONSORS.length}>
            {SPONSORS.map((sponsor) => (
              <figure className="sponsor-plate" key={sponsor.name}>
                <div className="sponsor-plinth">
                  <img
                    className="sponsor-logo"
                    src={sponsor.logo}
                    alt={sponsor.name}
                    width={sponsor.width}
                    height={sponsor.height}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <figcaption className="sponsor-plate-caption">
                  <span className="sponsor-plate-name">{sponsor.name}</span>
                  <span className="sponsor-plate-role">{sponsor.role}</span>
                </figcaption>
              </figure>
            ))}
          </div>

          <p className="sponsor-wall-note">
            A partner wall fills over the season. If your organisation would like to be on it,
            the packages below are the place to start.
          </p>
        </section>

        {/* ── the package ladder ───────────────────────────────────────── */}
        <section className="tier-ladder" id="packages" aria-labelledby="tier-ladder-title">
          <header className="sponsor-wall-head">
            <h2 className="sponsor-section-title" id="tier-ladder-title">
              What a package buys
            </h2>
            <p className="sponsor-section-lead">
              Four ways in, each with its own weight on the summit. The committee will shape a
              package around what your organisation actually wants out of the three days.
            </p>
          </header>

          <ol className="tier-list">
            {TIERS.map((tier, index) => (
              <li className="tier-row" key={tier.name}>
                <div className="tier-row-head">
                  <span className="tier-index">{String(index + 1).padStart(2, '0')}</span>
                  <h3 className="tier-name">{tier.name}</h3>
                </div>
                <p className="tier-line">{tier.line}</p>
                <div className="tier-detail">
                  <div className="tier-detail-block">
                    <span className="tier-detail-label">Package amount</span>
                    {tier.amount ? (
                      <span className="tier-detail-value">{tier.amount}</span>
                    ) : (
                      <span className="slot">From the sponsorship brochure</span>
                    )}
                  </div>
                  <div className="tier-detail-block">
                    <span className="tier-detail-label">What it includes</span>
                    {tier.inclusions ? (
                      <span className="tier-detail-value">{tier.inclusions}</span>
                    ) : (
                      <span className="slot">Inclusions from the sponsorship brochure</span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>

          <p className="tier-note">
            Amounts and inclusions above are the committee’s own brochure terms. Write to{' '}
            <a href="mailto:yukti@tsm.ac.in">yukti@tsm.ac.in</a> and we will send the full deck.
          </p>
        </section>

        {/* ── why partner ──────────────────────────────────────────────── */}
        <section className="why-partner" aria-labelledby="why-partner-title">
          <header className="sponsor-wall-head">
            <h2 className="sponsor-section-title" id="why-partner-title">
              Why this summit
            </h2>
            <p className="sponsor-section-lead">
              Not a stall in a hall. YUKTI is a three-day summit where students compete, present
              and are judged by people from industry, and where a partner's name is in front of
              them from the first morning to the last.
            </p>
          </header>

          <div className="why-partner-grid">
            <dl className="fact-list">
              {FACTS.map((fact) => (
                <div className="fact" key={fact.figure}>
                  <dt>{fact.figure}</dt>
                  <dd>{fact.label}</dd>
                </div>
              ))}
            </dl>

            <div className="why-partner-copy">
              <p>
                The delegates are management and engineering students, at the point in their
                lives when a first account, a first loan, a first job or a first company is a
                live question. A partner who meets them here meets them early.
              </p>
              <p>
                YUKTI is run by the students of TSM Madurai, on their campus, with their faculty
                behind it. That means the committee you speak to is the committee that delivers
                the summit: one conversation, no layers.
              </p>
              <p>
                Delegate registration for YUKTI ’27 is open now. Partners who come in early are
                on the site, on the stage backdrop and in the delegate material from the start of
                the run-up, not from the week before.
              </p>
            </div>
          </div>
        </section>

        {/* ── the reach slot ───────────────────────────────────────────── */}
        <section className="reach-slot" aria-label="Audience and reach">
          <span className="reach-slot-label">Audience and reach</span>
          <p className="reach-slot-body">
            A verified figure for the number of delegates, participating colleges and footfall
            goes here. The committee supplies the number; this page does not estimate it.
          </p>
        </section>

        {/* ── the close ────────────────────────────────────────────────── */}
        <section className="sponsor-close" aria-labelledby="sponsor-close-title">
          <div className="sponsor-close-copy">
            <h2 className="sponsor-section-title" id="sponsor-close-title">
              Let’s talk
            </h2>
            <p className="sponsor-section-lead">
              Send us a line and we will send the deck the same week, with the packages, the
              audience and the dates. If it is easier to talk, call the president or the vice
              president directly.
            </p>
            <div className="sponsor-close-actions">
              <a className="btn" href={DECK_MAIL}>
                Request the sponsorship deck
              </a>
              <a className="btn ghost" href="mailto:yukti@tsm.ac.in">
                yukti@tsm.ac.in
              </a>
            </div>
          </div>

          <div className="contact-block">
            <h3 className="contact-block-title">The committee</h3>
            <ul className="contact-list">
              {CONTACTS.map((contact) => (
                <li key={contact.role + contact.name}>
                  <span className="contact-role">{contact.role}</span>
                  <a href={contact.href}>{contact.name}</a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  )
}
