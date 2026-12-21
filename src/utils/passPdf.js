/**
 * YUKTI '27 — the pass as a PDF, rendered in the browser.
 *
 * The mailed pass is the same card the console shows, drawn to a canvas and
 * placed on a dark A4 page. Rendering it here means the committee never needs a
 * server that can run a browser, and the PDF cannot drift from the card.
 *
 * The QR is the one thing the desk cannot do without, so the card is only
 * captured once the QR canvas actually has its modules on it. A pass that could
 * not draw a QR is an error the operator sees, never a white box in a mail.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import TicketPass from '../components/TicketPass'
import { SITE_ORIGIN } from '../../site.config.js'
import '../styles/pass.css'

/**
 * A4 landscape: the card is a wide strip, so a portrait page would leave it
 * small in the middle of a lot of paper. Landscape lets it run nearly the full
 * width, the way a printed badge or a windscreen pass reads.
 */
const PAGE = { w: 297, h: 210, margin: 14 }

/**
 * What the QR carries: the pass page, which reads the code back out of the URL
 * and shows the docket. A pass handed over without a link still gets one, so
 * the QR block can never come out empty.
 */
function qrTarget(pass, passUrl) {
  const given = String(passUrl || '').trim()
  if (given) return given
  const code = String((pass && (pass.code || pass.reg_id)) || '').trim()
  if (!code) return ''
  // Always the canonical host, so a pass printed from a staff subdomain still
  // carries the delegate-facing www link.
  return `${SITE_ORIGIN}/p/${encodeURIComponent(code)}`
}

/** Dark pixels on a canvas. Zero means the modules have not been painted yet. */
function inkOf(canvas) {
  try {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    let dark = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 128 && data[i + 1] < 128 && data[i + 2] < 128) dark += 1
    }
    return dark
  } catch {
    return 0
  }
}

/** Wait for the QR canvas to hold a real code, so the capture cannot outrun it. */
async function waitForQr(host) {
  const deadline = Date.now() + 4000
  while (Date.now() < deadline) {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const canvas = host.querySelector('canvas')
    if (canvas && canvas.width > 0 && inkOf(canvas) > 200) return canvas
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error('The QR did not draw.')
}

/**
 * Hand the capture an image, not a canvas.
 *
 * A canvas copy depends on the capturing library reading pixels back, and on
 * some machines that came out as an empty white square with the code missing -
 * the one thing a pass cannot lose. Once the modules are painted, each QR
 * canvas is frozen to a data URL and swapped for an <img> of the same size, so
 * the PDF carries the same pixels the screen shows.
 */
function freezeQrCanvases(host) {
  host.querySelectorAll('canvas').forEach((canvas) => {
    try {
      const dataUrl = canvas.toDataURL('image/png')
      if (!dataUrl || dataUrl.length < 200) return
      const img = document.createElement('img')
      img.src = dataUrl
      img.alt = ''
      img.width = canvas.width
      img.height = canvas.height
      const rect = canvas.getBoundingClientRect()
      img.style.cssText = `display:block;width:${Math.round(rect.width)}px;height:${Math.round(rect.height)}px;`
      canvas.replaceWith(img)
    } catch {
      /* a canvas that cannot be read stays as it is */
    }
  })
}

export async function renderPassPdf(pass, passUrl) {
  if (!pass) throw new Error('No pass to render.')
  const target = qrTarget(pass, passUrl)
  if (!target) throw new Error('This pass has no code to put in a QR.')

  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;left:0;top:0;width:1000px;background:#0b0514;z-index:-1;opacity:0.999;'
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(React.createElement(TicketPass, { pass, passUrl: target }))
  try {
    // The QR paints after React commits; the capture waits for it, then takes
    // it as a frozen image so the PDF can never lose the code.
    await waitForQr(host)
    freezeQrCanvases(host)
    await new Promise((resolve) => setTimeout(resolve, 160))
    const box = { width: host.offsetWidth, height: host.offsetHeight }
    const canvas = await html2canvas(host, {
      backgroundColor: '#0b0514',
      scale: 3,
      useCORS: true,
      logging: false,
      width: box.width,
      height: box.height,
      windowWidth: box.width,
      windowHeight: box.height,
      x: 0,
      y: 0,
      scrollX: 0,
      scrollY: 0,
    })
    const image = canvas.toDataURL('image/jpeg', 0.94)
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
    pdf.setFillColor(11, 5, 20)
    pdf.rect(0, 0, PAGE.w, PAGE.h, 'F')
    const maxWidth = PAGE.w - PAGE.margin * 2
    const maxHeight = PAGE.h - PAGE.margin * 2 - 14
    let width = maxWidth
    let height = (canvas.height * width) / canvas.width
    if (height > maxHeight) {
      height = maxHeight
      width = (canvas.width * height) / canvas.height
    }
    const left = (PAGE.w - width) / 2
    // Centre the card and its print line together on the page.
    const top = Math.max(PAGE.margin, (PAGE.h - height - 14) / 2)
    pdf.addImage(image, 'JPEG', left, top, width, height)
    // One line of print below the card: who issued it and what to bring.
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.5)
    pdf.setTextColor(196, 176, 128)
    pdf.text(
      "Issued by YUKTI '27 \u00b7 Thiagarajar School of Management, Madurai \u00b7 one pass per delegate \u00b7 carry a photo ID to the gate",
      PAGE.w / 2,
      top + height + 9,
      { align: 'center' },
    )
    const dataUrl = pdf.output('datauristring')
    return {
      dataUrl,
      base64: String(dataUrl).split(',')[1] || '',
      filename: `YUKTI27-pass-${pass.code || pass.reg_id || 'delegate'}.pdf`,
      qrValue: target,
    }
  } finally {
    root.unmount()
    host.remove()
  }
}

export async function downloadPassPdf(pass, passUrl) {
  const pdf = await renderPassPdf(pass, passUrl)
  const link = document.createElement('a')
  link.href = pdf.dataUrl
  link.download = pdf.filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  return pdf
}
