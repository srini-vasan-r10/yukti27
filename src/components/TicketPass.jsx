import { useEdition, datesRange, datesShort } from '../utils/editionStore'
import React from 'react'
import { QRCodeCanvas } from 'qrcode.react'

/**
 * YUKTI '27 — the delegate pass as an old fairground ticket.
 *
 * One component draws it everywhere: the pass page, the PDF and the mail. The
 * paper is cream, the ink is the fest's purple, and the stub is separated by a
 * perforation with a scissors mark, because this is meant to be torn at the
 * gate and kept afterwards.
 *
 * Nothing that matters to a scanner sits on the tear line. The code and a QR
 * appear on the main half AND on the stub, both pointing at the same pass URL,
 * so a torn ticket still scans from either piece.
 */
const PAPER = '#F4EAD5'
const PAPER_EDGE = '#E3D3B2'
const INK = '#2A1B3D'
const INK_SOFT = '#6B5B7A'
const GOLD = '#B07C1E'

const mono = "'Courier New', Courier, monospace"
const serif = "Georgia, 'Times New Roman', serif"
const sans = "'Helvetica Neue', Arial, sans-serif"

const small = {
  fontFamily: sans,
  fontSize: '11px',
  letterSpacing: '2.4px',
  textTransform: 'uppercase',
  color: INK_SOFT,
  fontWeight: 600,
}

const rupees = (n) => `\u20b9${Number(n || 0).toLocaleString('en-IN')}`

/** The scalloped edge an old ticket has along its short sides. */
function Scallops({ side }) {
  const dots = []
  for (let i = 0; i < 9; i += 1) {
    dots.push(
      <span
        key={i}
        style={{
          position: 'absolute',
          [side]: '-7px',
          top: `${6 + i * 11.5}%`,
          width: '14px',
          height: '14px',
          borderRadius: '50%',
          background: '#0b0514',
        }}
      />,
    )
  }
  return <>{dots}</>
}

