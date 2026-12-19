import React, { useEffect, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'

/**
 * YUKTI — this year's partners.
 *
 * A hidden page, no nav link and no sitemap entry: it is ready for the season's
 * sponsors as they sign, and it reads the same table the home page uses, for the
 * next edition's number. Empty until rows are added for that edition.
 */
export default function SponsorsThisYearPage({ onBackToHome }) {
  const [rows, setRows] = useState([])
  const [edition, setEdition] = useState(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const ed = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_edition`, {
          method: 'POST',
          headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
          body: '{}',
        }).then((r) => (r.ok ? r.json() : null))
        const next = (Number(ed?.number) || 29) + 1
        if (alive) setEdition(next)
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/sponsors?select=*&archived=eq.false&edition_number=eq.${next}&order=sort_order.asc`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
        )
        if (res.ok && alive) {
          const data = await res.json()
          setRows(Array.isArray(data) ? data : [])
        }
      } catch {
        /* an empty page is the honest answer */
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="subpage-wrapper" style={{ background: 'var(--bg)', position: 'relative' }}>
      <div className="blueprint-top-bar">
        <button className="back-breadcrumb-btn" onClick={onBackToHome}>
          ← Return to YUKTI ’27 Confluence
        </button>
      </div>

      <section className="sponsors-marquee-section" style={{ paddingTop: '20px' }}>
        <div className="marquee-section-head">
          <span className="mono gold">This year’s partners{edition ? ` · edition ${edition}` : ''}</span>
          <h2>Partnering with YUKTI</h2>
        </div>

        {rows.length === 0 ? (
          <p style={{ textAlign: 'center', color: '#b6a8cb', maxWidth: '56ch', margin: '0 auto', padding: '20px 16px 40px' }}>
            This year’s partners are not listed yet. They will appear here as they come in.
          </p>
        ) : (
          <div className="sponsors-marquee-track-wrap">
            <div className="sponsors-marquee-track single-line-loop">
              {[...rows, ...rows].map((sp, idx) => (
                <div key={`${sp.id}-${idx}`} className="marquee-sponsor-tile">
                  <div className="tile-ambient-glow" style={{ background: 'rgba(255,255,255,0.06)' }} />
                  <div className="marquee-tile-content">
                    <div className="marquee-tile-logo-frame">
                      <img src={sp.logo_url} alt={sp.name} className="marquee-sponsor-img" loading="lazy" decoding="async" />
                    </div>
                    <div className="marquee-tile-info">
                      <span className="marquee-sp-name">{sp.name}</span>
                      {sp.partner_type ? <span className="marquee-sp-name" style={{ opacity: 0.6, fontSize: '0.72em' }}>{sp.partner_type}</span> : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
