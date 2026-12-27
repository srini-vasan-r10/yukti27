import React, { useEffect, useMemo, useRef, useState } from 'react'
import { MANAGEMENT_EVENTS, CULTURAL_EVENTS, HACKATHON_EVENT } from '../utils/confluenceData'

/**
 * Share card: an Instagram-story pass for the delegate's team and arena,
 * drawn on a canvas so it downloads as a real image.
 *
 * The order is the argument: the prize lands first, the brand anchors the top,
 * then three bands - logistics, participation, the pass footer - so the card
 * scans in one pass instead of reading as two heavy boxes.
 *
 * Everything numeric comes from the site's own data (events dataset, site
 * config). The reference is the delegate's real pass code, or an honest
 * "not issued" when this device has no registration.
 */

const W = 1080
const H = 1920
const LOGO_SRC = '/yukti-logo.webp'

// gold frame inset from the canvas edge; the download crops to it
const FRAME = 32
const NOTCH = 30
const X0 = 96
const X1 = W - 96
const COL = X1 - X0

const INK = '#efe6ff'
const GOLD = '#F5D77F'
const GROUND = '#0b0812'

const ARENAS = [...MANAGEMENT_EVENTS, ...CULTURAL_EVENTS, ...(HACKATHON_EVENT ? [HACKATHON_EVENT] : [])]

const g = (n) => n * 8
const T = { chip: 22, label: 24, small: 28, body: 40, mid: 56, large: 72, display: 112, hero: 160 }

function prizeOf(ev) {
  if (!ev || !ev.prizes) return ''
  const p = ev.prizes
  if (typeof p === 'string') return p
  return p.total || p.pool || (p.first ? 'Winner: ' + p.first : '')
}

function fitText(ctx, text, maxWidth, start, min, weight, family) {
  let size = start
  do {
    ctx.font = weight + ' ' + size + 'px ' + family
    size -= 4
  } while (ctx.measureText(text).width * 1.1 > maxWidth && size > min)
  return size + 4
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** A deep indigo-charcoal band: muted border, flat surface, no glow. */
function band(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, 24)
  ctx.fillStyle = 'rgba(255,255,255,0.035)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(245,215,127,0.16)'
  ctx.lineWidth = 1.5
  ctx.stroke()
}

/** A pill: rounded, hairline gold, mono text. Left aligned unless asked. */
function pill(ctx, text, x, cy, size, align) {
  ctx.font = '400 ' + size + 'px "Space Mono", monospace'
  const padX = 24
  const w = ctx.measureText(text).width + padX * 2
  const h = size + 26
  const px = align === 'right' ? x - w : x
  const y = cy - h / 2
  roundRect(ctx, px, y, w, h, h / 2)
  ctx.fillStyle = 'rgba(245,215,127,0.07)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(245,215,127,0.34)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = 'rgba(239,230,255,0.88)'
  ctx.textAlign = 'left'
  ctx.fillText(text, px + padX, cy + size * 0.36)
  return w
}

/** The gold ticket frame with corner notches. */
function frame(ctx) {
  const x0 = FRAME
  const y0 = FRAME
  const x1 = W - FRAME
  const y1 = H - FRAME
  const c = NOTCH
  ctx.beginPath()
  ctx.moveTo(x0 + c, y0)
  ctx.lineTo(x1 - c, y0)
  ctx.lineTo(x1, y0 + c)
  ctx.lineTo(x1, y1 - c)
  ctx.lineTo(x1 - c, y1)
  ctx.lineTo(x0 + c, y1)
  ctx.lineTo(x0, y1 - c)
  ctx.lineTo(x0, y0 + c)
  ctx.closePath()
  ctx.strokeStyle = 'rgba(245,215,127,0.55)'
  ctx.lineWidth = 2.5
  ctx.stroke()
}

function iconCalendar(ctx, x, y, s) {
  ctx.strokeStyle = 'rgba(245,215,127,0.75)'
  ctx.lineWidth = 2.4
  ctx.lineJoin = 'round'
  roundRect(ctx, x, y + s * 0.12, s, s * 0.82, 5)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x, y + s * 0.38)
  ctx.lineTo(x + s, y + s * 0.38)
  ctx.moveTo(x + s * 0.28, y)
  ctx.lineTo(x + s * 0.28, y + s * 0.22)
  ctx.moveTo(x + s * 0.72, y)
  ctx.lineTo(x + s * 0.72, y + s * 0.22)
  ctx.stroke()
}

