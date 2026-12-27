/**
 * A very small PDF writer for the YUKTI receipt.
 *
 * No dependencies: base-14 Helvetica, one A4 page, absolute positioning in
 * points with the origin at the bottom left. Everything is written by hand
 * so the same file runs inside the edge function (Deno) and in the local
 * check script (node), which is how the receipt is verified before deploy.
 *
 * Text is encoded as WinAnsi, so the rupee sign is written "Rs." on purpose:
 * the base-14 fonts have no glyph for U+20B9 and would print a black box.
 */

type Font = 'regular' | 'bold'
type RGB = [number, number, number]

const PAGE_W = 595.28
const PAGE_H = 841.89

const INK: RGB = [0.122, 0.055, 0.173]
const MUTED: RGB = [0.42, 0.42, 0.45]
const GOLD: RGB = [0.773, 0.608, 0.235]
const RULE: RGB = [0.85, 0.85, 0.87]

const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
const num = (n: number) => (Math.round(n * 100) / 100).toString()

/** Rough Helvetica advance widths, enough to right-align and truncate. */
const WIDTHS: Record<string, number> = {
  ' ': 278, '!': 278, '"': 355, '#': 556, $: 556, '%': 889, '&': 667, "'": 191, '(': 333, ')': 333,
  '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
}
function charWidth(ch: string) {
  if (WIDTHS[ch] !== undefined) return WIDTHS[ch]
  const c = ch.charCodeAt(0)
  if (c >= 48 && c <= 57) return 556
  if (ch >= 'A' && ch <= 'Z') return 667
  if (ch >= 'a' && ch <= 'z') return 500
  return 556
}
export function textWidth(text: string, size: number) {
  let w = 0
  for (const ch of text) w += charWidth(ch)
  return (w / 1000) * size
}

export class Pdf {
  private ops: string[] = []

  private color(c: RGB) {
    this.ops.push(`${num(c[0])} ${num(c[1])} ${num(c[2])} rg`)
  }

  rect(x: number, y: number, w: number, h: number, c: RGB) {
    this.color(c)
    this.ops.push(`${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`)
  }

  line(x1: number, y1: number, x2: number, y2: number, c: RGB, weight = 0.7) {
    this.color(c)
    this.ops.push(`${num(weight)} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`)
  }

  text(str: string, x: number, y: number, size: number, opts: { font?: Font; color?: RGB } = {}) {
    const font = opts.font === 'bold' ? '/F2' : '/F1'
    this.color(opts.color || INK)
    this.ops.push(`BT ${font} ${num(size)} Tf ${num(x)} ${num(y)} Td (${escape(str)}) Tj ET`)
  }

  textRight(str: string, right: number, y: number, size: number, opts: { font?: Font; color?: RGB } = {}) {
    this.text(str, right - textWidth(str, size), y, size, opts)
  }

  textCenter(str: string, center: number, y: number, size: number, opts: { font?: Font; color?: RGB } = {}) {
    this.text(str, center - textWidth(str, size) / 2, y, size, opts)
  }

  /** Cut a string to fit a width, with an ellipsis when it had to be cut. */
  fit(str: string, width: number, size: number) {
    if (textWidth(str, size) <= width) return str
    let out = str
    while (out.length > 1 && textWidth(out + '...', size) > width) out = out.slice(0, -1)
    return out + '...'
  }

  build(): Uint8Array {
    const content = this.ops.join('\n')
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ]

    let out = '%PDF-1.4\n'
    const offsets: number[] = []
    objects.forEach((body, i) => {
      offsets.push(out.length)
      out += `${i + 1} 0 obj\n${body}\nendobj\n`
    })
    const xref = out.length
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`

    const bytes = new Uint8Array(out.length)
    for (let i = 0; i < out.length; i += 1) bytes[i] = out.charCodeAt(i) & 0xff
    return bytes
  }
}

export { PAGE_W, PAGE_H, INK, MUTED, GOLD, RULE }
