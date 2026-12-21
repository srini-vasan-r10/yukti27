/**
 * YUKTI '27 — a real Code 128B barcode.
 *
 * The pass carries a barcode a scanner can actually read: Code 128 subset B,
 * the pass code as the payload, a modulo-103 check symbol and the stop
 * pattern. Bars come back as widths in modules so the caller can draw them as
 * plain elements (which survive the PDF capture) at any scale.
 */

// bar/space widths per symbol value, six digits each; the stop symbol is seven
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
]

const START_B = 104
const STOP = 106

/** The symbol values Code 128B uses for a string, with the check symbol. */
export function code128Symbols(value) {
  const text = String(value || '')
  const values = [START_B]
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    if (code < 32 || code > 126) throw new Error('Code 128B cannot encode this character')
    values.push(code - 32)
  }
  let sum = values[0]
  for (let i = 1; i < values.length; i += 1) sum += values[i] * i
  values.push(sum % 103)
  values.push(STOP)
  return values
}

/** Bars and spaces, left to right, as { width, bar }; the first is a bar. */
export function code128Bars(value) {
  const out = []
  for (const symbol of code128Symbols(value)) {
    const pattern = PATTERNS[symbol]
    if (!pattern) throw new Error(`no pattern for symbol ${symbol}`)
    for (let i = 0; i < pattern.length; i += 1) {
      out.push({ width: Number(pattern[i]), bar: i % 2 === 0 })
    }
  }
  return out
}

/** Total width in modules, for choosing a module size. */
export const code128Modules = (value) => code128Bars(value).reduce((n, b) => n + b.width, 0)
