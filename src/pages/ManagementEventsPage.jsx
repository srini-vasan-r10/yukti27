import React, { useRef, useState } from 'react'
import { MANAGEMENT_EVENTS, HACKATHON_EVENT } from '../utils/confluenceData'
import HackathonConsole from '../components/HackathonConsole'

export default function ManagementEventsPage({ onSelectEvent, onBackToHome, onOpenRegister }) {
  const [selectedDomain, setSelectedDomain] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [activeSection, setActiveSection] = useState('hack-overview')
  const paneRef = useRef(null)

  // The window's source list: select a section and bring it into the pane.
  const goToSection = (id) => {
    setActiveSection(id)
    const target = paneRef.current?.querySelector(`#${id}`)
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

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
              <strong>12 Management Tracks</strong>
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

      {/* ═══ FLAGSHIP HACKATHON — the twelfth management track, in a window of its own ═══ */}
      {HACKATHON_EVENT && (
        <div className="subpage-content-container hack-track-wrap">
          <section className="hack-mac" id="hackathon" aria-labelledby="hackathon-title">
            <div className="hack-mac-window">
              <div className="hack-mac-titlebar">
                <span className="hack-mac-lights" aria-hidden="true">
                  <i /><i /><i />
                </span>
                <span className="hack-mac-appname">Hackathon</span>
                <span className="hack-mac-trail">YUKTI ’27 · Flagship</span>
                <span className="hack-mac-flag">The twelfth management track</span>
              </div>

              <div className="hack-mac-toolbar">
                <span className="hack-mac-tooltitle">AI for Business Reinvention</span>
                <div className="hack-mac-tools">
                  <a
                    className="hack-mac-tbtn"
                    href="mailto:yukti@tsm.ac.in?subject=YUKTI%20%2727%20Hackathon%20enquiry"
                  >
                    Ask the team
                  </a>
                  <button type="button" className="hack-mac-tbtn" onClick={() => setConsoleOpen(true)}>
                    &gt;_ Console
                  </button>
                  <button type="button" className="hack-mac-tbtn is-primary" onClick={enterHackathon}>
                    Enter the Hackathon
                  </button>
                </div>
              </div>

              <div className="hack-mac-body">
                <nav className="hack-mac-sidebar" aria-label="Hackathon sections">
                  <div className="hack-mac-sidehead">Flagship</div>
                  {[
                    ['hack-overview', 'Overview', 'Overview', 'grid'],
                    ['hack-facts', 'Entry and facts', 'Facts', 'list'],
                    ['hack-contact', 'Contact', 'Contact', 'person'],
                  ].map(([id, label, short, icon]) => (
                    <button
                      key={id}
                      type="button"
                      className={`hack-mac-sideitem ${activeSection === id ? 'is-active' : ''}`}
                      onClick={() => goToSection(id)}
                    >
                      <span className="hack-mac-sideicon" aria-hidden="true">
                        {icon === 'grid' && (
                          <svg viewBox="0 0 12 12" width="12" height="12" fill="currentColor">
                            <rect x="0" y="0" width="5" height="5" rx="1.2" />
                            <rect x="7" y="0" width="5" height="5" rx="1.2" />
                            <rect x="0" y="7" width="5" height="5" rx="1.2" />
                            <rect x="7" y="7" width="5" height="5" rx="1.2" />
                          </svg>
                        )}
                        {icon === 'list' && (
                          <svg viewBox="0 0 12 12" width="12" height="12" fill="currentColor">
                            <rect x="0" y="1" width="12" height="2" rx="1" />
                            <rect x="0" y="5" width="12" height="2" rx="1" />
                            <rect x="0" y="9" width="8" height="2" rx="1" />
                          </svg>
                        )}
                        {icon === 'person' && (
                          <svg viewBox="0 0 12 12" width="12" height="12" fill="currentColor">
                            <circle cx="6" cy="3.6" r="2.6" />
                            <path d="M1 11.6c0-2.6 2.2-4.2 5-4.2s5 1.6 5 4.2z" />
                          </svg>
                        )}
                      </span>
                      <span className="hack-mac-sideitem-label">
                        <span className="hack-mac-label-long">{label}</span>
                        <span className="hack-mac-label-short">{short}</span>
                      </span>
                    </button>
                  ))}
                  <div className="hack-mac-sidefoot">
                    <span>{hackDate || 'Date to be announced'}</span>
                    <span>{HACKATHON_EVENT.duration || '12 hours'}</span>
                  </div>
                </nav>

                <div className="hack-mac-pane" ref={paneRef}>
                  <section className="hack-mac-section" id="hack-overview">
                    <p className="hack-mac-eyebrow">Flagship hackathon · shown on its own</p>
                    <h2 className="hack-mac-title" id="hackathon-title">HACKATHON</h2>
                    <p className="hack-mac-sub">{HACKATHON_EVENT.domain || 'AI for Business Reinvention'}</p>
                    <p className="hack-mac-tagline">// {HACKATHON_EVENT.tagline || 'Beyond limits, reinvent possibilities'}</p>
                    <p className="hack-mac-note">
                      The twelfth management track, showcased separately as the festival’s flagship hackathon:
                      its own section, its own date, its own prize and its own rules. A real business problem,
                      answered with code, with AI as the tool rather than the subject. The eleven numbered
                      arenas below are for the management schools; this one is for the engineers.
                    </p>
                  </section>

                  <section className="hack-mac-section" id="hack-facts">
                    <h3 className="hack-mac-h">Entry and facts</h3>
                    <div className="hack-mac-group">
                      <div className="hack-mac-row">
                        <span className="k">Date</span>
                        <span className="v">{hackDate || 'To be announced'}</span>
                      </div>
                      <div className="hack-mac-row">
                        <span className="k">Duration</span>
                        <span className="v">{HACKATHON_EVENT.duration || '12 hours'}</span>
                      </div>
                      <div className="hack-mac-row">
                        <span className="k">Team</span>
                        <span className="v">{HACKATHON_EVENT.teamSize || 'Team of 2 to 3'}</span>
                      </div>
                      <div className="hack-mac-row">
                        <span className="k">Open to</span>
                        <span className="v">
                          {HACKATHON_EVENT.eligibility?.targetAudience || 'Engineering students, UG and PG'} only
                        </span>
                      </div>
                      <div className="hack-mac-row">
                        <span className="k">Entry fee</span>
                        <span className="v">{HACKATHON_EVENT.fee || '₹500 (per participant)'}</span>
                      </div>
                      <div className="hack-mac-row is-strong">
                        <span className="k">Prize pool</span>
                        <span className="v">{HACKATHON_EVENT.prizes || '₹50,000'}</span>
                      </div>
                      <div className="hack-mac-row">
                        <span className="k">Mode</span>
                        <span className="v">Offline, on campus at TSM Madurai</span>
                      </div>
                      <div className="hack-mac-row">
                        <span className="k">College ID</span>
                        <span className="v">Required at the desk</span>
                      </div>
                    </div>
                  </section>

                  <section className="hack-mac-section" id="hack-contact">
                    <h3 className="hack-mac-h">Contact</h3>
                    <div className="hack-mac-group">
                      <a className="hack-mac-row" href="tel:+917558187784">
                        <span className="k">Gabriah</span>
                        <span className="v">75581 87784</span>
                      </a>
                      <a className="hack-mac-row" href="tel:+919865884480">
                        <span className="k">Preethi Rathna</span>
                        <span className="v">98658 84480</span>
                      </a>
                      <a
                        className="hack-mac-row"
                        href="mailto:yukti@tsm.ac.in?subject=YUKTI%20%2727%20Hackathon%20enquiry"
                      >
                        <span className="k">Hackathon team</span>
                        <span className="v">yukti@tsm.ac.in</span>
                      </a>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          </section>
        </div>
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
