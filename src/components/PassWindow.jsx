import React from 'react'
import '../styles/pass.css'

/**
 * YUKTI '27 — the pass as a macOS screenshot.
 *
 * The delegate's pass sits on the ordinary site page inside one application
 * window: grey macOS chrome with the traffic lights and a title bar, and every
 * YUKTI colour inside the pass itself. No desktop, no menu bar, no dock.
 */

const MARK = `${import.meta.env.BASE_URL || '/'}yukti-mark-160.png`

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








export default function PassWindow({ title = 'YUKTI_GatePass_Delegate.app', children }) {
  return (
    <div className="pwin-stage">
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
  )
}
