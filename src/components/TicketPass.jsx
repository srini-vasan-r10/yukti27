import React from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { useEdition, datesRange } from '../utils/editionStore'

/**
 * YUKTI '27 — the gate pass.
 *
 * A dark pass card, the shape a venue hands you at the door: the emblem and
 * the fest line with a glowing constellation running off the right edge, a
 * band that says what the card is, the delegate's particulars and the arenas
 * on the left, the scannable code on the right, and a status strip along the
 * bottom. Gold on plum, the fest's own two colours.
 *
 * One component draws it everywhere: the pass page, the app window around it,
 * the PDF and the mail. The PDF is a canvas capture, so everything here is a
 * plain box, an image or a shadow: no gradients that fade, no blend modes. The
 * QR canvas is frozen to a PNG by freezeQrCanvases() in passPdf.js before the
 * capture, which is what keeps the mailed pass from losing its code.
 */
const PLUM = '#1B0F2B'
const INK = '#F3ECFA'
const CREAM = '#F7F1E3'
const GOLD = '#E8C57A'
const GOLD_DIM = 'rgba(232,197,122,0.8)'
const HAIR = 'rgba(232,197,122,0.35)'

const MARK = `${import.meta.env.BASE_URL || '/'}yukti-mark-160.png`

const label = {
  fontSize: '9.5px',
  letterSpacing: '2.2px',
  textTransform: 'uppercase',
  color: GOLD_DIM,
  fontWeight: 700,
}

/** Deterministic bars from the pass code: same code, same pattern, every time. */
function barsFor(code) {
  const text = String(code || 'YUKTI')
  const bars = []
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i)
    bars.push(1 + (c % 2), 2 + ((c >> 1) % 2), 1 + ((c >> 2) % 3))
  }
  bars.push(1, 2, 1, 1, 3, 1)
  return bars
}

/**
 * A constellation of gold nodes drifting off the right edge, with a plum halo
 * behind it. Drawn from plain boxes and shadows so the PDF capture keeps it.
 */
function Motif() {
  const nodes = [
    [30, 22, 4], [78, 10, 3], [118, 34, 5], [166, 16, 3], [206, 44, 4],
    [250, 22, 3], [292, 50, 5], [104, 62, 3], [188, 70, 4], [244, 76, 3],
    [322, 24, 4], [352, 62, 3],
  ]
  const links = [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [7, 8], [8, 9],
    [2, 7], [7, 10], [10, 6], [9, 11], [4, 8],
  ]
  return (
    <div className="gatepass-motif" aria-hidden="true">
      <span className="gatepass-motif-halo" />
      {links.map(([a, b], i) => {
        const [x1, y1] = nodes[a]
        const [x2, y2] = nodes[b]
        const dx = x2 - x1
        const dy = y2 - y1
        const len = Math.sqrt(dx * dx + dy * dy)
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI
        return (
          <span
            key={`l${i}`}
            style={{
              position: 'absolute',
              left: `${x1}px`,
              top: `${y1}px`,
              width: `${len}px`,
              height: '1px',
              background: 'linear-gradient(90deg, rgba(232,197,122,0.55), rgba(168,120,255,0.35))',
              transform: `rotate(${angle}deg)`,
              transformOrigin: '0 0',
            }}
          />
        )
      })}
      {nodes.map(([x, y, r], i) => (
        <span
          key={`n${i}`}
          style={{
            position: 'absolute',
            left: `${x - r}px`,
            top: `${y - r}px`,
            width: `${r * 2}px`,
            height: `${r * 2}px`,
            borderRadius: '50%',
            background: i % 3 === 0 ? '#F3DFAE' : GOLD,
            boxShadow: i % 3 === 0
              ? '0 0 10px 3px rgba(232,197,122,0.55)'
              : '0 0 8px 2px rgba(168,120,255,0.45)',
          }}
        />
      ))}
    </div>
  )
}

function Line({ name, children }) {
  return (
    <div className="gatepass-line">
      <span className="gatepass-line-label">{name}:</span>
      <span className="gatepass-line-value">{children}</span>
    </div>
  )
}

