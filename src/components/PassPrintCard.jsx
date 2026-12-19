import { useEdition, datesRange, datesShort } from '../utils/editionStore'
import React from 'react'
import { QRCodeCanvas } from 'qrcode.react'

/**
 * YUKTI '27 — the pass as it is printed and mailed.
 *
 * A document, not a page of the site: the whole sheet is used, the delegate's
 * name and the code are the largest things after the crest, and the QR is big
 * enough to scan off paper. Drawn at 780x1100 so the rendered image drops onto
 * an A4 page with 15mm margins and nothing stretched.
 */
const GOLD = '#F5D77F'
const GOLD_LINE = '#C59B3C'
const INK = '#EDE6F5'
const DIM = '#B9AECB'

const label = {
  fontFamily: "'Helvetica Neue', Arial, sans-serif",
  fontSize: '15px',
  letterSpacing: '4px',
  textTransform: 'uppercase',
  color: GOLD_LINE,
  fontWeight: 600,
}

const rupees = (n) => `\u20b9${Number(n || 0).toLocaleString('en-IN')}`

export default function PassPrintCard({ pass, passUrl }) {
  const edition = useEdition()
  if (!pass) return null
  const arenas = Array.isArray(pass.arenas) ? pass.arenas : []
  const code = pass.code || pass.reg_id || ''
  const verified = Boolean(pass.verified)
  const perHead = pass.participants ? Number(pass.amount) / Number(pass.participants) : Number(pass.amount)

  return (
    <div
      style={{
        width: '780px',
        minHeight: '1100px',
        boxSizing: 'border-box',
        background: 'linear-gradient(160deg, #150A21 0%, #0b0514 55%, #150A21 100%)',
        color: INK,
        fontFamily: "'Helvetica Neue', Arial, sans-serif",
        padding: '44px 46px 38px',
        display: 'flex',
        flexDirection: 'column',
        border: `2px solid ${GOLD_LINE}`,
        position: 'relative',
      }}
    >
      {/* head */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '22px', borderBottom: `1px solid rgba(197,155,60,0.45)`, paddingBottom: '22px' }}>
        <img src="/yukti-logo.png" alt="" style={{ width: '86px', height: '86px', objectFit: 'contain' }} />
        <div style={{ flex: 1 }}>
          <div style={{ ...label, fontSize: '14px', letterSpacing: '5px' }}>Thiagarajar School of Management, Madurai</div>
          <div style={{ fontSize: '46px', fontWeight: 700, letterSpacing: '1px', color: GOLD, lineHeight: 1.05, marginTop: '4px' }}>YUKTI &rsquo;27</div>
          <div style={{ fontSize: '18px', color: DIM, letterSpacing: '1.5px', marginTop: '4px' }}>{datesRange(edition)} &middot; TSM Madurai</div>
        </div>
        <img src="/tsm-logo.png" alt="" style={{ width: '86px', height: '86px', objectFit: 'contain' }} />
      </div>

      {/* delegate */}
      <div style={{ marginTop: '34px' }}>
        <div style={label}>Delegate</div>
        <div style={{ fontSize: '78px', fontWeight: 700, lineHeight: 1.0, marginTop: '6px', letterSpacing: '-0.5px' }}>{pass.name || 'Delegate'}</div>
        <div style={{ fontSize: '22px', color: DIM, marginTop: '10px' }}>
          {[pass.college, pass.team_name ? `Team ${pass.team_name}` : ''].filter(Boolean).join(' \u00b7 ') || '\u2014'}
        </div>
      </div>

      {/* code + state */}
      <div style={{ marginTop: '26px', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '20px' }}>
        <div>
          <div style={label}>Pass code</div>
          <div style={{ fontFamily: "'Courier New', monospace", fontSize: '68px', fontWeight: 700, letterSpacing: '6px', color: GOLD, marginTop: '4px' }}>{code}</div>
        </div>
        <div
          style={{
            border: `1.5px solid ${verified ? '#9be3a8' : GOLD_LINE}`,
            color: verified ? '#9be3a8' : GOLD,
            borderRadius: '999px',
            padding: '10px 20px',
            fontSize: '17px',
            letterSpacing: '3px',
            textTransform: 'uppercase',
            fontWeight: 700,
            whiteSpace: 'nowrap',
          }}
        >
          {verified ? 'Verified' : 'Not verified'}
        </div>
      </div>

      {/* arenas + QR */}
      <div style={{ marginTop: '34px', display: 'flex', gap: '30px', alignItems: 'flex-start', flex: 1 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignSelf: 'stretch' }}>
          <div style={label}>Arenas</div>
          <div style={{ marginTop: '12px' }}>
            {arenas.length === 0 && <div style={{ fontSize: '22px', color: DIM }}>No arena recorded</div>}
            {arenas.map((arena, index) => (
              <div
                key={`${arena.title}-${index}`}
                style={{
                  padding: '18px 0',
                  borderBottom: '1px solid rgba(197,155,60,0.22)',
                }}
              >
                <div style={{ fontSize: '27px', fontWeight: 600 }}>{arena.title}</div>
                {arena.members ? <div style={{ fontSize: '18px', color: DIM, marginTop: '4px' }}>{arena.members}</div> : null}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 'auto', paddingTop: '22px' }}>
            <div style={{ ...label, fontSize: '14px' }}>Total paid</div>
            <div style={{ fontSize: '30px', fontWeight: 700, color: GOLD }}>{rupees(pass.amount)}</div>
          </div>
          {perHead && Number(pass.participants) > 1 ? (
            <div style={{ textAlign: 'right', fontSize: '16px', color: DIM, marginTop: '2px' }}>
              {rupees(perHead)} per participant &middot; {pass.participants} participants
            </div>
          ) : null}
        </div>

        <div style={{ width: '300px', textAlign: 'center' }}>
          <div style={{ background: '#ffffff', borderRadius: '18px', padding: '18px 18px 12px' }}>
            {passUrl ? <QRCodeCanvas value={passUrl} size={260} bgColor="#ffffff" fgColor="#0b0514" level="M" /> : null}
            <div style={{ fontFamily: "'Courier New', monospace", fontSize: '22px', fontWeight: 700, letterSpacing: '2px', color: '#0b0514', marginTop: '10px' }}>{code}</div>
          </div>
          <div style={{ fontSize: '15px', color: DIM, marginTop: '10px', lineHeight: 1.4 }}>The desk scans this, then checks the name above.</div>
        </div>
      </div>

      {/* what it admits to */}
      <div style={{ marginTop: '26px', display: 'flex', gap: '18px' }}>
        {[
          ['Dates', datesShort(edition)],
          ['Venue', 'TSM Madurai'],
          ['Entry', 'All three days'],
        ].map(([k, v]) => (
          <div key={k} style={{ flex: 1, border: '1px solid rgba(197,155,60,0.28)', borderRadius: '14px', padding: '14px 16px', background: 'rgba(197,155,60,0.05)' }}>
            <div style={{ ...label, fontSize: '13px', letterSpacing: '3px' }}>{k}</div>
            <div style={{ fontSize: '20px', marginTop: '6px', color: INK }}>{v}</div>
          </div>
        ))}
      </div>

      {/* foot */}
      <div style={{ borderTop: '1px solid rgba(197,155,60,0.4)', paddingTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '15px', color: DIM }}>
        <div>Show this pass at the registration desk. One pass per docket, not transferable.</div>
        <div style={{ fontFamily: "'Courier New', monospace", letterSpacing: '1px' }}>{pass.reg_id || ''}</div>
      </div>
    </div>
  )
}
