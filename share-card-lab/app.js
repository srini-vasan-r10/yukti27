
const W = 1080
const H = 1920

const teamInput = document.getElementById('teamNameInput')
const arenaSelect = document.getElementById('arenaSelect')
const downloadBtn = document.getElementById('downloadBtn')
const canvas = document.getElementById('shareCardCanvas')
const ctx = canvas.getContext('2d')

let eventsList = []
let arenaDataFailed = false
let logoImg = null

function slugifyTeam(name) {
  const clean = (name || 'team')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return clean || 'team'
}

function fitText(text, maxWidth, maxSize, minSize, fontTemplate) {
  let size = maxSize
  while (size > minSize) {
    ctx.font = fontTemplate.replace('{size}', `${size}px`)
    if (ctx.measureText(text).width <= maxWidth) break
    size -= 2
  }
  return size
}

function drawRoundedRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function drawTicketFrame(x, y, w, h, notch) {
  ctx.beginPath()
  ctx.moveTo(x + notch, y)
  ctx.lineTo(x + w - notch, y)
  ctx.arc(x + w, y, notch, Math.PI, Math.PI / 2, true)
  ctx.lineTo(x + w, y + h - notch)
  ctx.arc(x + w, y + h, notch, -Math.PI / 2, Math.PI, true)
  ctx.lineTo(x + notch, y + h)
  ctx.arc(x, y + h, notch, 0, -Math.PI / 2, true)
  ctx.lineTo(x, y + notch)
  ctx.arc(x, y, notch, Math.PI / 2, 0, true)
  ctx.closePath()
}

function drawAiHumanMotif() {
  ctx.save()
  ctx.globalAlpha = 0.075
  ctx.strokeStyle = '#f5d77f'
  ctx.lineWidth = 2

  // Concentric orbital rings
  const cx = W / 2
  const cy = H * 0.48
  ;[260, 420, 580, 760].forEach((r) => {
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
  })

  // Neural constellation nodes (AI x Human nexus)
  const nodes = [
    [180, 320], [360, 220], [720, 220], [900, 340],
    [140, 880], [320, 760], [760, 760], [940, 900],
    [200, 1460], [400, 1600], [680, 1600], [880, 1460]
  ]
  nodes.forEach(([nx, ny], i) => {
    ctx.beginPath()
    ctx.arc(nx, ny, 8, 0, Math.PI * 2)
    ctx.fillStyle = '#f5d77f'
    ctx.fill()
    if (i < nodes.length - 1) {
      ctx.beginPath()
      ctx.moveTo(nx, ny)
      ctx.lineTo(nodes[i + 1][0], nodes[i + 1][1])
      ctx.stroke()
    }
  })
  ctx.restore()
}

function drawGlassPane(x, y, w, h, radius) {
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 16

  drawRoundedRect(x, y, w, h, radius)
  ctx.fillStyle = 'rgba(22, 11, 36, 0.82)'
  ctx.fill()
  ctx.restore()

  // Muted border
  drawRoundedRect(x, y, w, h, radius)
  ctx.strokeStyle = 'rgba(197, 155, 60, 0.28)'
  ctx.lineWidth = 2
  ctx.stroke()

  // Lit top edge
  ctx.beginPath()
  ctx.moveTo(x + radius, y + 1)
  ctx.lineTo(x + w - radius, y + 1)
  ctx.strokeStyle = 'rgba(255, 242, 166, 0.45)'
  ctx.lineWidth = 2
  ctx.stroke()
}

