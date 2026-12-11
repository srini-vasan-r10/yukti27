import React from 'react'
import { QRCodeSVG, QRCodeCanvas } from 'qrcode.react'

/**
 * YUKTI '27 — the delegate pass.
 *
 * The on-screen card the console and /p/<code> show. There is no QR: the
 * delegate's pass is the PDF that is mailed to them, and the desk checks its
 * code and name. This view exists so the committee can look a docket up.
 */
export default function DelegatePassCard({ pass, passUrl, compact = false, raster = false }) {
  if (!pass) return null

  const arenas = Array.isArray(pass.arenas) ? pass.arenas : []
  const verified = Boolean(pass.verified)
  const code = pass.code || pass.reg_id || ''

  return (
    <div className={`ypass${compact ? ' ypass-compact' : ''}${verified ? '' : ' ypass-unpaid'}`}>
      <div className="ypass-top">
        <div>
          <div className="ypass-kicker mono">YUKTI &rsquo;27 &middot; TSM Madurai</div>
          <div className="ypass-title">Delegate pass</div>
        </div>
        <div className={`ypass-state mono${verified ? ' is-ok' : ''}`}>
          {verified ? 'Verified' : 'Not verified'}
        </div>
      </div>

      <div className="ypass-body">
        <div className="ypass-identity">
          <div className="ypass-label mono">Delegate</div>
          <div className="ypass-name">{pass.name || 'Delegate'}</div>
          <div className="ypass-sub">
            {[pass.college, pass.team_name].filter(Boolean).join(' \u00b7 ') || '\u2014'}
          </div>
          <div className="ypass-label mono" style={{ marginTop: '16px' }}>Arenas</div>
          <ul className="ypass-arenas">
            {arenas.length === 0 && <li>No arena recorded</li>}
            {arenas.map((arena, index) => (
              <li key={`${arena.event_id || arena.title}-${index}`}>
                <span>{arena.title}</span>
                {arena.members ? <em>{arena.members}</em> : null}
              </li>
            ))}
          </ul>
        </div>

        <div className="ypass-qr">
          {passUrl
            ? (raster ? (
                <QRCodeCanvas value={passUrl} size={compact ? 104 : 132} bgColor="#ffffff" fgColor="#0b0514" level="M" />
              ) : (
                <QRCodeSVG value={passUrl} size={compact ? 104 : 132} bgColor="#ffffff" fgColor="#0b0514" level="M" />
              ))
            : null}
          <div className="ypass-code mono">{code}</div>
          <div className="ypass-code-note">The desk checks this code and the name</div>
        </div>
      </div>

      {!verified && (
        <div className="ypass-warn">
          Payment not verified yet. The desk cannot check this pass in until a committee member verifies it.
        </div>
      )}
    </div>
  )
}
