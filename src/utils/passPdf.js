/**
 * YUKTI '27 — the pass as a PDF, rendered in the browser.
 *
 * The mailed pass is the same card the console shows, drawn to a canvas and
 * placed on a dark A4 page. Rendering it here means the committee never needs a
 * server that can run a browser, and the PDF cannot drift from the card.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import DelegatePassCard from '../components/DelegatePassCard'
import '../styles/pass.css'

const PAGE = { w: 210, h: 297, margin: 16 }

export async function renderPassPdf(pass, passUrl) {
  if (!pass) throw new Error('No pass to render.')
  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;left:0;top:0;width:780px;background:#0b0514;padding:24px;z-index:-1;opacity:0.999;'
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(React.createElement(DelegatePassCard, { pass, passUrl, raster: true }))
  try {
    // Two frames: the QR canvas paints after React commits.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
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
    let width = maxWidth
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
