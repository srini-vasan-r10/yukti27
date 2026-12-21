import React from 'react'
import '../styles/pass.css'

/**
 * YUKTI '27 — the pass as a macOS screenshot.
 *
 * The delegate's pass is presented the way it would arrive on a Mac: the
 * desktop, the system menu bar, one window holding the pass, and the dock with
 * the pass's own app tile running. The chrome is deliberately macOS grey - the
 * OS is the frame - and every YUKTI colour lives inside the pass card.
 */

const MARK = `${import.meta.env.BASE_URL || '/'}yukti-mark-160.png`
const DESK_ART = `${import.meta.env.BASE_URL || '/'}pass-art-left.png`

export function AppIcon({ size = 64, glow = true }) {
  return (
    <span
      className="papp-icon"
      style={{ width: `${size}px`, height: `${size}px`, borderRadius: `${Math.round(size * 0.235)}px` }}
    >
      {glow && <span className="papp-sheen" aria-hidden="true" />}
      <img
        src={MARK}
        alt=""
        style={{ width: `${Math.round(size * 0.55)}px`, height: `${Math.round(size * 0.55)}px`, objectFit: 'contain', position: 'relative', zIndex: 1 }}
      />
    </span>
  )
}

/** A neutral document tile for the title bar: macOS chrome carries no brand colour. */
function DocTile() {
  return (
    <span className="pwin-doc" aria-hidden="true">
      <span className="pwin-doc-fold" />
    </span>
  )
}

function WifiIcon() {
  return (
    <svg width="17" height="12" viewBox="0 0 17 12" fill="none" aria-hidden="true">
      <path d="M1 4.1C3.1 2.2 5.4 1.2 8.5 1.2S13.9 2.2 16 4.1" stroke="#E8E4EE" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3.8 6.9C5.1 5.7 6.6 5.1 8.5 5.1s3.4.6 4.7 1.8" stroke="#E8E4EE" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6.6 9.6c.5-.5 1.1-.8 1.9-.8s1.4.3 1.9.8" stroke="#E8E4EE" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function BatteryIcon() {
  return (
    <svg width="26" height="13" viewBox="0 0 26 13" fill="none" aria-hidden="true">
      <rect x="0.6" y="0.6" width="21" height="11.8" rx="3" stroke="#E8E4EE" strokeOpacity="0.85" />
      <rect x="2.2" y="2.2" width="17.8" height="8.6" rx="1.8" fill="#E8E4EE" />
      <path d="M23.2 4.3v4.4c1-.2 1.6-1 1.6-2.2s-.6-2-1.6-2.2z" fill="#E8E4EE" fillOpacity="0.85" />
    </svg>
  )
}

function MenuBar() {
  const now = new Date()
  const weekday = now.toLocaleDateString('en-US', { weekday: 'short' })
  const month = now.toLocaleDateString('en-US', { month: 'short' })
  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const day = `${weekday} ${month} ${now.getDate()}`
  return (
    <div className="pmenu">
      <div className="pmenu-left">
        <span className="pmenu-app">YUKTI Pass</span>
        <span>File</span>
        <span>Edit</span>
        <span>View</span>
        <span>Window</span>
        <span>Help</span>
      </div>
      <div className="pmenu-right">
        <WifiIcon />
        <BatteryIcon />
        <span className="pmenu-time">{`${day}  ${time}`}</span>
      </div>
    </div>
  )
}

const GLYPHS = {
  circle: <span style={{ width: '13px', height: '13px', borderRadius: '50%', background: '#FFFFFF', display: 'block' }} />,
  ring: <span style={{ width: '15px', height: '15px', borderRadius: '50%', border: '2.5px solid #FFFFFF', display: 'block' }} />,
  bubble: <span style={{ width: '18px', height: '13px', borderRadius: '5px', background: '#FFFFFF', display: 'block' }} />,
  lines: (
    <span style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      <span style={{ width: '16px', height: '2px', background: '#9A9AA0', display: 'block' }} />
      <span style={{ width: '16px', height: '2px', background: '#9A9AA0', display: 'block' }} />
      <span style={{ width: '11px', height: '2px', background: '#9A9AA0', display: 'block' }} />
    </span>
  ),
  code: <span style={{ fontFamily: "'Courier New', monospace", fontSize: '13px', fontWeight: 700, color: '#FFFFFF' }}>{'>_'}</span>,
  grid: (
    <span style={{ display: 'grid', gridTemplateColumns: '7px 7px', gap: '3px' }}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} style={{ width: '7px', height: '7px', borderRadius: '1.5px', background: '#FFFFFF', display: 'block' }} />
      ))}
    </span>
  ),
  bin: (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px' }}>
      <span style={{ width: '12px', height: '2px', background: '#FFFFFF', borderRadius: '1px', display: 'block' }} />
      <span style={{ width: '10px', height: '12px', border: '1.6px solid #FFFFFF', borderTop: 'none', borderRadius: '0 0 2px 2px', display: 'block' }} />
    </span>
  ),
}

const SYSTEM_TILES = [
  { bg: 'linear-gradient(180deg, #5AB0FF, #1D6FE0)', glyph: 'circle' },
  { bg: 'linear-gradient(180deg, #3EC5FF, #0A84D8)', glyph: 'ring' },
  { bg: 'linear-gradient(180deg, #38D45C, #17A73A)', glyph: 'bubble' },
  { bg: '#F2F2F5', glyph: 'lines' },
  { bg: '#2B2B2E', glyph: 'code' },
  { bg: 'linear-gradient(180deg, #FFB03A, #F08A00)', glyph: 'grid' },
]

function DockTile({ bg, glyph, size = 52 }) {
  return (
    <span className="pdock-tile" style={{ width: `${size}px`, height: `${size}px`, borderRadius: `${Math.round(size * 0.235)}px`, background: bg }}>
      {GLYPHS[glyph]}
    </span>
  )
}

function Dock() {
  return (
    <div className="pdock" aria-hidden="true">
      <div className="pdock-shelf">
        {SYSTEM_TILES.map((t, i) => (
          <DockTile key={`t${i}`} {...t} />
        ))}
        <span className="pdock-divider" />
        <span className="pdock-item">
          <AppIcon size={52} />
          <span className="pdock-dot" />
        </span>
        <span className="pdock-divider" />
        <DockTile bg="rgba(255,255,255,0.16)" glyph="bin" />
      </div>
    </div>
  )
}

export default function PassWindow({ title = 'YUKTI_GatePass_Delegate.app', children }) {
  return (
    <div className="pdesk">
      <img className="pdesk-art" src={DESK_ART} alt="" aria-hidden="true" />
      <MenuBar />
      <div className="pdesk-stage">
        <div className="pwin">
          <div className="pwin-bar">
            <div className="pwin-lights" aria-hidden="true">
              <span className="pwin-light close" />
              <span className="pwin-light min" />
              <span className="pwin-light zoom" />
            </div>
            <div className="pwin-title">
              <DocTile />
              <span>{title}</span>
            </div>
            <div className="pwin-bar-tail" aria-hidden="true" />
          </div>
          <div className="pwin-body">{children}</div>
        </div>
      </div>
      <Dock />
    </div>
  )
}
