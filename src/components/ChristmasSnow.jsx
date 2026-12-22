import React, { useEffect, useRef, useState } from 'react'
import '../styles/christmas.css'
import { SLEIGH_VIEW_BOX, SLEIGH_STROKE, SLEIGH_FILL } from './sleighGraphic'

/**
 * YUKTI ’27 — the Christmas atmosphere.
 *
 * Three layers, all fixed, all `pointer-events: none`, none of them able to
 * move the layout:
 *
 * Snow: one canvas behind the page (z 2, under `main`). Most of it is fine
 *   dots for depth; a smaller number are six-fold crystals, pre-rendered once
 *   into offscreen canvases at a few sizes and then blitted and slowly turned,
 *   so a frame costs a handful of drawImage calls, not hundreds of paths.
 * Frost: a second canvas, also behind the page, holding a few patches of ice
 *   with cracks radiating out of them. Drawn once per size, then left alone.
 * Sleigh: a single silhouette that crosses the sky now and then — the first
 *   pass a little after the page settles, then a random 55-105 s apart, each
 *   crossing taking 13-19 s, at 0.3 alpha. Meant to be caught, not watched.
 * Snow on the ledge: a third canvas above the page that lays a thin line along
 *   the top edge of the main cards and boxes and lets it thicken very slowly
 *   while the page stays open, capped at under 3 px and reset on reload.
 *
 * Reduced motion: the flakes are drawn once and stay put, the sleigh never
 * flies, the frost is static and the ledge never grows.
 */

const FLAKE_ALPHA = [0.12, 0.40]
const CRYSTAL_SIZES = [12, 13, 14, 16]
const CRYSTAL_SHARE = 0.32
const SLEIGH_INK = 'rgba(255,255,255,0.92)'

// The cards and boxes the snow settles on. Containers only — never a text
// block, so the line always sits on an edge.
const CARD_SELECTORS = [
  '.hero-copy',
  '.home-arena-portal-card',
  '.portal-card',
  '.why-card',
  '.subpage-hero',
  '.grand-prize-hero-banner',
  '.legacy-frosted-container',
  '.about-frosted-container',
  '.summary-card',
  '.confirmed-dossier-card',
  '.mgmt-detail-card',
  '.cult-detail-card',
  '.footer-map-card',
  '.modal-box',
  '.qr-checkout-box',
  '.receipt-preview-box',
  '.sample-qr-card',
  '.reg-block',
  '.reg-summary-card',
  '.reg-event',
  '.reg-team',
  '.upi-panel',
  '.ypass',
  '.hack-panel',
  '.yassist-panel',
]

// A six-fold crystal, drawn once into its own canvas at device resolution.
const crystalSprite = (size, scale) => {
  const sprite = document.createElement('canvas')
  const px = Math.max(2, Math.round(size * scale))
  sprite.width = px
  sprite.height = px
  const g = sprite.getContext('2d')
  if (!g) return null
  g.scale(px / size, px / size)
  const c = size / 2
  const R = c - 0.6
  g.strokeStyle = '#fff'
  g.fillStyle = '#fff'
  g.lineCap = 'round'
  g.lineWidth = Math.max(0.8, size * 0.09)
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 3) * i
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    g.beginPath()
    g.moveTo(c, c)
    g.lineTo(c + dx * R, c + dy * R)
    g.stroke()
    for (const [at, len] of [[0.52, 0.34], [0.8, 0.26]]) {
      const bx = c + dx * R * at
      const by = c + dy * R * at
      for (const side of [-1, 1]) {
        const ba = a + side * (Math.PI / 3)
        g.beginPath()
        g.moveTo(bx, by)
        g.lineTo(bx + Math.cos(ba) * R * len, by + Math.sin(ba) * R * len)
        g.stroke()
      }
    }
  }
  const hr = R * 0.26
  g.beginPath()
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 3) * i
    const px2 = c + Math.cos(a) * hr
    const py2 = c + Math.sin(a) * hr
    if (i === 0) g.moveTo(px2, py2)
    else g.lineTo(px2, py2)
  }
  g.closePath()
  g.fill()
  return sprite
}

const roundBar = (ctx, x, y, w, h) => {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, h / 2)
    ctx.fill()
    return
  }
  ctx.fillRect(x, y, w, h)
}

