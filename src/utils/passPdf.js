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
import PassPrintCard from '../components/PassPrintCard'
import { SITE_ORIGIN } from '../../site.config.js'
import '../styles/pass.css'

const PAGE = { w: 210, h: 297, margin: 16 }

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
    if (canvas && canvas.width > 0 && inkOf(canvas) > 200) return
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error('The QR did not draw.')
}

export async function renderPassPdf(pass, passUrl) {
  if (!pass) throw new Error('No pass to render.')
  const target = qrTarget(pass, passUrl)
  if (!target) throw new Error('This pass has no code to put in a QR.')

  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;left:0;top:0;width:780px;background:#0b0514;z-index:-1;opacity:0.999;'
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(React.createElement(PassPrintCard, { pass, passUrl: target }))
  try {
    // The QR paints after React commits; the capture waits for it.
    await waitForQr(host)
    await new Promise((resolve) => setTimeout(resolve, 120))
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
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
    pdf.setFillColor(11, 5, 20)
    pdf.rect(0, 0, PAGE.w, PAGE.h, 'F')
    const maxWidth = PAGE.w - PAGE.margin * 2
    const maxHeight = PAGE.h - PAGE.margin * 2
    let width = PAGE.w * 0.9
    let height = (canvas.height * width) / canvas.width
    if (height > maxHeight) {
      height = maxHeight
      width = (canvas.width * height) / canvas.height
    }
    const left = (PAGE.w - width) / 2
    const top = (PAGE.h - height) / 2
    pdf.addImage(image, 'JPEG', left, top, width, height)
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
