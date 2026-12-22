/**
 * Velvet, drawn once into a canvas.
 *
 * The folds are generated, not repeated: every ridge has its own width, depth
 * and highlight position, so the panel never reads as evenly spaced bars. Each
 * fold is a cylinder — dark at both edges, a soft highlight across the middle —
 * and the whole panel then gets a top sheen, a heavy shadow at the hem, a
 * darker outer edge, fine weave striations and a little grain.
 *
 * Drawn at device resolution once per resize; nothing here runs per frame.
 */

function mulberry32(a) {
  return function next() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export default function drawVelvet(canvas, { seed = 1, side = 'left', width = 600, height = 1000, dpr = 1 } = {}) {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = width
  const h = height
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  const rnd = mulberry32(seed)

  // the cloth itself
  const base = ctx.createLinearGradient(0, 0, 0, h)
  base.addColorStop(0, '#4a1329')
  base.addColorStop(0.42, '#370d1e')
  base.addColorStop(1, '#180610')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)

  // folds: a cylinder each, irregular in width, depth, highlight and lean
  let x = -34
  let guard = 0
  while (x < w + 34 && guard < 70) {
    guard += 1
    const fw = 20 + rnd() * 78
    const hi = 0.28 + rnd() * 0.3
    const hiAlpha = 0.07 + rnd() * 0.16
    const edgeDark = 0.4 + rnd() * 0.34
    const lean = (rnd() - 0.5) * 16 // the fold is not perfectly plumb
    const g = ctx.createLinearGradient(x, 0, x + fw, 0)
    g.addColorStop(0, `rgba(0,0,0,${edgeDark})`)
    g.addColorStop(Math.max(0.05, hi - 0.18), 'rgba(0,0,0,0.05)')
    g.addColorStop(hi, `rgba(255,214,220,${hiAlpha})`)
    g.addColorStop(Math.min(0.95, hi + 0.16), 'rgba(0,0,0,0.09)')
    g.addColorStop(1, `rgba(0,0,0,${edgeDark})`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(x + lean, 0)
    ctx.lineTo(x + fw + lean, 0)
    ctx.lineTo(x + fw - lean, h)
    ctx.lineTo(x - lean, h)
    ctx.closePath()
    ctx.fill()
    // a deep crease between folds, here and there
    if (rnd() > 0.4) {
      const cw = 1.5 + rnd() * 3.5
      ctx.fillStyle = `rgba(0,0,0,${0.16 + rnd() * 0.26})`
      ctx.beginPath()
      ctx.moveTo(x + fw - cw + lean, 0)
      ctx.lineTo(x + fw + lean, 0)
      ctx.lineTo(x + fw - lean, h)
      ctx.lineTo(x + fw - cw - lean, h)
      ctx.closePath()
      ctx.fill()
    }
    x += fw
  }

  // the top of the cloth catches a little more light
  const sheen = ctx.createLinearGradient(0, 0, 0, h * 0.34)
  sheen.addColorStop(0, 'rgba(255,220,225,0.13)')
  sheen.addColorStop(1, 'rgba(255,220,225,0)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, w, h * 0.34)

  // the hem falls into shadow
  const hem = ctx.createLinearGradient(0, h * 0.45, 0, h)
  hem.addColorStop(0, 'rgba(0,0,0,0)')
  hem.addColorStop(0.7, 'rgba(0,0,0,0.28)')
  hem.addColorStop(1, 'rgba(0,0,0,0.72)')
  ctx.fillStyle = hem
  ctx.fillRect(0, h * 0.45, w, h * 0.55)

  // the outer edge of each panel is heavier and darker
  const edge = ctx.createLinearGradient(side === 'left' ? 0 : w, 0, side === 'left' ? w * 0.34 : w * 0.66, 0)
  edge.addColorStop(0, 'rgba(0,0,0,0.62)')
  edge.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, w, h)

  // weave: fine vertical striations, then a little grain
  for (let i = 0; i < 240; i += 1) {
    const sx = rnd() * w
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.05)'
    ctx.fillRect(sx, 0, 1, h)
  }
  for (let i = 0; i < 1600; i += 1) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.016)' : 'rgba(0,0,0,0.03)'
    ctx.fillRect(rnd() * w, rnd() * h, 1, 1)
  }
}