export default function TicketPass({ pass, passUrl }) {
  const edition = useEdition()
  if (!pass) return null
  const arenas = Array.isArray(pass.arenas) ? pass.arenas : []
  const pendingArenas = Array.isArray(pass.pending_arenas) ? pass.pending_arenas : []
  const code = pass.code || pass.reg_id || ''
  const verified = Boolean(pass.verified)
  // A dead docket must look dead on the paper itself: a volunteer holding the
  // pass has to be able to tell it apart from a live one without the desk.
  const statusText = String(pass.status || '').toLowerCase()
  const voided = statusText === 'voided'
  const cancelled = statusText === 'cancelled'
  const dead = voided || cancelled
  const qr = String(passUrl || '').trim()

  return (
    <div
      style={{
        width: '1000px',
        minHeight: '400px',
        display: 'flex',
        position: 'relative',
        background: PAPER,
        color: INK,
        fontFamily: sans,
        boxShadow: '0 18px 40px rgba(0,0,0,0.45)',
        borderRadius: '6px',
        overflow: 'hidden',
      }}
    >
      <Scallops side="left" />
      <Scallops side="right" />

      {/* ── main half ───────────────────────────────────────── */}
      <div style={{ flex: '1 1 auto', padding: '26px 30px 22px', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}>
          <div>
            <div style={{ ...small, color: GOLD, letterSpacing: '4px' }}>Thiagarajar School of Management · Madurai</div>
            <div style={{ fontFamily: serif, fontSize: '40px', lineHeight: 1, letterSpacing: '1px', marginTop: '6px' }}>
              YUKTI <span style={{ color: GOLD }}>&rsquo;27</span>
            </div>
            <div style={{ ...small, marginTop: '6px' }}>{datesRange(edition)} · All three days · One entry</div>
          </div>
          <div
            style={{
              border: `2px solid ${dead ? '#b3261e' : verified ? GOLD : '#9a8f7d'}`,
              color: dead ? '#b3261e' : verified ? GOLD : INK_SOFT,
              borderRadius: '4px',
              padding: '6px 12px',
              fontFamily: mono,
              fontSize: '13px',
              letterSpacing: '3px',
              textTransform: 'uppercase',
              transform: 'rotate(-2deg)',
              whiteSpace: 'nowrap',
            }}
          >
            {dead
              ? (voided ? 'Voided · not valid' : 'Cancelled · not valid')
              : verified
                ? 'Admit one'
                : 'Not verified'}
          </div>
        </div>

        <div style={{ borderTop: `2px solid ${PAPER_EDGE}`, margin: '16px 0 0' }} />

        <div style={{ display: 'flex', gap: '24px', marginTop: '14px', flex: 1 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={small}>Delegate</div>
            <div style={{ fontFamily: serif, fontSize: '42px', lineHeight: 1.05, marginTop: '2px' }}>
              {pass.name || 'Delegate'}
            </div>
            <div style={{ fontSize: '14px', color: INK_SOFT, marginTop: '4px' }}>
              {[pass.college, pass.team_name ? `Team ${pass.team_name}` : ''].filter(Boolean).join(' · ') || '—'}
            </div>

            <div style={{ display: 'flex', gap: '26px', marginTop: '14px', alignItems: 'flex-end' }}>
              <div>
                <div style={small}>Pass no.</div>
                <div style={{ fontFamily: mono, fontSize: '30px', fontWeight: 700, letterSpacing: '3px' }}>{code}</div>
              </div>
              <div>
                <div style={small}>{dead ? 'Docket' : verified ? 'Paid' : 'Payable'}</div>
                <div style={{ fontFamily: serif, fontSize: '22px', color: dead ? '#b3261e' : INK }}>
                  {dead ? 'Not valid' : verified ? rupees(pass.amount) : `${rupees(pass.amount)} unpaid`}
                </div>
              </div>
            </div>

            <div style={{ marginTop: '14px' }}>
              <div style={small}>Arenas</div>
              <div style={{ fontSize: '13px', lineHeight: 1.5, color: INK, marginTop: '3px' }}>
                {arenas.length ? arenas.map((a) => a.title).filter(Boolean).join(' · ') : 'No arena recorded'}
              </div>
              {pendingArenas.length > 0 && (
                <div style={{ fontSize: '11px', lineHeight: 1.4, color: '#8a7a5e', marginTop: '3px' }}>
                  Awaiting payment: {pendingArenas.map((a) => a.title).filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
          </div>

          <div style={{ width: '150px', textAlign: 'center', flex: '0 0 auto' }}>
            <div style={{ background: '#ffffff', border: `1px solid ${PAPER_EDGE}`, borderRadius: '6px', padding: '8px' }}>
              {qr ? <QRCodeCanvas value={qr} size={132} bgColor="#ffffff" fgColor="#2A1B3D" level="M" /> : null}
            </div>
            <div style={{ ...small, fontSize: '9px', marginTop: '6px', letterSpacing: '1.4px' }}>Scan at the gate</div>
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${PAPER_EDGE}`, marginTop: '12px', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: INK_SOFT }}>
          <span>One pass per reference · not transferable · keep it after the tear</span>
          <span style={{ fontFamily: mono, letterSpacing: '1px' }}>{pass.reg_id || ''}</span>
        </div>
      </div>

      {/* ── perforation ─────────────────────────────────────── */}
      {/* The tear is drawn from plain elements, not a CSS gradient: the PDF is a
          canvas capture, and repeating-linear-gradient does not survive it. The
          notches, the scissors and the dashes all sit on the column's centre
          line, so they line up at any render size. */}
      <div
        style={{
          position: 'relative',
          width: '20px',
          flex: '0 0 auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 0',
        }}
      >
        {Array.from({ length: 34 }).map((_, i) => (
          <span
            key={`tear-${i}`}
            aria-hidden="true"
            style={{ width: '2px', height: '6px', borderRadius: '1px', background: INK_SOFT, opacity: 0.75 }}
          />
        ))}
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '-8px',
            left: '50%',
            marginLeft: '-8px',
            width: '16px',
            height: '16px',
            borderRadius: '50%',
            background: '#0b0514',
          }}
        />
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            bottom: '-8px',
            left: '50%',
            marginLeft: '-8px',
            width: '16px',
            height: '16px',
            borderRadius: '50%',
            background: '#0b0514',
          }}
        />
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '22px',
            left: '50%',
            marginLeft: '-13px',
            width: '26px',
            height: '26px',
            borderRadius: '50%',
            background: PAPER,
            border: `1px solid ${PAPER_EDGE}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* A drawn scissors, blades pointing down along the perforation: the
              glyph lies sideways and reads as a smudge once rotated. */}
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={INK_SOFT} strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <circle cx="7" cy="4.4" r="2.4" />
            <circle cx="17" cy="4.4" r="2.4" />
            <line x1="8.4" y1="6.6" x2="14.4" y2="20.2" />
            <line x1="15.6" y1="6.6" x2="9.6" y2="20.2" />
          </svg>
        </span>
      </div>

      {/* ── stub ────────────────────────────────────────────── */}
      <div
        style={{
          flex: '0 0 190px',
          padding: '22px 18px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'rgba(176,124,30,0.07)',
        }}
      >
        <div style={{ ...small, fontSize: '10px', letterSpacing: '3px', textAlign: 'center' }}>Stub · tear here</div>
        <div style={{ fontFamily: serif, fontSize: '20px', textAlign: 'center', lineHeight: 1.1 }}>
          YUKTI <span style={{ color: GOLD }}>&rsquo;27</span>
        </div>
        <div style={{ background: '#ffffff', border: `1px solid ${PAPER_EDGE}`, borderRadius: '6px', padding: '6px' }}>
          {qr ? <QRCodeCanvas value={qr} size={104} bgColor="#ffffff" fgColor="#2A1B3D" level="M" /> : null}
        </div>
        <div style={{ fontFamily: mono, fontSize: '15px', fontWeight: 700, letterSpacing: '2px', textAlign: 'center' }}>{code}</div>
        <div style={{ ...small, fontSize: '9px', letterSpacing: '1.6px', textAlign: 'center' }}>{datesShort(edition)}</div>
      </div>
    </div>
  )
}
