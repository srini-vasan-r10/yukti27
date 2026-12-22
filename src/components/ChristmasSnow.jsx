import React, { useEffect, useRef, useState } from 'react'
import '../styles/christmas.css'

/**
 * YUKTI ’27 — the Christmas atmosphere.
 *
 * Two layers, both fixed and both behind the page content (z-index 2, under
 * `main`), so nothing here ever sits over a card or a line of text and nothing
 * can move the layout.
 *
 * Snow: one canvas, a few dozen flakes at low alpha, drifting down and swaying.
 * Sleigh: a single silhouette that crosses the sky now and then — the first
 * pass a little after the page settles, then a random 55-105 s apart, each
 * crossing taking 13-19 s, at 0.3 alpha. It is meant to be caught, not watched.
 *
 * Reduced motion: the flakes are drawn once and stay put, and the sleigh never
 * flies.
 */

const FLAKE_ALPHA = [0.12, 0.40]

export default function ChristmasSnow() {
  const canvasRef = useRef(null)
  const [sleigh, setSleigh] = useState(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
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
      flakes = Array.from({ length: count }, () => {
        const r = 1.0 + Math.random() * 1.8
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r,
          vy: 7 + Math.random() * 17,
          amp: 5 + Math.random() * 14,
          freq: 0.25 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          a: FLAKE_ALPHA[0] + Math.random() * (FLAKE_ALPHA[1] - FLAKE_ALPHA[0]),
        }
      })
    }

    const paint = (t) => {
      const w = canvas.width / dpr
      const h = canvas.height / dpr
      ctx.clearRect(0, 0, w, h)
      for (const f of flakes) {
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.amp
        const y = ((f.y % h) + h) % h
        ctx.beginPath()
        ctx.arc(x, y, f.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${f.a})`
        ctx.fill()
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

  // The sleigh: rare, random, and it passes rather than loops.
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
          <svg viewBox="0 0 300 100" width="300" height="100" fill="none">
            {/* the reindeer, leading */}
            <g stroke="rgba(255,255,255,0.92)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M164 52 L160 73" />
              <path d="M176 53 L175 73" />
              <path d="M188 52 L190 73" />
              <path d="M197 50 L202 70" />
              <path d="M207 20 L203 10" />
              <path d="M207 20 L214 12" />
              <path d="M203 10 L197 12" />
              <path d="M214 12 L219 17" />
              <path d="M156 42 L149 36" />
              <path d="M122 46 L154 46" />
            </g>
            <g fill="rgba(255,255,255,0.92)">
              <path d="M156 44 Q164 33 182 33 Q197 33 201 44 Q197 53 182 53 Q164 53 156 44 Z" />
              <path d="M194 40 L205 21 L216 23 L213 33 L203 35 Z" />
            </g>
            {/* the sleigh */}
            <g stroke="rgba(255,255,255,0.92)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none">
              <path d="M22 26 L22 58" />
              <path d="M22 40 L74 40" />
              <path d="M22 58 L86 58 Q98 58 100 48" />
              <path d="M100 48 Q112 44 108 34 Q106 28 98 30" />
              <path d="M6 70 L92 70 Q104 70 106 60" />
              <path d="M30 58 L30 70" />
              <path d="M84 58 L84 70" />
            </g>
          </svg>
        </div>
      )}
    </>
  )
}
