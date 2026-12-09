import React, { useState } from 'react'
import { MANAGEMENT_EVENTS } from '../utils/confluenceData'

export default function ManagementEventsPage({ onSelectEvent, onBackToHome, onOpenRegister }) {
  const [selectedDomain, setSelectedDomain] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')

  const domains = ['All', 'Executive Leadership & Best Manager', 'Brand Strategy & Digital Campaigns', 'Supply Chain, Logistics & Systems', 'Consulting & Financial Restructuring', 'Corporate Trivia & Dynamic Auctions', 'Startup Inception & Angel Pitch']

  const filteredEvents = MANAGEMENT_EVENTS.filter(ev => {
    const matchesDomain = selectedDomain === 'All' || ev.domain === selectedDomain
    const matchesSearch = ev.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          ev.shortDesc.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          ev.domain.toLowerCase().includes(searchQuery.toLowerCase())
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
            Where artificial intelligence and predictive algorithms meet human boardroom intuition, moral ethics, and crisis leadership. Explore our 6 flagship competitive domains below.
          </p>

          <div className="subpage-quick-stats">
            <div>
              <strong>11 Flagship Events</strong>
              <small>Leadership, Finance, Analytics, Marketing, HR, Operations & Hackathon</small>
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
        </div>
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
              {dom === 'All' ? 'All Arenas' : dom.split('&')[0]}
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
                <span className="domain-tag">{ev.domain}</span>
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
                    Join Confluence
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

        {/* Global Register Banner */}
        <div className="subpage-cta-banner">
          <div className="cta-left">
            <h3>Ready to stake your claim in the boardroom?</h3>
            <p>Nominate your institution's delegation or register as an individual contender.</p>
          </div>
          <div className="cta-right">
            <button className="btn" onClick={onOpenRegister}>
              Generate Delegate Dossier
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
