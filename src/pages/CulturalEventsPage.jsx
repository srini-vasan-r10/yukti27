import { useEdition, dayLong } from '../utils/editionStore'
import React, { useState } from 'react'
import { CULTURAL_EVENTS } from '../utils/confluenceData'
import ShareArenaLink from '../components/ShareArenaLink'

export default function CulturalEventsPage({ onSelectEvent, onBackToHome, onOpenRegister }) {
  const edition = useEdition()
  const [selectedCategory, setSelectedCategory] = useState('All')

  // Category labels are the subtitles printed against each event in the cultural brochure.
  const categories = ['All', ...new Set(CULTURAL_EVENTS.map(ev => ev.category).filter(Boolean))]

  const filteredEvents = CULTURAL_EVENTS.filter(ev => {
    return selectedCategory === 'All' || ev.category === selectedCategory
  })

  return (
    <div className="subpage-wrapper">
      {/* Page Hero */}
      <div className="subpage-hero cultural-hero-gradient">
        <div className="subpage-hero-content">
          <button className="back-breadcrumb-btn" onClick={onBackToHome}>
            ← Return to Confluence
          </button>
          <div className="eyebrow mono" style={{ marginTop: '1rem' }}>
            Beyond Business · The Grand Cultural Confluence
          </div>
          <h1 className="subpage-title">
            Cultural <span className="gold">Confluence</span>
          </h1>
          <p className="subpage-lead">
            When theatrical craft, high-octane musical battles, and avant-garde runway design take the spotlight. Explore the cultural competitions of YUKTI ’27.
          </p>

          <div className="subpage-quick-stats">
            <div>
              <strong>{CULTURAL_EVENTS.length} Cultural Tracks</strong>
              <small>Singing, Bands, Dance, Theatre, Photo, Reels & Cipher Hunt</small>
            </div>
            <div>
              <strong>Open Stage</strong>
              <small>Auditorium, Open Amphitheatre & Madurai Heritage</small>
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
              href="/brochures/YUKTI27-Cultural-Events-Brochure.pdf"
              download="YUKTI27-Cultural-Events-Brochure.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Cultural Events Brochure (PDF)
            </a>
            <a
              className="btn ghost"
              href="/brochures/YUKTI27-Outreach-Flyer.pdf"
              download="YUKTI27-Outreach-Flyer.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Outreach Flyer (PDF)
            </a>
          </div>
        </div>
      </div>

      {/* Filter Row */}
      <div className="filter-controls-container">
        <div className="category-pills-row">
          {categories.map((cat) => (
            <button
              key={cat}
              className={`cat-filter-pill ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat === 'All' ? 'All Disciplines' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Cultural Events List */}
      <div className="subpage-content-container">
        <div className="mgmt-cards-grid">
          {filteredEvents.map((cult) => (
            <div key={cult.id} id={cult.id} className="mgmt-detail-card">
              <div className="mgmt-card-head">
                <span className="mono track-badge">EVENT {cult.num}</span>
                <span className="domain-tag">{cult.category}</span>
                <ShareArenaLink id={cult.id} title={cult.title} />
              </div>

              <h2 className="mgmt-card-title">{cult.title}</h2>

              <div className="mgmt-card-footer">
                <div className="meta-col">
                  <span className="meta-label">Domain</span>
                  <strong>{cult.category}</strong>
                </div>
                <div className="meta-col">
                  <span className="meta-label">Participants</span>
                  <strong>{cult.teamSize}</strong>
                </div>
                <div className="meta-col">
                  <span className="meta-label">Entry Fee</span>
                  {/* The amount on its own line, the qualifier beneath it in
                      small type, so the fee never wraps mid-figure and its
                      label sits on the same baseline as the other two. */}
                  <strong>
                    {String(cult.fee || '').split(' (')[0]}
                    {String(cult.fee || '').includes(' (') && (
                      <span className="meta-sub">({String(cult.fee).split(' (')[1]}</span>
                    )}
                  </strong>
                </div>
                {cult.prizes && (
                  <div className="meta-col">
                    <span className="meta-label">Prize Bounty</span>
                    <strong className="gold">{cult.prizes}</strong>
                  </div>
                )}
                <div className="actions-col">
                  <button className="btn" onClick={() => onSelectEvent(cult)}>
                    View Details
                  </button>
                </div>
              </div>

              {cult.poc && (
                <div className="mgmt-card-poc">
                  <span className="mono">Event POC</span>
                  <strong>{cult.poc}</strong>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* General Rules (from the official cultural brochure) */}
        <div className="mgmt-detail-card" style={{ marginTop: '28px' }}>
          <div className="mgmt-card-head">
            <span className="mono track-badge">GENERAL RULES</span>
            <span className="domain-tag">Applies to all cultural events</span>
          </div>
          <ul style={{ paddingLeft: '18px', marginTop: '14px', fontSize: '0.88rem', color: '#b6a8cb', lineHeight: 1.7 }}>
            <li>All cultural events will be held on {dayLong(edition, 'end')}, except Riff Rumbles ({dayLong(edition, 'middle')}) and Rampherit ({dayLong(edition, 'start')}).</li>
            <li>There is no limit on the number of teams a college can send for any event (except Floor Faceoff: only 2 participants from the same college).</li>
            <li>The decisions made by the judges will be final and binding. In case of any dispute, the decision of the judges is final.</li>
            <li>All participants must follow the specified team size for each event.</li>
            <li>All participants must carry their college ID for verification; a bonafide certificate from the college will also be accepted.</li>
            <li>Please ensure timely arrival for all events. Late arrivals may result in disqualification.</li>
            <li>Teams selected for further rounds are expected to participate until the conclusion of the event. Withdrawals are not encouraged.</li>
            <li>No refund will be given once registration is done.</li>
            <li>Misconduct may lead to disqualification.</li>
            <li>Detailed event-specific guidelines will be provided on the day of the event.</li>
            <li>Every registered participant gets a complimentary ₹50 food coupon (single use only).</li>
          </ul>
        </div>


      </div>
    </div>
  )
}
