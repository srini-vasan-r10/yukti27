import React, { useState } from 'react'
import { MANAGEMENT_EVENTS, HACKATHON_EVENT } from '../utils/confluenceData'
import HackathonConsole from '../components/HackathonConsole'

export default function ManagementEventsPage({ onSelectEvent, onBackToHome, onOpenRegister }) {
  const [selectedDomain, setSelectedDomain] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [consoleOpen, setConsoleOpen] = useState(false)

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
              <strong>11 Management Events</strong>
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

      {/* ═══ FLAGSHIP HACKATHON — its own track, for engineering students ═══ */}
      {HACKATHON_EVENT && (
        <div className="subpage-content-container hack-track-wrap">
          <section className="hack-panel" aria-labelledby="hackathon-title">
            <div className="hack-panel-head">
              <span className="hack-dot gold" />
              <span className="hack-dot" />
              <span className="hack-dot" />
              <span className="hack-file">separate track · engineering students · yukti-hackathon</span>
            </div>

            <div className="hack-body">
              <div className="hack-kicker">Track 02 · Beyond the Management Arenas</div>
              <h2 className="hack-title" id="hackathon-title">HACKATHON</h2>
              <p className="hack-sub">AI for Business Reinvention</p>
              <p className="hack-tagline">// Beyond limits, reinvent possibilities.</p>

              <p className="hack-lede">
                A build track of its own, run apart from the eleven management events and open to engineering
                students. Teams take a real business problem and answer it with code, using AI as the tool rather
                than the subject. Management students compete in the arenas above; this one is for the engineers.
              </p>

              <div className="hack-term" role="group" aria-label="Hackathon track brief">
                <div className="hack-line">
                  <span className="prompt">yukti27@tsm</span><span className="path">:~/hackathon$</span>{' '}
                  <span className="cmd">./brief --track engineering</span>
                </div>
                <div className="hack-out">
                  <div><span className="arrow">&gt;</span> <span className="key">track</span><span className="eq">=</span> <span className="val">HACKATHON</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">theme</span><span className="eq">=</span> <span className="val">AI for Business Reinvention</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">tagline</span><span className="eq">=</span> <span className="val">Beyond limits, reinvent possibilities</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">open to</span><span className="eq">=</span> <span className="val">engineering students, UG and PG</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">format</span><span className="eq">=</span> <span className="val">team build</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">prize pool</span><span className="eq">=</span> <span className="val">₹50,000</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">work</span><span className="eq">=</span> <span className="val">a real business problem, answered with code</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">enter</span><span className="eq">=</span> <span className="val">register on the YUKTI ’27 portal</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">ask</span><span className="eq">=</span> <span className="val">Gabriah 75581 87784 · Preethi Rathna 98658 84480</span></div>
                </div>
                <div className="hack-line">
                  <span className="prompt">yukti27@tsm</span><span className="path">:~/hackathon$</span>{' '}
                  <span className="hack-cursor" aria-hidden="true" />
                </div>
              </div>

              <div className="hack-grid">
                <div className="hack-cell"><span>Open to</span><strong>Engineering students, UG &amp; PG</strong></div>
                <div className="hack-cell"><span>Theme</span><strong>AI for business reinvention</strong></div>
                <div className="hack-cell"><span>Format</span><strong>Team build</strong></div>
                <div className="hack-cell"><span>How to enter</span><strong>YUKTI ’27 portal</strong></div>
                <div className="hack-cell"><span>POC</span><strong>Gabriah 75581 87784 · Preethi Rathna 98658 84480</strong></div>
              </div>

              <div className="hack-actions">
                <a
                  className="btn"
                  href="mailto:yukti@tsm.ac.in?subject=YUKTI%20%2727%20Hackathon%20enquiry"
                >
                  Ask the hackathon team
                </a>
                <button type="button" className="hack-console-btn" onClick={() => setConsoleOpen(true)}>
                  &gt;_ open console
                </button>
                <span className="hack-note">
                  The brief above is the track’s own. For the schedule or the rounds, call Gabriah on 75581 87784 or Preethi Rathna on 98658 84480, or write to yukti@tsm.ac.in.
                </span>
              </div>
            </div>
          </section>
        </div>
      )}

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