export default function TicketPass({ pass, passUrl }) {
  const edition = useEdition()
  if (!pass) return null

  const arenas = Array.isArray(pass.arenas) ? pass.arenas.filter((a) => a && a.title) : []
  const pendingArenas = Array.isArray(pass.pending_arenas) ? pass.pending_arenas.filter((a) => a && a.title) : []
  const code = pass.code || pass.reg_id || ''
  const verified = Boolean(pass.verified)
  const qr = String(passUrl || '').trim()
  const bars = barsFor(code)

  return (
    <div className="gatepass">
      {/* ── head ─────────────────────────────────────────────── */}
      <div className="gatepass-head">
        <div className="gatepass-mark">
          <img src={MARK} alt="" width="40" height="40" style={{ display: 'block', width: '40px', height: '40px', objectFit: 'contain' }} />
        </div>
        <div style={{ position: 'relative', zIndex: 2 }}>
          <div className="gatepass-name">YUKTI &rsquo;27</div>
          <div className="gatepass-sub">Thiagarajar School of Management &middot; Madurai</div>
        </div>
        <Motif />
      </div>

      {/* ── band ─────────────────────────────────────────────── */}
      <div className="gatepass-band">Official gate pass &amp; entry ticket &mdash; Delegate</div>

      {/* ── body ─────────────────────────────────────────────── */}
      <div className="gatepass-grid">
        <div style={{ minWidth: 0 }}>
          <Line name="Attendee">{pass.name || 'Delegate'}</Line>
          <Line name="Team">{pass.team_name || 'Solo delegate'}</Line>
          <Line name="Organization / College">{pass.college || 'Not recorded'}</Line>

          <div className="gatepass-access">
            <div style={label}>Arena access</div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#FFFFFF', marginTop: '4px', lineHeight: 1.4, letterSpacing: '0.3px' }}>
              {arenas.length ? arenas.map((a) => a.title).join(' \u00b7 ') : 'All arenas'}
            </div>
            {pendingArenas.length > 0 && (
              <div style={{ fontSize: '11px', color: 'rgba(241,228,198,0.6)', marginTop: '4px' }}>
                Awaiting payment: {pendingArenas.map((a) => a.title).join(' \u00b7 ')}
              </div>
            )}
          </div>

          <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#FFFFFF', letterSpacing: '1.6px', textTransform: 'uppercase' }}>
            {datesRange(edition)}
          </div>
          <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'rgba(247,241,227,0.9)', letterSpacing: '1.2px', textTransform: 'uppercase', marginTop: '5px' }}>
            {edition.venue}
          </div>

          <div className="gatepass-pill" style={{ marginTop: '20px' }}>Delegate &middot; All events</div>
        </div>

        {/* ── QR column ──────────────────────────────────────── */}
        <div className="gatepass-right">
          <div className="gatepass-qr">
            {qr ? <QRCodeCanvas value={qr} size={192} bgColor="#ffffff" fgColor={PLUM} level="H" /> : null}
            {/* The crest sits over the code as a plain image, not inside the
                canvas: an image drawn into the canvas would taint it and the
                freeze step could not read it back. */}
            <span className="gatepass-qr-crest">
              <img src={MARK} alt="" width="30" height="30" style={{ display: 'block', width: '30px', height: '30px', objectFit: 'contain' }} />
            </span>
          </div>

          <div style={{ background: '#FFFFFF', borderRadius: '8px', padding: '8px 10px 5px', marginTop: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '2px', height: '28px' }}>
              {bars.map((w, i) => (
                <span
                  key={`b${i}`}
                  style={{
                    width: `${w}px`,
                    height: i % 3 === 0 ? '28px' : '23px',
                    background: i % 2 === 0 ? PLUM : 'rgba(27,15,43,0.5)',
                    display: 'block',
                  }}
                />
              ))}
            </div>
            <div style={{ fontFamily: "'Courier New', Courier, monospace", fontSize: '12.5px', fontWeight: 700, letterSpacing: '2px', color: PLUM, marginTop: '5px' }}>
              ID: {code}
            </div>
          </div>
          <div className="gatepass-micro">Secure microtext verification &middot; {code}</div>
        </div>
      </div>

      {/* ── foot ─────────────────────────────────────────────── */}
      <div className="gatepass-foot">
        <span>{verified ? 'Status: Verified & Active' : 'Status: Payment Pending'}</span>
        <span style={{ color: HAIR }}>&middot;</span>
        <span>{verified ? 'Check-in Enabled' : 'Not admitted until verified'}</span>
        <span style={{ color: HAIR }}>&middot;</span>
        <span style={{ fontFamily: "'Courier New', Courier, monospace", letterSpacing: '1.4px' }}>Pass {code}</span>
      </div>
    </div>
  )
}
