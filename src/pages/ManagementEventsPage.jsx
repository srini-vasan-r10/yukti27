import React, { useState } from 'react'
import { MANAGEMENT_EVENTS, HACKATHON_EVENT } from '../utils/confluenceData'
import HackathonConsole from '../components/HackathonConsole'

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

      {/* ═══ FLAGSHIP HACKATHON — the twelfth management track, given its own band ═══ */}
      {HACKATHON_EVENT && (
        <div className="subpage-content-container hack-track-wrap">
        <section className="hack-flagship" id="hackathon" aria-labelledby="hackathon-title">
          <div className="hack-flagship-head">
            <span className="hack-dot gold" />
            <span className="hack-dot" />
            <span className="hack-dot" />
            <span className="hack-file">flagship track · engineering students · yukti-hackathon</span>
            <span className="hack-flagship-flag">The twelfth management track</span>
          </div>

          <div className="hack-flagship-body">
            <div className="hack-flagship-main">
              <span className="hack-kicker">Beyond the arenas · a build track of its own</span>
              <h2 className="hack-title" id="hackathon-title">HACKATHON</h2>
              <p className="hack-sub">AI for Business Reinvention</p>
              <p className="hack-tagline">// Beyond limits, reinvent possibilities.</p>

              <div className="hack-prize-row">
                <div className="hack-prize is-lead">
                  <span>Prize pool</span>
                  <strong>₹50,000</strong>
                </div>
                <div className="hack-prize">
                  <span>Format</span>
                  <strong>Team build · 2&ndash;3</strong>
                </div>
                {hackDate && (
                  <div className="hack-prize">
                    <span>Date</span>
                    <strong>{hackDate}</strong>
                  </div>
                )}
                <div className="hack-prize">
                  <span>Open to</span>
                  <strong>Engineering UG &amp; PG</strong>
                </div>
              </div>

              <div className="hack-flagship-actions">
                <button type="button" className="btn" onClick={enterHackathon}>
                  Enter the Hackathon
                </button>
                <button type="button" className="hack-console-btn" onClick={() => setConsoleOpen(true)}>
                  &gt;_ open console
                </button>
                <a className="hack-quiet-link" href="mailto:yukti@tsm.ac.in?subject=YUKTI%20%2727%20Hackathon%20enquiry">
                  Ask the hackathon team
                </a>
              </div>

              <p className="hack-note">
                A real business problem, answered with code, with AI as the tool rather than the subject.
                Management students compete in the eleven arenas below; this one is for the engineers.
                For the schedule or the rounds, call Gabriah on 75581 87784 or Preethi Rathna on 98658 84480.
              </p>
            </div>

            <div className="hack-flagship-side">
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
                  <div><span className="arrow">&gt;</span> <span className="key">format</span><span className="eq">=</span> <span className="val">team build, 2&ndash;3 members</span></div>
                  {HACKATHON_EVENT?.duration && (
                    <div><span className="arrow">&gt;</span> <span className="key">duration</span><span className="eq">=</span> <span className="val">{HACKATHON_EVENT.duration}</span></div>
                  )}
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