function drawCard() {
  const teamName = (teamInput.value || 'Team Phoenix').trim()
  const selectedId = arenaSelect.value
  const arena = eventsList.find((e) => e.id === selectedId) || eventsList[0] || null
  const arenaTitle = arena ? (arena.title || '').toUpperCase() : 'ARENA DATA COULD NOT LOAD'
  const arenaPrize = arena ? (arena.prizes || '') : ''
  const totalCount = eventsList.length

  // 1. Base deep indigo-charcoal surface
  ctx.fillStyle = '#090412'
  ctx.fillRect(0, 0, W, H)

  // Ambient light: soft gold from top, purple from bottom corner
  const topGlow = ctx.createRadialGradient(W / 2, 120, 40, W / 2, 200, 920)
  topGlow.addColorStop(0, 'rgba(245, 215, 127, 0.16)')
  topGlow.addColorStop(1, 'rgba(9, 4, 18, 0)')
  ctx.fillStyle = topGlow
  ctx.fillRect(0, 0, W, H)

  const bottomGlow = ctx.createRadialGradient(W * 0.88, H * 0.92, 40, W * 0.85, H * 0.9, 860)
  bottomGlow.addColorStop(0, 'rgba(109, 40, 217, 0.22)')
  bottomGlow.addColorStop(1, 'rgba(9, 4, 18, 0)')
  ctx.fillStyle = bottomGlow
  ctx.fillRect(0, 0, W, H)

  // Full-bleed AI/Human motif at ~7.5% alpha
  drawAiHumanMotif()

  // 7. Gold-stroked ticket frame with corner notches
  const pad = 40
  const frameX = pad
  const frameY = pad
  const frameW = W - pad * 2
  const frameH = H - pad * 2
  drawTicketFrame(frameX, frameY, frameW, frameH, 32)
  const frameGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH)
  frameGrad.addColorStop(0, '#FFF2A6')
  frameGrad.addColorStop(0.5, '#C59B3C')
  frameGrad.addColorStop(1, '#F5D77F')
  ctx.strokeStyle = frameGrad
  ctx.lineWidth = 3
  ctx.stroke()

  // 1. Emblem centred at top
  const emblemSize = 192
  const emblemX = W / 2
  const emblemY = 184
  ctx.save()
  ctx.beginPath()
  ctx.arc(emblemX, emblemY, emblemSize / 2 + 6, 0, Math.PI * 2)
  ctx.strokeStyle = 'rgba(245, 215, 127, 0.6)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(emblemX, emblemY, emblemSize / 2, 0, Math.PI * 2)
  ctx.clip()
  if (logoImg) {
    ctx.drawImage(logoImg, emblemX - emblemSize / 2, emblemY - emblemSize / 2, emblemSize, emblemSize)
  } else {
    ctx.fillStyle = '#1b0c2e'
    ctx.fillRect(emblemX - emblemSize / 2, emblemY - emblemSize / 2, emblemSize, emblemSize)
  }
  ctx.restore()

  // 2. INTANGIBLES wordmark + pill chip
  ctx.textAlign = 'center'
  ctx.font = '700 64px "Space Grotesk", sans-serif'
  const wordGrad = ctx.createLinearGradient(W / 2 - 240, 0, W / 2 + 240, 0)
  wordGrad.addColorStop(0, '#FFF2A6')
  wordGrad.addColorStop(0.5, '#F5D77F')
  wordGrad.addColorStop(1, '#C59B3C')
  ctx.fillStyle = wordGrad
  ctx.fillText('INTANGIBLES', W / 2, 352)

  const pillW = 560
  const pillH = 52
  const pillX = (W - pillW) / 2
  const pillY = 376
  drawRoundedRect(pillX, pillY, pillW, pillH, 26)
  ctx.fillStyle = 'rgba(197, 155, 60, 0.12)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(197, 155, 60, 0.4)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.font = '700 21px "JetBrains Mono", monospace'
  ctx.fillStyle = '#F5D77F'
  ctx.fillText('THIAGARAJAR SCHOOL OF MANAGEMENT', W / 2, pillY + 33)

  // Content column bounds (8-pt grid: 80px side inset)
  const colX = 80
  const colW = W - colX * 2 // 920px

  // 3. Prize block (focal point, left aligned)
  const prizeTop = 480
  ctx.textAlign = 'left'
  ctx.font = '700 26px "JetBrains Mono", monospace'
  ctx.fillStyle = '#A69CB4'
  ctx.fillText('TOTAL PRIZE POOL', colX, prizeTop + 28)

  // Right chip: the real arena count, or nothing at all
  if (totalCount > 0) {
    const chipW = 192
    const chipH = 48
    const chipX = colX + colW - chipW
    const chipY = prizeTop - 4
    drawRoundedRect(chipX, chipY, chipW, chipH, 24)
    ctx.fillStyle = 'rgba(245, 215, 127, 0.14)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(245, 215, 127, 0.5)'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.font = '700 21px "JetBrains Mono", monospace'
    ctx.fillStyle = '#FFF2A6'
    ctx.fillText(`${totalCount} ARENAS`, chipX + chipW / 2, chipY + 31)
  }

  // Large metallic gold display type
  ctx.textAlign = 'left'
  ctx.font = '800 152px "Space Grotesk", sans-serif'
  const prizeGrad = ctx.createLinearGradient(colX, prizeTop + 40, colX + 720, prizeTop + 200)
  prizeGrad.addColorStop(0, '#FFF7D6')
  prizeGrad.addColorStop(0.45, '#F5D77F')
  prizeGrad.addColorStop(1, '#C59B3C')
  ctx.fillStyle = prizeGrad
  ctx.fillText('₹3,50,000', colX, prizeTop + 188)

  // 4. Logistics strip (Glass Pane 1)
  const logY = 720
  const logH = 144
  drawGlassPane(colX, logY, colW, logH, 24)

  // Vertical divider
  ctx.beginPath()
  ctx.moveTo(W / 2, logY + 24)
  ctx.lineTo(W / 2, logY + logH - 24)
  ctx.strokeStyle = 'rgba(197, 155, 60, 0.25)'
  ctx.lineWidth = 2
  ctx.stroke()

  // Left: DATES
  ctx.textAlign = 'left'
  ctx.font = '700 20px "JetBrains Mono", monospace'
  ctx.fillStyle = '#F5D77F'
  ctx.fillText('DATES', colX + 32, logY + 52)
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif'
  ctx.fillStyle = '#F8FAFC'
  ctx.fillText('JAN 28 – 30, 2027', colX + 32, logY + 104)

  // Right: VENUE
  ctx.font = '700 20px "JetBrains Mono", monospace'
  ctx.fillStyle = '#F5D77F'
  ctx.fillText('VENUE', W / 2 + 32, logY + 52)
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif'
  ctx.fillStyle = '#F8FAFC'
  ctx.fillText('TSM, MADURAI', W / 2 + 32, logY + 104)

  // 5. Participation block (Glass Pane 2)
  const partY = 896
  const partH = 480
  drawGlassPane(colX, partY, colW, partH, 24)

  const innerX = colX + 40
  const innerW = colW - 80

  // TEAM
  ctx.textAlign = 'left'
  ctx.font = '700 22px "JetBrains Mono", monospace'
  ctx.fillStyle = '#A69CB4'
  ctx.fillText('TEAM', innerX, partY + 64)

  const teamSize = fitText(teamName, innerW, 68, 28, '700 {size} "Space Grotesk", sans-serif')
  ctx.font = `700 ${teamSize}px "Space Grotesk", sans-serif`
  ctx.fillStyle = '#FFFFFF'
  ctx.fillText(teamName, innerX, partY + 144)

  // Subtle divider
  ctx.beginPath()
  ctx.moveTo(innerX, partY + 192)
  ctx.lineTo(innerX + innerW, partY + 192)
  ctx.strokeStyle = 'rgba(197, 155, 60, 0.2)'
  ctx.lineWidth = 2
  ctx.stroke()

  // ARENA
  ctx.font = '700 22px "JetBrains Mono", monospace'
  ctx.fillStyle = '#A69CB4'
  ctx.fillText('ARENA', innerX, partY + 256)

  const arenaSize = fitText(arenaTitle, innerW, 56, 24, '700 {size} "Space Grotesk", sans-serif')
  ctx.font = `700 ${arenaSize}px "Space Grotesk", sans-serif`
  ctx.fillStyle = '#F5D77F'
  ctx.fillText(arenaTitle, innerX, partY + 328)

  // Arena prize pill (phrased as part of total pool)
  if (arenaPrize) {
  const prizePillText = `PART OF ₹3.5L POOL  ·  ARENA PRIZE: ${arenaPrize}`
  ctx.font = '700 21px "JetBrains Mono", monospace'
  const pillTextW = ctx.measureText(prizePillText).width
  const apW = Math.min(innerW, pillTextW + 48)
  const apH = 56
  const apY = partY + 368
  drawRoundedRect(innerX, apY, apW, apH, 28)
  ctx.fillStyle = 'rgba(197, 155, 60, 0.14)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(245, 215, 127, 0.45)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = '#FFF2A6'
  ctx.fillText(prizePillText, innerX + 24, apY + 35)
  } else {
    ctx.font = '700 21px "JetBrains Mono", monospace'
    ctx.fillStyle = '#A69CB4'
    ctx.fillText('Arena list could not load. Refresh the page to try again.', innerX, partY + 400)
  }

  // 6. The close: three facts a share card should carry, then the brand line.
  // No pass furniture, no perforation. Values are the site's own strings: the
  // address is the footer's line, the dates are the edition's.
  const ruleY = 1478
  ctx.textAlign = 'center'
  ctx.beginPath()
  ctx.moveTo(W / 2 - 80, ruleY)
  ctx.lineTo(W / 2 + 80, ruleY)
  ctx.strokeStyle = 'rgba(197, 155, 60, 0.45)'
  ctx.lineWidth = 2
  ctx.stroke()

  // Three stacked pairs, label above value, every row on the same left grid
  // line, 88px apart. One pattern for all three, and the address gets the full
  // column width instead of being squeezed into a value column.
  const facts = [
    ['WEBSITE', 'YUKTITSM.COM', '#F5D77F'],
    ['VENUE', 'Thiagarajar School of Management (TSM), Madurai \u2013 625005', '#F8FAFC'],
    ['DATES', 'JAN 28 \u2013 30, 2027', '#F8FAFC']
  ]
  let factY = 1512
  facts.forEach(([label, value, colour]) => {
    ctx.textAlign = 'left'
    ctx.font = '700 18px "JetBrains Mono", monospace'
    ctx.fillStyle = '#A69CB4'
    ctx.fillText(label, colX, factY)
    const size = fitText(value, colW, 26, 18, '700 {size} "JetBrains Mono", monospace')
    ctx.font = `700 ${size}px "JetBrains Mono", monospace`
    ctx.fillStyle = colour
    ctx.fillText(value, colX, factY + 40)
    factY += 88
  })

  ctx.textAlign = 'center'
  ctx.font = '700 22px "JetBrains Mono", monospace'
  ctx.fillStyle = 'rgba(166, 156, 180, 0.75)'
  ctx.fillText('YUKTI \u2019 27  \u00B7  INTANGIBLES  \u00B7  TSM MADURAI', W / 2, 1832)
}

