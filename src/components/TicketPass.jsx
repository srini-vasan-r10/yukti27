import React from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { useEdition, datesRange } from '../utils/editionStore'
import { code128Bars, code128Modules } from '../utils/barcode128'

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
const ART = `${import.meta.env.BASE_URL || '/'}pass-art-edge.png`

const label = {
  fontSize: '9.5px',
  letterSpacing: '2.2px',
  textTransform: 'uppercase',
  color: GOLD_DIM,
  fontWeight: 700,
}

/** The barcode is a real Code 128B encoding of the pass code, not a pattern. */
const BARCODE_INNER = 196

function barcodeFor(code) {
  const bars = code128Bars(code)
  const modules = code128Modules(code)
  return { bars, module: BARCODE_INNER / modules }
}

/**
 * The dark artwork at the right edge of the header: the fest's own emblem
 * plate, cropped to the edge and held back so it reads as surface, not as a
 * badge. Flat opacity only - no glow, no gradient wash.
 */
function Art() {
  return (
    <div className="gatepass-art" aria-hidden="true">
      <img src={ART} alt="" />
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
  const utr = String(pass.utr || '').trim()
  const verified = Boolean(pass.verified)
  const barcode = barcodeFor(code || 'YKT-000000')
  const qr = String(passUrl || '').trim()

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
        <Art />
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

          <div style={{ background: '#FFFFFF', borderRadius: '8px', padding: '8px 10px 5px', margin: '10px auto 0', width: '216px' }}>
            <div data-barcode="pass" style={{ display: 'flex', alignItems: 'stretch', justifyContent: 'center', height: '30px', overflow: 'hidden' }}>
              {barcode.bars.map((b, i) => (
                <span
                  key={`b${i}`}
                  style={{
                    width: `${b.width * barcode.module}px`,
                    height: '30px',
                    background: b.bar ? PLUM : 'transparent',
                    display: 'block',
                    flex: '0 0 auto',
                  }}
                />
              ))}
            </div>
            <div style={{ fontFamily: "'Courier New', Courier, monospace", fontSize: '12.5px', fontWeight: 700, letterSpacing: '2px', color: PLUM, marginTop: '5px' }}>
              ID: {code}
            </div>
            {utr && (
              <div style={{ fontFamily: "'Courier New', Courier, monospace", fontSize: '9.5px', letterSpacing: '0.08em', color: 'rgba(27,15,43,0.62)', marginTop: '2px' }}>
                UTR {utr}
              </div>
            )}
          </div>
          <div className="gatepass-micro">Secure microtext verification<br />{code} &middot; YUKTI &rsquo;27 &middot; TSM Madurai</div>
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
