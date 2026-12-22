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
 * Sleigh: a single silhouette that crosses the sky now and then — the first
 *   pass a little after the page settles, then a random 55-105 s apart, each
 *   crossing taking 13-19 s, at 0.3 alpha. Meant to be caught, not watched.
 *
 * The snow that used to settle along the top edges of the cards is gone: it was
 *   drawn as a straight bar over rounded cards, so it hung past the corner
 *   radius into the page and overpainted the card's own top border.
 *
 * Reduced motion: the flakes are drawn once and stay put, the sleigh never
 * flies and the frost is static.
 */

const FLAKE_ALPHA = [0.12, 0.40]
// Flakes are drawn at 150% of their old size: both the fine dots and the
// shaped crystals, so the effect keeps its mix and only changes scale.
const FLAKE_SCALE = 1.5
const CRYSTAL_SIZES = [12, 13, 14, 16].map((size) => Math.round(size * FLAKE_SCALE))
const CRYSTAL_SHARE = 0.32
const SLEIGH_INK = 'rgba(255,255,255,0.92)'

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
        return { ...base, crystal: false, r: (1.0 + Math.random() * 1.8) * FLAKE_SCALE }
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
      <canvas ref={canvasRef} className="xmas-snow" aria-hidden="true" />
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