function populateSelect(events) {
  eventsList = events
  arenaSelect.innerHTML = ''
  events.forEach((ev) => {
    const opt = document.createElement('option')
    opt.value = ev.id
    opt.textContent = ev.title
    arenaSelect.appendChild(opt)
  })
}

async function init() {
  try {
    const res = await fetch('/events.json')
    if (!res.ok) throw new Error(`events.json ${res.status}`)
    const data = await res.json()
    if (!Array.isArray(data) || data.length === 0) throw new Error('events.json empty')
    populateSelect(data)
  } catch (err) {
    // No invented prizes: if the arena list cannot be read, the card says so.
    arenaDataFailed = true
    populateSelect([])
    downloadBtn.disabled = true
    downloadBtn.textContent = 'Arena data could not load'
    console.warn('Share card lab: could not load /events.json', err)
  }

  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    logoImg = img
    drawCard()
  }
  img.onerror = () => {
    drawCard()
  }
  img.src = '/yukti-logo.webp'

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => drawCard())
  }

  teamInput.addEventListener('input', drawCard)
  arenaSelect.addEventListener('change', drawCard)

  downloadBtn.addEventListener('click', () => {
    drawCard()
    const link = document.createElement('a')
    link.download = `${slugifyTeam(teamInput.value)}-yukti27.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
  })
}

init()