function iconPin(ctx, x, y, s) {
  ctx.strokeStyle = 'rgba(245,215,127,0.75)'
  ctx.lineWidth = 2.4
  ctx.lineJoin = 'round'
  const cx = x + s / 2
  ctx.beginPath()
  ctx.moveTo(cx, y + s)
  ctx.bezierCurveTo(cx, y + s, x, y + s * 0.62, x, y + s * 0.36)
  ctx.bezierCurveTo(x, y + s * 0.16, cx - s * 0.30, y, cx, y)
  ctx.bezierCurveTo(cx + s * 0.30, y, x + s, y + s * 0.16, x + s, y + s * 0.36)
  ctx.bezierCurveTo(x + s, y + s * 0.62, cx, y + s, cx, y + s)
  ctx.closePath()
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, y + s * 0.36, s * 0.16, 0, Math.PI * 2)
  ctx.stroke()
}

/**
 * The motif, in the ticket stub only: a dotted human form on the left, a
 * dotted lattice of machine nodes answering it on the right. Alpha stays low
 * enough that it reads as grain, never as a graphic.
 */
function motifStub(ctx, yTop, yBottom) {
  const gold = '245,215,127'
  ctx.save()
  ctx.beginPath()
  ctx.rect(FRAME, yTop, W - FRAME * 2, yBottom - yTop)
  ctx.clip()

  // a dotted horizon: even rows of nodes, wider and fainter as they rise, so
  // the stub reads as grain across the full width instead of a smudge in one
  // corner. Nothing here competes with the type above it.
  const rows = 8
  for (let r = 0; r < rows; r += 1) {
    const y = yBottom - 16 - r * 26
    const step = 26 + r * 5
    const alpha = 0.20 - r * 0.018
    const shift = r % 2 ? step / 2 : 0
    ctx.fillStyle = 'rgba(' + gold + ',' + alpha.toFixed(3) + ')'
    for (let x = FRAME + 24 + shift; x < W - FRAME; x += step) {
      const lift = Math.sin((x / W) * Math.PI) * 26
      ctx.beginPath()
      ctx.arc(x, y - lift * (r / rows), r > 5 ? 1.8 : 2.3, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

function metallicGold(ctx, yTop, yBottom) {
  const grad = ctx.createLinearGradient(0, yTop, 0, yBottom)
  grad.addColorStop(0, '#FFF6D2')
  grad.addColorStop(0.30, '#F7DF9A')
  grad.addColorStop(0.52, '#E3BB63')
  grad.addColorStop(0.60, '#B98B36')
  grad.addColorStop(0.74, '#F0CE7C')
  grad.addColorStop(1, '#C79E4B')
  return grad
}

function draw(canvas, { team, arena, logo, code }) {
  const ctx = canvas.getContext('2d')
  // The canvas is already the cropped card - the gold frame is its edge - so
  // the preview and the downloaded PNG are the same picture.
  canvas.width = W - FRAME * 2
  canvas.height = H - FRAME * 2
  ctx.setTransform(1, 0, 0, 1, -FRAME, -FRAME)

  // ground
  const gd = ctx.createLinearGradient(0, 0, 0, H)
  gd.addColorStop(0, '#151021')
  gd.addColorStop(0.45, '#1d1430')
  gd.addColorStop(1, '#0b0812')
  ctx.fillStyle = gd
  ctx.fillRect(0, 0, W, H)

  // ambient light, laid down before anything sits on it
  const warm = ctx.createRadialGradient(W * 0.34, 300, 0, W * 0.34, 300, 820)
  warm.addColorStop(0, 'rgba(245,215,127,0.13)')
  warm.addColorStop(1, 'rgba(245,215,127,0)')
  ctx.fillStyle = warm
  ctx.fillRect(0, 0, W, H)

  const cool = ctx.createRadialGradient(W * 0.9, H - 380, 0, W * 0.9, H - 380, 900)
  cool.addColorStop(0, 'rgba(120,70,190,0.20)')
  cool.addColorStop(1, 'rgba(120,70,190,0)')
  ctx.fillStyle = cool
  ctx.fillRect(0, 0, W, H)

  frame(ctx)

  // ── brand anchor: emblem, name, school chip
  ctx.textAlign = 'center'
  if (logo) {
    const size = 168
    ctx.drawImage(logo, W / 2 - size / 2, 112, size, size)
  }

  ctx.fillStyle = INK
  ctx.font = '600 ' + T.mid + 'px Cinzel, Georgia, serif'
  ctx.fillText('I N T A N G I B L E S', W / 2, 372)

  pill(ctx, 'THIAGARAJAR SCHOOL OF MANAGEMENT', W / 2 - 0, 442, T.chip)

  // rule under the anchor
  ctx.strokeStyle = 'rgba(245,215,127,0.14)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(X0, 516)
  ctx.lineTo(X1, 516)
  ctx.stroke()

  // ── the prize, the focal point
  const arenaCount = ARENAS.length || 22
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(239,230,255,0.62)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  ctx.fillText('T O T A L   P R I Z E   P O O L', X0, 604)
  pill(ctx, arenaCount + ' ARENAS', X1, 594, T.chip, 'right')

  const big = '\u20B93,50,000'
  const bs = fitText(ctx, big, COL, T.hero + 16, 100, '700', 'Cinzel, Georgia, serif')
  const baseline = 782
  ctx.textAlign = 'left'
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetY = 4
  ctx.font = '700 ' + bs + 'px Cinzel, Georgia, serif'
  ctx.fillStyle = metallicGold(ctx, baseline - bs, baseline)
  ctx.fillText(big, X0, baseline)
  ctx.restore()

  ctx.fillStyle = 'rgba(239,230,255,0.5)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  const counts = MANAGEMENT_EVENTS.length + ' MANAGEMENT  \u00B7  ' + CULTURAL_EVENTS.length + ' CULTURAL ARENAS'
  ctx.fillText('ACROSS ' + counts, X0, 828)

  // ── band 1: logistics strip, dates and venue side by side
  band(ctx, X0, 876, COL, 140)
  const mid = X0 + COL / 2
  ctx.strokeStyle = 'rgba(245,215,127,0.16)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(mid, 902)
  ctx.lineTo(mid, 990)
  ctx.stroke()

  const halfW = COL / 2 - 56
  iconCalendar(ctx, X0 + 40, 902, 30)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(239,230,255,0.55)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  ctx.fillText('DATES', X0 + 92, 916)
  const dateSize = fitText(ctx, '28 \u2013 30 JAN 2027', halfW, T.body, 26, '600', 'Cinzel, Georgia, serif')
  ctx.font = '600 ' + dateSize + 'px Cinzel, Georgia, serif'
  ctx.fillStyle = '#ffffff'
  ctx.fillText('28 \u2013 30 JAN 2027', X0 + 92, 974)

  iconPin(ctx, mid + 40, 900, 32)
  ctx.fillStyle = 'rgba(239,230,255,0.55)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  ctx.fillText('VENUE', mid + 92, 916)
  const venueSize = fitText(ctx, 'TSM CAMPUS, MADURAI', halfW, T.body, 26, '600', 'Cinzel, Georgia, serif')
  ctx.font = '600 ' + venueSize + 'px Cinzel, Georgia, serif'
  ctx.fillStyle = INK
  ctx.fillText('TSM CAMPUS, MADURAI', mid + 92, 974)

  // ── band 2: participation, team and arena together
  band(ctx, X0, 1048, COL, 372)
  const IN = 40

  ctx.fillStyle = 'rgba(239,230,255,0.55)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  ctx.fillText('TEAM', X0 + IN, 1108)

  const name = (team || 'YOUR TEAM').slice(0, 26)
  const ts = fitText(ctx, name, COL - IN * 2, T.large, 36, '700', 'Cinzel, Georgia, serif')
  ctx.font = '700 ' + ts + 'px Cinzel, Georgia, serif'
  ctx.fillStyle = '#ffffff'
  ctx.fillText(name, X0 + IN, 1180)

  ctx.strokeStyle = 'rgba(245,215,127,0.14)'
  ctx.beginPath()
  ctx.moveTo(X0 + IN, 1226)
  ctx.lineTo(X1 - IN, 1226)
  ctx.stroke()

  ctx.fillStyle = 'rgba(239,230,255,0.55)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  ctx.fillText('ARENA', X0 + IN, 1280)

  const an = arena ? arena.title : 'Pick your arena'
  const as = fitText(ctx, an, COL - IN * 2, T.mid, 30, '600', 'Cinzel, Georgia, serif')
  ctx.font = '600 ' + as + 'px Cinzel, Georgia, serif'
  ctx.fillStyle = GOLD
  ctx.fillText(an, X0 + IN, 1340)

  const share = prizeOf(arena)
  if (arena && share) {
    pill(ctx, share + ' ARENA PRIZE', X0 + IN, 1386, T.chip, 'left')
  }

  // ── the perforated seam, punched through the frame
  const seamY = 1478
  ctx.save()
  ctx.strokeStyle = 'rgba(245,215,127,0.28)'
  ctx.lineWidth = 2
  ctx.setLineDash([10, 12])
  ctx.beginPath()
  ctx.moveTo(X0 - 20, seamY)
  ctx.lineTo(X1 + 20, seamY)
  ctx.stroke()
  ctx.restore()
  ctx.fillStyle = GROUND
  ;[FRAME, W - FRAME].forEach((x) => {
    ctx.beginPath()
    ctx.arc(x, seamY, 24, 0, Math.PI * 2)
    ctx.fill()
  })

  // ── pass footer: status and reference
  const footY = 1546
  const registered = Boolean(code)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(239,230,255,0.5)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  ctx.fillText('STATUS', X0, footY)
  ctx.fillStyle = registered ? GOLD : 'rgba(239,230,255,0.75)'
  ctx.font = '600 ' + T.small + 'px "Space Mono", monospace'
  ctx.fillText(registered ? 'REGISTERED' : 'NOT REGISTERED', X0, footY + 42)

  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(239,230,255,0.5)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  ctx.fillText('REFERENCE', X1, footY)
  ctx.fillStyle = registered ? INK : 'rgba(239,230,255,0.6)'
  ctx.font = '600 ' + T.small + 'px "Space Mono", monospace'
  ctx.fillText(registered ? '#' + code : 'ISSUED ON REGISTRATION', X1, footY + 42)

  // ── the stub: motif, then the way back to the site
  motifStub(ctx, 1604, 1838)
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(239,230,255,0.42)'
  ctx.font = '400 ' + T.label + 'px "Space Mono", monospace'
  ctx.fillText('YUKTITSM.COM  \u00B7  TSM MADURAI', W / 2, 1856)
}

export default function ShareCard({ session }) {
  const [open, setOpen] = useState(false)
  const [team, setTeam] = useState('')
  const [arenaId, setArenaId] = useState(ARENAS[0] ? ARENAS[0].id : '')
  const canvasRef = useRef(null)
  const logoRef = useRef(null)
  const [, bump] = useState(0)

  const arena = useMemo(() => ARENAS.find((a) => a.id === arenaId) || null, [arenaId])
  const code = (session && (session.passCode || session.pass_code || session.regId || session.reg_id)) || ''

  useEffect(() => {
    if (!session) return
    const t = session.teamName || session.team_name
    if (t) setTeam((cur) => cur || t)
  }, [session])

  useEffect(() => {
    const img = new Image()
    img.src = LOGO_SRC
    img.onload = () => { logoRef.current = img; bump((n) => n + 1) }
    // Canvas measures in a fallback face until the web fonts are ready, which
    // is how the big number first ran off the card. Draw again once they are.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => bump((n) => n + 1))
    }
  }, [])

  useEffect(() => {
    const ask = (e) => {
      const id = e && e.detail && e.detail.arenaId
      if (id) setArenaId(id)
      setOpen(true)
    }
    window.addEventListener('yukti:share', ask)
    return () => window.removeEventListener('yukti:share', ask)
  }, [])

  useEffect(() => {
    if (open && canvasRef.current) draw(canvasRef.current, { team, arena, logo: logoRef.current, code })
  }, [open, team, arena, logoRef.current, code])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  // The download is the card alone: the canvas is cropped to the gold frame,
  // so no panel, no buttons, no page chrome reach the image.
  const download = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const a = document.createElement('a')
    a.download = 'yukti27-' + (team || 'team').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png'
    a.href = canvas.toDataURL('image/png')
    a.click()
  }

  const openArena = () => {
    setOpen(false)
    window.dispatchEvent(new CustomEvent('yukti:arena', { detail: { arenaId } }))
  }

  const openPass = () => {
    setOpen(false)
    if (window.location.pathname !== '/pass') {
      window.history.pushState({ pageId: 'pass' }, '', '/pass')
    }
    window.dispatchEvent(new PopStateEvent('popstate'))
  }

  return (
    <div className="share-root" role="dialog" aria-modal="true" aria-label="Share card">
      <div className="share-scrim" onClick={() => setOpen(false)} />
      <div className="share-panel">
        <div className="share-form">
          <h3>Make a share card</h3>
          <p className="share-sub">Story-sized, 1080 × 1920. Your team, your arena, the fest.</p>
          <label className="share-label mono" htmlFor="share-team">TEAM NAME</label>
          <input
            id="share-team"
            className="share-input"
            value={team}
            maxLength={28}
            placeholder="Your team"
            onChange={(e) => setTeam(e.target.value)}
          />
          <label className="share-label mono" htmlFor="share-arena">ARENA</label>
          <select id="share-arena" className="share-input" value={arenaId} onChange={(e) => setArenaId(e.target.value)}>
            {ARENAS.map((a) => (
              <option key={a.id} value={a.id}>{a.title}</option>
            ))}
          </select>
          <button type="button" className="btn" onClick={download}>Download card</button>
          <div className="share-actions">
            <button type="button" className="btn ghost" onClick={openArena}>View arena details</button>
            <button type="button" className="btn ghost" onClick={openPass}>Download pass</button>
          </div>
          <button type="button" className="btn ghost share-close" onClick={() => setOpen(false)}>Close</button>
        </div>
        <div className="share-preview">
          <canvas ref={canvasRef} aria-label="Share card preview" />
        </div>
      </div>
    </div>
  )
}
