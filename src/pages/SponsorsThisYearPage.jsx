import React, { useEffect, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import Yukti26SponsorsPage from './Yukti26SponsorsPage'

/**
 * YUKTI — this year's partners.
 *
 * The site's one sponsors wall, at /sponsors. It reads the edition the site is
 * currently pointing at (29th for YUKTI '27) and shows that edition's rows
 * only. While that table has no rows for this edition the page carries last
 * year's wall underneath as a section, so it is never blank; that section
 * disappears on its own once the first row for this edition exists.
 */
const BROCHURE = '/sponsorship-brochure.pdf'

export default function SponsorsThisYearPage({ onBackToHome }) {
  const [rows, setRows] = useState([])
  const [edition, setEdition] = useState(null)
  // The brochure file is sent separately. Until it is in public/, the button
  // stays visible but inert, with the reason in plain words: no broken link,
  // no download that lands on the site's own HTML.
  const [brochureReady, setBrochureReady] = useState(false)

  useEffect(() => {
    let alive = true
    fetch(BROCHURE, { method: 'HEAD' })
      .then((res) => {
        const type = (res.headers.get('content-type') || '').toLowerCase()
        if (alive) setBrochureReady(res.ok && !type.includes('html'))
      })
      .catch(() => {
        if (alive) setBrochureReady(false)
      })
    return () => {
      alive = false
    }
  }, [])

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
          <p style={{ textAlign: 'center', color: '#b6a8cb', maxWidth: '56ch', margin: '0 auto', padding: '20px 16px 10px' }}>
            This year’s partners are not listed yet. They will appear here as they come in.
          </p>
        ) : (
          <div className={`sponsors-marquee-track-wrap${rows.length === 1 ? ' is-single' : ''}`}>
            <div className={`sponsors-marquee-track${rows.length === 1 ? ' is-single' : ' single-line-loop'}`}>
              {(rows.length === 1 ? rows : [...rows, ...rows]).map((sp, idx) => (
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

      {/* Until this year's table has rows, the wall carries last year's
          sponsors underneath so the page is never blank. It disappears on its
          own the moment a row for this edition exists. */}
      {rows.length === 0 && <Yukti26SponsorsPage embedded />}

      {/* The brochure, carried over from the old /sponsorship page: this is the
          official sponsorship page now, so the download lives here. */}
      <section style={{ padding: '4px 16px 56px' }}>
        <div className="brochure-action" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          {brochureReady ? (
            <a className="btn brochure-btn" href={BROCHURE} download>
              Download the sponsorship brochure
            </a>
          ) : (
            <span className="btn brochure-btn brochure-btn-waiting" aria-disabled="true">
              Download the sponsorship brochure
            </span>
          )}
          {!brochureReady && <p className="brochure-note">The brochure is on its way and will be here shortly.</p>}
        </div>
      </section>
    </div>
  )
}
