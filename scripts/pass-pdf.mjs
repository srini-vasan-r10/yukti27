#!/usr/bin/env node
/**
 * YUKTI '27 — render a delegate pass as a single-page A4 PDF.
 *
 * Usage: node scripts/pass-pdf.mjs <pass.json> <out.pdf> [logo-dir]
 *
 * The pass is a document, not a page of the site: white paper, dark ink, the
 * crest, the delegate's details, the arenas and their fee, the code in plain
 * type and the date the payment was verified. No QR.
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [passPath, outPath, logoDir = 'src/assets'] = process.argv.slice(2)
if (!passPath || !outPath) {
  console.error('usage: node scripts/pass-pdf.mjs <pass.json> <out.pdf> [logo-dir]')
  process.exit(1)
}

const pass = JSON.parse(readFileSync(passPath, 'utf8'))
const qrPath = process.env.PASS_QR || ''
const rupees = (n) => `\u20b9${Number(n || 0).toLocaleString('en-IN')}`
const day = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })
}

const arenas = Array.isArray(pass.arenas) ? pass.arenas : []
const feeEach = pass.participants ? Number(pass.amount) / Number(pass.participants) : Number(pass.amount)
const logo = (name) => {
  try {
    return pathToFileURL(resolve(logoDir, name)).href
  } catch {
    return ''
  }
}

const html = `<!doctype html>
<html><head><meta charset="utf-8">
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Georgia, 'Times New Roman', serif; color: #14100f; }
  .sheet { width: 210mm; height: 297mm; padding: 18mm 18mm 14mm; background: #ffffff; position: relative; }
  .band { position: absolute; top: 0; left: 0; right: 0; height: 7mm; background: #7a1f2b; }
  .head { display: flex; align-items: center; justify-content: space-between; border-bottom: 1.2pt solid #7a1f2b; padding-bottom: 6mm; }
  .crest { width: 26mm; }
  .head-mid { text-align: center; flex: 1; }
  .kicker { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 8pt; letter-spacing: 3pt; text-transform: uppercase; color: #7a1f2b; }
  h1 { font-size: 26pt; margin: 2mm 0 1mm; letter-spacing: 1pt; }
  .sub { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 9pt; color: #5a5048; letter-spacing: 1pt; }
  .label { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 7.5pt; letter-spacing: 2pt; text-transform: uppercase; color: #8a7d70; }
  .who { margin-top: 9mm; }
  .name { font-size: 24pt; margin-top: 1mm; }
  .meta { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 10pt; color: #4a423c; margin-top: 1.5mm; }
  table { width: 100%; border-collapse: collapse; margin-top: 8mm; font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 9.5pt; }
  th { text-align: left; font-size: 7.5pt; letter-spacing: 2pt; text-transform: uppercase; color: #8a7d70; border-bottom: 0.8pt solid #d8cfc4; padding: 0 0 2mm; }
  td { padding: 2.6mm 0; border-bottom: 0.5pt solid #ece6dd; vertical-align: top; }
  td.fee, th.fee { text-align: right; }
  .roster { font-size: 8pt; color: #6b6157; }
  .total { display: flex; justify-content: space-between; margin-top: 4mm; font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 11pt; }
  .total strong { font-size: 13pt; }
  .code-box { margin-top: 10mm; border: 1pt solid #7a1f2b; padding: 6mm 7mm; display: flex; justify-content: space-between; align-items: center; gap: 8mm; }
  .qr { width: 30mm; height: 30mm; }
  .code { font-family: 'Courier New', monospace; font-size: 24pt; letter-spacing: 3pt; }
  .verified { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 9pt; color: #2f5d3a; text-align: right; }
  .note { margin-top: 7mm; font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 8.5pt; color: #5a5048; line-height: 1.6; }
  .foot { position: absolute; bottom: 12mm; left: 18mm; right: 18mm; border-top: 0.6pt solid #d8cfc4; padding-top: 3mm; font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 7.5pt; color: #8a7d70; display: flex; justify-content: space-between; }
</style></head>
<body><div class="sheet">
  <div class="band"></div>
  <div class="head">
    <img class="crest" src="${logo('yukti-logo.png')}" alt="">
    <div class="head-mid">
      <div class="kicker">Thiagarajar School of Management &middot; Madurai</div>
      <h1>YUKTI &rsquo;27</h1>
      <div class="sub">Delegate Pass &middot; Intangibles</div>
    </div>
    <img class="crest" src="${logo('tsm-logo.png')}" alt="">
  </div>

  <div class="who">
    <div class="label">Delegate</div>
    <div class="name">${pass.name || ''}</div>
    <div class="meta">${[pass.college, pass.team_name ? `Team ${pass.team_name}` : '', `${pass.participants || 1} participant${Number(pass.participants) > 1 ? 's' : ''}`].filter(Boolean).join(' &middot; ')}</div>
  </div>

  <table>
    <thead><tr><th>Arena</th><th class="fee">Fee</th></tr></thead>
    <tbody>
      ${arenas.map((a) => `<tr>
        <td>${a.title}${a.members ? `<div class="roster">${a.members}</div>` : ''}</td>
        <td class="fee">${rupees(feeEach)}</td>
      </tr>`).join('')}
    </tbody>
  </table>
  <div class="total"><span>Total paid</span><strong>${rupees(pass.amount)}</strong></div>

  <div class="code-box">
    <div>
      <div class="label">Pass code</div>
      <div class="code">${pass.code || pass.reg_id || ''}</div>
    </div>
    <div class="verified">
      Payment verified${pass.verified ? '' : ' &mdash; pending'}<br>
      ${day(pass.sent_at || pass.issued_at || new Date().toISOString())}
    </div>
    ${qrPath ? `<img class="qr" src="${pathToFileURL(qrPath).href}" alt="">` : ''}
  </div>

  <div class="note">
    Show this pass at the registration desk. The desk checks the code and the name above.
    One pass per docket; it is not transferable and the fee is not refundable.
  </div>

  <div class="foot">
    <span>YUKTI &rsquo;27 &middot; TSM Madurai &middot; 625005</span>
    <span>${pass.reg_id || ''}</span>
  </div>
</div></body></html>`

const dir = mkdtempSync(join(tmpdir(), 'ypass-'))
const htmlPath = join(dir, 'pass.html')
writeFileSync(htmlPath, html)

execFileSync('/usr/bin/google-chrome', [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--no-pdf-header-footer',
  '--virtual-time-budget=4000',
  `--print-to-pdf=${outPath}`,
  pathToFileURL(htmlPath).href,
], { stdio: 'ignore' })

console.log(outPath)
