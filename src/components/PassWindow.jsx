import React from 'react'
import '../styles/pass.css'

/**
 * YUKTI '27 — the pass presented as a native application window.
 *
 * The point of the frame is the idea, not a screenshot of a Mac: the pass is
 * something the delegate was issued, so it arrives looking like an app they
 * were given — its own window, its own name in the title bar, its own icon in
 * the dock. Only the presentation is chrome; the pass inside is the real card,
 * the same component the PDF and the mail draw.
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

export default function PassWindow({ title = 'YUKTI_GatePass_Delegate.app', children }) {
  return (
    <div className="pwin-backdrop">
      <div className="pwin">
        <div className="pwin-bar">
          <div className="pwin-lights" aria-hidden="true">
            <span className="pwin-light close" />
            <span className="pwin-light min" />
            <span className="pwin-light zoom" />
          </div>
          <div className="pwin-title">
            <AppIcon size={15} glow={false} />
            <span>{title}</span>
          </div>
          <div className="pwin-bar-tail" aria-hidden="true" />
        </div>
        <div className="pwin-menu" aria-hidden="true">
          <span>File</span>
          <span>Edit</span>
          <span>View</span>
          <span>Window</span>
          <span>Help</span>
        </div>
        <div className="pwin-body">{children}</div>
      </div>

      <div className="pdock" aria-hidden="true">
        <div className="pdock-shelf">
          <span className="pdock-item">
            <AppIcon size={54} />
            <span className="pdock-dot" />
          </span>
        </div>
      </div>
    </div>
  )
}
