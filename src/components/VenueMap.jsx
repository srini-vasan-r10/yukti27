import React, { useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { FLOORS, USED_ROOMS, ROOM_NAMES } from '../data/venue-geometry'

/**
 * The venue map.
 *
 * The drawing is a trace of the two TSM signage boards: every room sits where
 * the board puts it, with the same neighbours, the same corridors, the same
 * staircases, and the central block with its open area, stack rooms, reading
 * room and library on the first floor. The printed dimensions are the shapes;
 * nothing has been repacked or rearranged.
 *
 * ARENA ASSIGNMENT IS NOT CONFIRMED. Every pin here is a placeholder until the
 * committee sends the hall list; only the data changes when it does.
 */

function short(name) {
  const map = {
    'Director Office': 'Director',
    'Visitors Room': 'Visitors',
    'Record Room': 'Record',
    'Health Center': 'Health Ctr',
    'Admission Office': 'Admission',
    'Tutorial Room': 'Tutorial',
    'Seminar Hall-I': 'Seminar I',
    'Seminar Hall-II': 'Seminar II',
    'IT & Server Room': 'IT & Server',
    'Meditation Hall': 'Meditation',
    'Discussion Room': 'Discussion',
    'Computer Lab': 'Comp Lab',
    'Faculty Room-I': 'Faculty I',
    'Faculty Room-II': 'Faculty II',
    'Reading Room': 'Reading',
    'Stack Room': 'Stack',
  }
  return map[name] || name
}

function fit(text, roomW, fs) {
  const max = Math.max(3, Math.floor((roomW - 8) / (fs * 0.55)))
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

export default function VenueMap() {
  // ?venue=<floor>-<room> is what the QR code points at: it opens the plan on
  // that floor with that room already marked.
  const deep = useMemo(() => {
    if (typeof window === 'undefined') return null
    const raw = new URLSearchParams(window.location.search).get('venue')
    if (!raw) return null
    const f = FLOORS.find((x) => raw.startsWith(x.id + '-'))
    if (!f) return null
    const key = raw.slice(f.id.length + 1)
    const room = f.rooms.find((r) => String(r.n).toLowerCase() === key)
    return { floor: f.id, room: room || null }
  }, [])

  const [floor, setFloor] = useState(() => (deep ? deep.floor : FLOORS[0].id))
  const [picked, setPicked] = useState(() => (deep ? deep.room : null))
  const active = FLOORS.find((f) => f.id === floor) || FLOORS[0]
  const anyUsed = USED_ROOMS.length > 0

  const shareUrl = useMemo(() => {
    if (!picked) return ''
    const base = typeof window === 'undefined' ? '' : window.location.origin
    return base + '/?venue=' + active.id + '-' + String(picked.n).toLowerCase()
  }, [picked, active])

  return (
    <section className="section venue" id="venue">
      <div className="venue-head">
        <div className="mono venue-kicker">Venue</div>
        <h2 className="venue-title">Where YUKTI happens</h2>
        <p className="venue-sub">
          The two campus plans, redrawn from the TSM boards. Only the rooms the fest uses are marked; the rest of the building stays grey.
        </p>
      </div>

      <div className="venue-note mono">
        Rooms in use and arena locations are still being confirmed by the committee.
      </div>

      <div className="venue-tabs" role="tablist" aria-label="Floor">
        {FLOORS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={f.id === floor}
            className={'venue-tab' + (f.id === floor ? ' is-on' : '')}
            onClick={() => { setFloor(f.id); setPicked(null) }}
          >
            {f.label}
            <span className="venue-tab-building mono">{f.building}</span>
          </button>
        ))}
      </div>

      <div className="venue-body">
        <div className="venue-plan">
          <svg viewBox={active.viewBox} className="venue-svg" role="img" aria-label={active.building + ', ' + active.label}>
            <defs>
              <pattern id="venue-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(245,215,127,.13)" strokeWidth="0.9" />
              </pattern>
            </defs>

            {/* open / hatched areas exactly where the board hatches them */}
            {active.open.map((o, i) => (
              <rect key={'o' + i} x={o.x} y={o.y} width={o.w} height={o.h} fill="url(#venue-hatch)" className="venue-open" />
            ))}

            {/* outer wall */}
            <rect x="1" y="1" width="533" height="786" className="venue-wall" style={{ display: 'none' }} />

            {active.rooms.map((r) => {
              const used = review || USED_ROOMS.includes(r.n)
              const label = ROOM_NAMES[r.n] || r.name
              if (!used) {
                // Not a YUKTI room, or not confirmed yet: part of the building
                // shell, nothing more. No label, no hover, no click.
                return (
                  <g key={r.n} className="venue-room is-off" aria-hidden="true">
                    <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="1.5" />
                  </g>
                )
              }
              const on = picked && picked.n === r.n
              const fs = r.w < 60 ? 7 : 8.4
              const showName = r.w > 58 && r.h > 34
              const showSize = r.w > 64 && r.h > 58 && r.size
              return (
                <g
                  key={r.n}
                  className={'venue-room' + (on ? ' is-on' : '')}
                  onClick={() => setPicked(r)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPicked(r) } }}
                >
                  <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="1.5" />
                  <text x={r.x + r.w / 2} y={r.y + (showName ? fs + 2 : r.h / 2 + fs * 0.4)} textAnchor="middle" style={{ fontSize: fs * 0.86 }} className="venue-room-num">
                    {r.n.length > 6 ? '' : r.n}
                  </text>
                  {showName && (
                    <text x={r.x + r.w / 2} y={r.y + fs * 2.5 + 2} textAnchor="middle" style={{ fontSize: fs }} className="venue-room-name">
                      {fit(short(label), r.w, fs)}
                    </text>
                  )}
                  {showSize && (
                    <text x={r.x + r.w / 2} y={r.y + fs * 3.7 + 2} textAnchor="middle" style={{ fontSize: fs * 0.72 }} className="venue-room-size">
                      {r.size.replace('M X ', ' × ').replace('M', '')}
                    </text>
                  )}
                </g>
              )
            })}

            {active.stairs.map((s, i) => (
              <g key={'s' + i} className="venue-stair">
                <rect x={s.x} y={s.y} width={s.w} height={s.h} />
                {Array.from({ length: Math.max(2, Math.round(s.h / 6)) }).map((_, k) => (
                  <line key={k} x1={s.x} y1={s.y + (k + 1) * (s.h / Math.max(2, Math.round(s.h / 6)))} x2={s.x + s.w} y2={s.y + (k + 1) * (s.h / Math.max(2, Math.round(s.h / 6)))} />
                ))}
              </g>
            ))}

            <g className="venue-entrance">
              <rect x={active.entrance.x} y={active.entrance.y} width={active.entrance.w} height={active.entrance.h} rx="3" />
              <text x={active.entrance.x + active.entrance.w / 2} y={active.entrance.y + active.entrance.h + 9} textAnchor="middle">ENTRY</text>
            </g>
          </svg>
        </div>

        <aside className="venue-side">
          {!picked && (
            <p className="venue-hint">
              {anyUsed
                ? 'Pick a room on the plan for its details and a code that opens this floor with that room marked.'
                : 'The rooms in use are being confirmed, so nothing on this plan is clickable yet.'}
            </p>
          )}
          {picked && (
            <div className="venue-card">
              <div className="mono venue-card-num">{/^\d/.test(picked.n) ? 'Room ' + picked.n : 'Location'}</div>
              <h3 className="venue-card-name">{picked.name}</h3>
              <div className="venue-card-size mono">{picked.size ? picked.size.replace('M X ', ' × ').replace('M', '') : 'Size not printed'}</div>
              <div className="venue-card-arena mono">Arena: to be confirmed</div>
              {shareUrl && (
                <div className="venue-qr">
                  <QRCodeSVG value={shareUrl} size={132} bgColor="#ffffff" fgColor="#1a0d24" level="M" />
                  <span className="mono">Scan to open this floor</span>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}
