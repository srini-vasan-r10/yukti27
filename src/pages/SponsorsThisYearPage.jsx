import React, { useEffect, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'

/**
 * YUKTI — this year's partners.
 *
 * A hidden page, no nav link and no sitemap entry: it is ready for the season's
 * sponsors as they sign. It reads the edition the site is currently pointing at
 * (29th for YUKTI '27) and shows that edition's rows only, so last year's logos
 * never appear here twice. Empty until rows are added for this edition.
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
        const current = Number(ed?.number) || 29
        if (alive) setEdition(current)
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/sponsors?select=*&archived=eq.false&edition_number=eq.${current}&order=sort_order.asc`,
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
                    {/* No logo yet: the tile carries the name and tier alone, which
                        reads better than a white empty frame. */}
                    {sp.logo_url ? (
                      <div className="marquee-tile-logo-frame">
                        <img src={sp.logo_url} alt={sp.name} className="marquee-sponsor-img" loading="lazy" decoding="async" />
                      </div>
                    ) : null}
                    <div className="marquee-tile-info">
                      <span className="marquee-sp-name">{sp.name}</span>
                      {sp.tier || sp.partner_type ? (
                        <span
                          className="mono"
                          style={{
                            display: 'inline-block',
                            marginTop: '4px',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            border: '1px solid rgba(245,215,127,0.45)',
                            color: '#F5D77F',
                            fontSize: '0.66rem',
                            letterSpacing: '0.08em',
                            textTransform: 'uppercase',
                          }}
                        >
                          {sp.tier || sp.partner_type}
                        </span>
                      ) : null}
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
