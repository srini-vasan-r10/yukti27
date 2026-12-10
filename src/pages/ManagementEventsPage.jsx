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
            Where artificial intelligence and predictive algorithms meet human boardroom intuition, moral ethics, and crisis leadership. Twelve arenas, each shown with the domain label printed beside it on the committee's poster.
          </p>

          <div className="subpage-quick-stats">
            <div>
              <strong>12 Management Events</strong>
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
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '22px' }}>
            <a
              className="btn"
              href="/brochures/YUKTI27-Management-Events-Poster.pdf"
              download="YUKTI27-Management-Events-Poster.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Management Events Poster (PDF)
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
                A build track of its own, run apart from the twelve management events and open to engineering
                students. Teams take a real business problem and answer it with code, using AI as the tool rather
                than the subject. Management students compete in the arenas above; this one is for the engineers.
              </p>

              <div className="hack-term" role="group" aria-label="Hackathon details status">
                <div className="hack-line">
                  <span className="prompt">yukti27@tsm</span><span className="path">:~/hackathon$</span>{' '}
                  <span className="cmd">./register --track engineering</span>
                </div>
                <div className="hack-out">
                  <div><span className="arrow">&gt;</span> <span className="key">audience</span> <span className="eq">=</span> <span className="val">engineering students (UG &amp; PG)</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">focus</span> &nbsp;&nbsp;&nbsp;<span className="eq">=</span> <span className="val">AI for business reinvention</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">dates</span> &nbsp;&nbsp;&nbsp;<span className="eq">=</span> <span className="hack-tba">to be announced by the committee</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">prize</span> &nbsp;&nbsp;&nbsp;<span className="eq">=</span> <span className="hack-tba">to be announced by the committee</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">rounds</span> &nbsp;&nbsp;<span className="eq">=</span> <span className="hack-tba">to be announced by the committee</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">rules</span> &nbsp;&nbsp;&nbsp;<span className="eq">=</span> <span className="hack-tba">to be announced by the committee</span></div>
                  <div><span className="arrow">&gt;</span> <span className="key">status</span> &nbsp;&nbsp;<span className="eq">=</span> <span className="val">schedule awaited · registration opens with it</span></div>
                </div>
                <div className="hack-line">
                  <span className="prompt">yukti27@tsm</span><span className="path">:~/hackathon$</span>{' '}
                  <span className="hack-cursor" aria-hidden="true" />
                </div>
              </div>

              <div className="hack-grid">
                <div className="hack-cell"><span>Open to</span><strong>Engineering students</strong></div>
                <div className="hack-cell"><span>Angle</span><strong>AI for business</strong></div>
                <div className="hack-cell"><span>Format</span><strong>Team build</strong></div>
                <div className="hack-cell"><span>Schedule</span><strong>To be announced</strong></div>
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
                  Dates, prize, rounds and rules are not printed yet. They go up here as soon as the committee releases them.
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
