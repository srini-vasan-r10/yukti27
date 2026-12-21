import React, { useState } from 'react'
import { MANAGEMENT_EVENTS, HACKATHON_EVENT } from '../utils/confluenceData'
import HackathonConsole from '../components/HackathonConsole'
import GlitchText, { GlitchPrice } from '../components/GlitchText'
import GlitchStatus from '../components/GlitchStatus'

export default function ManagementEventsPage({ onSelectEvent, onBackToHome, onOpenRegister }) {
  const [selectedDomain, setSelectedDomain] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [consoleOpen, setConsoleOpen] = useState(false)

  // The flagship CTA books the hackathon, not the whole catalogue: the portal
  // opens with this one arena already ticked.
  const hackDate = HACKATHON_EVENT?.scheduleMeta?.date
    ? new Date(`${HACKATHON_EVENT.scheduleMeta.date}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
      })
    : ''

  const enterHackathon = () => {
    try { localStorage.setItem('yukti_preselected_event', 'hackathon-nexus') } catch { /* private mode */ }
    if (onOpenRegister) onOpenRegister()
  }

  // Domain labels are the ones printed beside each event on the committee's management poster.
  const domains = ['All', ...new Set(MANAGEMENT_EVENTS.map(ev => ev.printedDomain || ev.domain))]

  const filteredEvents = MANAGEMENT_EVENTS.filter(ev => {
    const matchesDomain = selectedDomain === 'All' || (ev.printedDomain || ev.domain) === selectedDomain
    const matchesSearch = ev.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          ev.shortDesc.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          ev.domain.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (ev.printedDomain || '').toLowerCase().includes(searchQuery.toLowerCase())
    return matchesDomain && matchesSearch
  })

  return (
    <div className="subpage-wrapper">
      {/* Page Header */}
      <div className="subpage-hero">
        <div className="subpage-hero-content">
          <button className="back-breadcrumb-btn" onClick={onBackToHome}>
            ← Return to Confluence
          </button>
          <div className="eyebrow mono" style={{ marginTop: '1rem' }}>
            Flagship National Competition Arenas · YUKTI ’27
          </div>
          <h1 className="subpage-title">
            Management <span className="gold">Arenas</span>
          </h1>
          <p className="subpage-lead">
            Where artificial intelligence and predictive algorithms meet human boardroom intuition, moral ethics, and crisis leadership. Twelve management tracks: eleven arenas, each shown with the domain label printed beside it on the committee's poster, plus the flagship hackathon as the twelfth.
          </p>

          <div className="subpage-quick-stats">
            <div>
              <strong>{MANAGEMENT_EVENTS.length + 1} Management Tracks</strong>
              <small>11 arenas plus the flagship hackathon, listed separately below</small>
            </div>
            <div>
              <strong>National Corporate Jury</strong>
              <small>Industry CEOs, Venture Capitalists & TSM Faculty</small>
            </div>
            <div>
              <strong>Prizes Worth ₹3,50,000</strong>
              <small>Across all YUKTI ’27 arenas</small>
            </div>
            <div>
              <strong>₹50 Food Coupon</strong>
              <small>Complimentary for every registered participant · single use only</small>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '22px' }}>
            <a
              className="btn"
              href="/brochures/YUKTI27-Management-Events-Brochure.pdf"
              download="YUKTI27-Management-Events-Brochure.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Management Events Brochure (PDF)
            </a>
            <a
              className="btn ghost"
              href="/brochures/YUKTI27-Management-Events-Poster.pdf"
              download="YUKTI27-Management-Events-Poster.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Event Poster (PDF)
            </a>
          </div>
        </div>
      </div>

      {/* ═══ FLAGSHIP HACKATHON — the twelfth management track, shown on its own ═══ */}
      {HACKATHON_EVENT && (
        <section className="hk" id="hackathon" aria-labelledby="hackathon-title">
          <div className="hk-inner">
            <div className="hk-rail">
              <span className="hk-mono">YUKTI ’27 / Flagship track</span>
              <span className="hk-mono hk-rail-right">
                <i className="hk-dot" aria-hidden="true" />
                The twelfth management track
              </span>
            </div>

            <div className="hk-grid">
              <div className="hk-lead">
                <div className="hk-count">
                  <span className="hk-mono">12 / 12</span>
                  <span className="hk-rule" aria-hidden="true" />
                </div>
                <p className="hk-mono hk-eyebrow">
                  <GlitchText text="Flagship hackathon · shown on its own" />
                </p>
                <GlitchText as="h2" className="hk-title" id="hackathon-title" text="Hackathon" />
                <p className="hk-status-line"><GlitchStatus label="Hackathon" /></p>
                <p className="hk-theme">{HACKATHON_EVENT.domain || 'AI for Business Reinvention'}</p>
                <p className="hk-tag">// {HACKATHON_EVENT.tagline || 'Beyond limits, reinvent possibilities'}</p>
                <p className="hk-note">
                  The twelfth management track, showcased separately as the festival’s flagship hackathon:
                  its own section, its own date, its own prize and its own rules. A real business problem,
                  answered with code, with AI as the tool rather than the subject. The eleven numbered arenas
                  below are for the management schools; this one is for the engineers.
                </p>
                <div className="hk-actions">
                  <button type="button" className="hk-btn hk-btn-solid" onClick={enterHackathon}>
                    Enter the Hackathon <span aria-hidden="true">→</span>
                  </button>
                  <button type="button" className="hk-btn" onClick={() => setConsoleOpen(true)}>
                    Open console
                  </button>
                  <a
                    className="hk-btn hk-btn-quiet"
                    href="mailto:yukti@tsm.ac.in?subject=YUKTI%20%2727%20Hackathon%20enquiry"
                  >
                    Ask the team
                  </a>
                </div>
              </div>

              <div className="hk-panel">
                <div className="hk-panel-rail">
                  <span className="hk-mono">Hackathon / brief</span>
                  <span className="hk-mono">TSM Madurai</span>
                </div>
                <dl className="hk-rows">
                  <div className="hk-row">
                    <dt className="hk-mono">Date</dt>
                    <dd>{hackDate || 'To be announced'}</dd>
                  </div>
                  <div className="hk-row">
                    <dt className="hk-mono">Duration</dt>
                    <dd>{HACKATHON_EVENT.duration || '12 hours'}</dd>
                  </div>
                  <div className="hk-row">
                    <dt className="hk-mono">Team</dt>
                    <dd>{HACKATHON_EVENT.teamSize || 'Team of 2 to 3'}</dd>
                  </div>
                  <div className="hk-row">
                    <dt className="hk-mono">Open to</dt>
                    <dd>{HACKATHON_EVENT.eligibility?.targetAudience || 'Engineering students, UG and PG'} only</dd>
                  </div>
                  <div className="hk-row">
                    <dt className="hk-mono">Entry fee</dt>
                    <dd>
                      <GlitchPrice text={HACKATHON_EVENT.fee || '₹500 (per participant)'} />
                    </dd>
                  </div>
                  <div className="hk-row hk-row-prize">
                    <dt className="hk-mono">Prize pool</dt>
                    <dd>{HACKATHON_EVENT.prizes || '₹50,000'}</dd>
                  </div>
                </dl>
                <div className="hk-panel-rail hk-panel-foot">
                  <span className="hk-mono">Twelfth management track</span>
                  <span className="hk-mono">Shown on its own</span>
                </div>
              </div>
            </div>

            <div className="hk-contact">
              <span className="hk-mono hk-contact-label">Contact</span>
              <a className="hk-contact-item" href="tel:+917558187784">
                <span>Gabriah</span>
                <strong>75581 87784</strong>
              </a>
              <a className="hk-contact-item" href="tel:+919865884480">
                <span>Preethi Rathna</span>
                <strong>98658 84480</strong>
              </a>
              <a
                className="hk-contact-item"
                href="mailto:yukti@tsm.ac.in?subject=YUKTI%20%2727%20Hackathon%20enquiry"
              >
                <span>Hackathon team</span>
                <strong>yukti@tsm.ac.in</strong>
              </a>
            </div>
          </div>
        </section>
      )}

      <div className="arenas-list-head" style={{ padding: '0 7vw' }}>
        <span className="mono gold">The {MANAGEMENT_EVENTS.length} management arenas</span>
        <span className="arenas-list-sub">The hackathon above is the twelfth management track; these are the arenas inside it.</span>
      </div>

      {/* Filter and Search Bar */}
      <div className="filter-controls-container">
        <div className="search-box-wrap">
          <input
            type="text"
            className="confluence-search-input"
            placeholder="Search events, concepts, leadership challenges..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="category-pills-row">
          {domains.map((dom) => (
            <button
              key={dom}
              className={`cat-filter-pill ${selectedDomain === dom ? 'active' : ''}`}
              onClick={() => setSelectedDomain(dom)}
            >
              {dom === 'All' ? 'All Arenas' : dom}
            </button>
          ))}
        </div>
      </div>

      {/* Events Grid */}
      <div className="subpage-content-container">
        <div className="mgmt-cards-grid">
          {filteredEvents.map((ev) => {
            const isHackathon = ev.id === 'hackathon-nexus'
            return (
            <div
              key={ev.id}
              className={`mgmt-detail-card ${isHackathon ? 'highlighted-why-card' : ''}`}
              style={isHackathon ? { border: '2px solid #F5D77F', boxShadow: '0 0 30px rgba(245,215,127,0.2)' } : undefined}
            >
              <div className="mgmt-card-head">
                <span className="mono track-badge" style={isHackathon ? { background: 'linear-gradient(90deg, #C59B3C, #F5D77F)', color: '#14091d', fontWeight: 800 } : undefined}>
                  {isHackathon ? 'FLAGSHIP HACKATHON' : `EVENT ${ev.num}`}
                </span>
                <span className="domain-tag">{ev.printedDomain || ev.domain}</span>
              </div>

              <h2 className="mgmt-card-title">{ev.title}</h2>

              {/* Simplified Card Metadata: Domain, Prize & Team Size */}
              <div className="mgmt-card-footer">
                <div className="meta-col">
                  <span className="meta-label">Domain</span>
                  <strong>{ev.domain}</strong>
                </div>
                <div className="meta-col">
                  <span className="meta-label">Participants</span>
                  <strong>{ev.teamSize}</strong>
                </div>
                {ev.prizes && (
                  <div className="meta-col">
                    <span className="meta-label">Prize Bounty</span>
                    <strong className="gold">{ev.prizes}</strong>
                  </div>
                )}
                <div className="actions-col">
                  <button className="btn" onClick={() => onSelectEvent(ev)}>
                    View Details
                  </button>
                </div>
              </div>

              {ev.poc && (
                <div className="mgmt-card-poc">
                  <span className="mono">Event POC</span>
                  <strong>{ev.poc}</strong>
                </div>
              )}
            </div>
            )
          })}
        </div>

        {filteredEvents.length === 0 && (
          <div className="empty-results-box">
            <h3>No management arenas found</h3>
            <p>Try adjusting your search criteria or resetting filters.</p>
            <button className="btn ghost" onClick={() => { setSelectedDomain('All'); setSearchQuery(''); }}>
              Reset Filters
            </button>
          </div>
        )}

      </div>

      {consoleOpen && (
        <HackathonConsole onClose={() => setConsoleOpen(false)} onOpenRegister={onOpenRegister} />
      )}
    </div>
  )
}