export default function ChristmasSnow() {
  const canvasRef = useRef(null)
  const frostRef = useRef(null)
  const pileRef = useRef(null)
  const [sleigh, setSleigh] = useState(null)

  // ── falling snow ───────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const sprites = CRYSTAL_SIZES.map((size) => ({ size, canvas: crystalSprite(size, dpr) })).filter(
      (s) => s.canvas,
    )
    let flakes = []
    let raf = 0
    let last = 0
    let alive = true

    const build = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // A phone gets fewer flakes than a desktop, by area.
      const count = Math.round(Math.min(80, Math.max(26, (w * h) / 30000)))
      // The same count as before: a share of them are the shaped flakes, the
      // rest stay fine dots, so the page is no heavier than it was.
      const crystals = sprites.length ? Math.max(1, Math.round(count * CRYSTAL_SHARE)) : 0
      flakes = Array.from({ length: count }, (_, i) => {
        const base = {
          x: Math.random() * w,
          y: Math.random() * h,
          vy: 7 + Math.random() * 17,
          amp: 5 + Math.random() * 14,
          freq: 0.25 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          a: FLAKE_ALPHA[0] + Math.random() * (FLAKE_ALPHA[1] - FLAKE_ALPHA[0]),
        }
        if (i < crystals) {
          const sprite = sprites[Math.floor(Math.random() * sprites.length)]
          return {
            ...base,
            crystal: true,
            sprite: sprite.canvas,
            size: sprite.size,
            rot: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 0.5,
          }
        }
        return { ...base, crystal: false, r: 1.0 + Math.random() * 1.8 }
      })
    }

    const paint = (t) => {
      const w = canvas.width / dpr
      const h = canvas.height / dpr
      ctx.clearRect(0, 0, w, h)
      // fine dots first, for depth
      for (const f of flakes) {
        if (f.crystal) continue
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.amp
        const y = ((f.y % h) + h) % h
        ctx.beginPath()
        ctx.arc(x, y, f.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${f.a})`
        ctx.fill()
      }
      // the shaped flakes, turning slowly as they fall
      for (const f of flakes) {
        if (!f.crystal) continue
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.amp
        const y = ((f.y % h) + h) % h
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(f.rot + f.spin * t)
        ctx.globalAlpha = f.a
        ctx.drawImage(f.sprite, -f.size / 2, -f.size / 2, f.size, f.size)
        ctx.restore()
      }
    }

    const step = (now) => {
      if (!alive) return
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016
      last = now
      const h = canvas.height / dpr
      for (const f of flakes) {
        f.y += f.vy * dt
        if (f.y > h + 4) {
          f.y = -4
          f.x = Math.random() * (canvas.width / dpr)
        }
      }
      paint(now / 1000)
      raf = requestAnimationFrame(step)
    }

    build()
    if (reduce.matches) {
      // Still air: the flakes are there, they just do not fall.
      paint(0)
    } else {
      raf = requestAnimationFrame(step)
    }

    let resizeTimer = 0
    const onResize = () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => {
        build()
        if (reduce.matches) paint(0)
      }, 220)
    }
    window.addEventListener('resize', onResize)

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      window.clearTimeout(resizeTimer)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // ── frost, cracked, a few patches of it ────────────────────────────────
  useEffect(() => {
    const canvas = frostRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    const patch = (w, h) => {
      const radius = 70 + Math.random() * 130
      const x = Math.random() * w
      const y = Math.random() * h
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
      glow.addColorStop(0, 'rgba(206,226,255,0.1)')
      glow.addColorStop(0.5, 'rgba(206,226,255,0.05)')
      glow.addColorStop(1, 'rgba(206,226,255,0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fill()

      // cracks: a few lines out of a point inside the patch, each bending once
      const ox = x + (Math.random() - 0.5) * radius * 0.3
      const oy = y + (Math.random() - 0.5) * radius * 0.3
      const arms = 5 + Math.floor(Math.random() * 5)
      ctx.lineWidth = 1
      ctx.lineCap = 'round'
      for (let a = 0; a < arms; a += 1) {
        const angle = (Math.PI * 2 * a) / arms + Math.random() * 0.6
        const len = radius * (0.45 + Math.random() * 0.5)
        const mx = ox + Math.cos(angle) * len * 0.5 + (Math.random() - 0.5) * 9
        const my = oy + Math.sin(angle) * len * 0.5 + (Math.random() - 0.5) * 9
        const ex = ox + Math.cos(angle + (Math.random() - 0.5) * 0.4) * len
        const ey = oy + Math.sin(angle + (Math.random() - 0.5) * 0.4) * len
        // brightest where the crack starts, thinning out at the tip
        ctx.strokeStyle = 'rgba(222,236,255,0.17)'
        ctx.beginPath()
        ctx.moveTo(ox, oy)
        ctx.lineTo(mx, my)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(222,236,255,0.09)'
        ctx.beginPath()
        ctx.moveTo(mx, my)
        ctx.lineTo(ex, ey)
        ctx.stroke()
        if (Math.random() > 0.45) {
          const ba = angle + (Math.random() > 0.5 ? 0.8 : -0.8)
          ctx.strokeStyle = 'rgba(222,236,255,0.11)'
          ctx.beginPath()
          ctx.moveTo(mx, my)
          ctx.lineTo(mx + Math.cos(ba) * len * 0.28, my + Math.sin(ba) * len * 0.28)
          ctx.stroke()
        }
      }
      // crystal grain inside the patch
      ctx.fillStyle = 'rgba(226,240,255,0.14)'
      for (let g2 = 0; g2 < 14; g2 += 1) {
        const ga = Math.random() * Math.PI * 2
        const gr = Math.random() * radius * 0.8
        ctx.beginPath()
        ctx.arc(x + Math.cos(ga) * gr, y + Math.sin(ga) * gr, Math.random() * 0.9 + 0.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const draw = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const patches = w < 820 ? 3 : 5
      for (let i = 0; i < patches; i += 1) patch(w, h)
    }

    draw()
    let timer = 0
    const onResize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(draw, 240)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // ── snow piling up on the ledges ───────────────────────────────────────
  useEffect(() => {
    const canvas = pileRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const started = Date.now()
    // Slow: a quarter of the way in ten minutes, full at twenty-five, then it
    // stops. Reloading starts it again from nothing.
    const GROWTH_MS = 25 * 60 * 1000
    let cards = []
    let raf = 0
    let alive = true

    const collect = () => {
      const found = []
      for (const sel of CARD_SELECTORS) {
        const list = document.querySelectorAll(sel)
        for (const el of list) found.push(el)
      }
      cards = found
    }

    const size = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const paint = () => {
      raf = 0
      if (!alive) return
      const w = window.innerWidth
      const h = window.innerHeight
      const pile = reduce.matches ? 0.35 : Math.min(1, (Date.now() - started) / GROWTH_MS)
      const cap = 1.1 + pile * 1.9
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#fff'
      ctx.globalAlpha = 0.55 + pile * 0.2
      for (const el of cards) {
        const r = el.getBoundingClientRect()
        if (r.width < 90 || r.height < 48) continue
        if (r.top < 0 || r.top > h - 8) continue
        const inset = Math.min(14, r.width * 0.06)
        const width = r.width - inset * 2
        if (width <= 0) continue
        roundBar(ctx, r.left + inset, r.top - cap * 0.15, width, cap)
      }
      ctx.globalAlpha = 1
    }

    const schedule = () => {
      if (raf) return
      raf = requestAnimationFrame(paint)
    }

    const start = () => {
      size()
      collect()
      paint()
    }

    start()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', start)
    // Pages route in and out and cards slide in as they are reached, so the
    // ledge is re-measured every second — reading a handful of rects is cheap —
    // and the list of boxes is refreshed every fourth tick.
    let beat = 0
    const tick = window.setInterval(() => {
      beat += 1
      if (beat % 4 === 0) collect()
      schedule()
    }, 1000)

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      window.clearInterval(tick)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', start)
    }
  }, [])

  // ── the sleigh: rare, random, and it passes rather than loops ──────────
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduce.matches) return undefined
    let timer = 0
    let cancelled = false

    const fly = () => {
      if (cancelled) return
      const duration = 13 + Math.random() * 6
      setSleigh({
        id: Date.now(),
        top: 7 + Math.random() * 20, // per cent of the viewport, up in the sky
        duration,
        scale: 0.85 + Math.random() * 0.4,
      })
      window.setTimeout(() => {
        if (!cancelled) setSleigh(null)
      }, duration * 1000 + 400)
      timer = window.setTimeout(fly, (55 + Math.random() * 50) * 1000)
    }

    // The first pass comes soon after the page settles, so the first visit is
    // not a long wait, then it goes quiet.
    timer = window.setTimeout(fly, 11000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  return (
    <>
      <canvas ref={frostRef} className="xmas-frost" aria-hidden="true" />
      <canvas ref={canvasRef} className="xmas-snow" aria-hidden="true" />
      <canvas ref={pileRef} className="xmas-pile" aria-hidden="true" />
      {sleigh && (
        <div
          key={sleigh.id}
          className="xmas-sleigh"
          aria-hidden="true"
          style={{
            top: `${sleigh.top}%`,
            animationDuration: `${sleigh.duration}s`,
            transform: `scale(${sleigh.scale})`,
          }}
        >
          <svg viewBox={SLEIGH_VIEW_BOX} width="300" height="100" fill="none">
            <g stroke={SLEIGH_INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
              {SLEIGH_STROKE.map(({ d, w }) => (
                <path key={d} d={d} strokeWidth={w} />
              ))}
            </g>
            <g fill={SLEIGH_INK}>
              {SLEIGH_FILL.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
          </svg>
        </div>
      )}
    </>
  )
}
