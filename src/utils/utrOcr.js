/**
 * YUKTI '27 — reading the UTR out of a payment screenshot.
 *
 * The note a delegate's UPI app puts on the payment cannot be relied on
 * (PhonePe drops it on a merchant QR, Google Pay does too), so the UTR the
 * delegate sends back is the key the committee matches a credit on. Typing
 * twelve digits off a screenshot is where a wrong digit gets in, so the
 * screenshot is read here, in the delegate's own browser, and the number is
 * offered back to them to check.
 *
 * Nothing here decides anything. The field stays editable, and a committee
 * member still opens the screenshot and verifies the payment by hand. When the
 * read is not sure of itself the field is left alone and the delegate is told
 * to type the number.
 *
 * The engine is Tesseract compiled to WebAssembly, served from this site under
 * /ocr (public/ocr). No server, no per-page cost, and the delegate's screenshot
 * never leaves their phone to be read.
 */

/** The engine's own files, shipped with the site rather than fetched from a CDN. */
const ASSET_BASE = '/ocr'

/** A read that has not finished by now is not worth waiting for: the field is optional to fill. */
const READ_TIMEOUT_MS = 20000

/**
 * The first read of the session also fetches the engine (about 6 MB) and starts
 * it. That is a download, not a hung read, so it gets its own longer allowance.
 */
const START_TIMEOUT_MS = 45000

/** Screenshots are tall; past this the engine only gets slower. */
const MAX_SIDE = 2400

let workerPromise = null

/** One read at a time: the worker takes one job, and a queued one is never lost. */
let queue = Promise.resolve()

/* ── the engine ─────────────────────────────────────────────── */

async function startWorker() {
  const { createWorker } = await import('tesseract.js')
  // 1 = LSTM only. The engine picks the SIMD build when the browser has it and
  // the plain one when it does not; both are in public/ocr.
  return createWorker('eng', 1, {
    workerPath: `${ASSET_BASE}/worker.min.js`,
    corePath: ASSET_BASE,
    langPath: ASSET_BASE,
    gzip: true,
    logger: () => {},
    errorHandler: () => {},
  })
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = startWorker().catch((err) => {
      workerPromise = null
      throw err
    })
  }
  return workerPromise
}

/** A worker that hung or died is thrown away, so the next screenshot gets a fresh one. */
async function dropWorker() {
  const pending = workerPromise
  workerPromise = null
  if (!pending) return
  try {
    const w = await pending
    await w.terminate()
  } catch {
    /* already gone */
  }
}

function withTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('ocr timeout')), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/* ── the picture ────────────────────────────────────────────── */

/** The formats the delegate can send that the engine can read. */
export function canReadUtr(file) {
  const type = String((file && file.type) || '')
  return type === 'image/png' || type === 'image/jpeg' || type === 'image/webp'
}

/**
 * A desktop screenshot can be 3840 px wide, which costs seconds for no gain.
 * A phone screenshot is left exactly as it is: shrinking it would cost digits.
 */
async function prepare(file) {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return file
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return file
  }
  const longest = Math.max(bitmap.width, bitmap.height)
  if (longest <= MAX_SIDE) {
    if (bitmap.close) bitmap.close()
    return file
  }
  const scale = MAX_SIDE / longest
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  if (bitmap.close) bitmap.close()
  return canvas
}

/* ── the number ─────────────────────────────────────────────── */

/** Longest first, so "upi transaction id" wins over "transaction id". */
const LABELS = [
  'upi transaction id',
  'upi transaction reference',
  'upi transaction no',
  'upi txn id',
  'upi reference no',
  'upi reference',
  'upi ref no',
  'upi ref',
  'transaction reference',
  'transaction id',
  'transaction no',
  'txn reference',
  'txn id',
  'bank reference',
  'reference number',
  'reference no',
  'ref number',
  'ref no',
  'rrn',
  'utr',
]

/** Digits an OCR pass can mistake for a letter, and the letter it meant. */
const CONFUSABLE = {
  O: '0', o: '0', Q: '0', D: '0',
  I: '1', l: '1', '|': '1',
  S: '5', s: '5', B: '8',
}

/** Words that mean a twelve-digit run is something other than a UTR. */
const NOT_A_UTR = ['a/c', 'account', 'card', 'mobile', 'phone', 'order', 'invoice', 'customer id', 'gst']

/**
 * A letter the engine read where a digit sat, between two digits, is a digit.
 * Only between digits: "Order" keeps its O, "4l72" becomes 4172.
 */
function repairDigits(line) {
  return String(line || '').replace(/(?<=\d)[OoQDIlSsB|](?=\d)/g, (ch) => CONFUSABLE[ch])
}

/**
 * Every twelve-digit number on a line, in the order it appears.
 *
 * Read one line at a time and take the whole run between digits: a longer run
 * (an order id, a masked card) is not a UTR, and a twelve-digit slice of it
 * would be a wrong number, so a run that is not exactly twelve is dropped
 * rather than trimmed.
 */
function twelves(text) {
  const out = []
  for (const line of String(text || '').split(/\r?\n/)) {
    const runs = repairDigits(line).match(/\d[\d -]{9,40}\d/g) || []
    for (const run of runs) {
      const value = run.replace(/[ -]/g, '')
      if (/^\d{12}$/.test(value) && !/^(\d)\1{11}$/.test(value)) out.push(value)
    }
  }
  return out
}

const looksLikeSomethingElse = (line) => {
  const lower = String(line || '').toLowerCase()
  return NOT_A_UTR.some((word) => lower.includes(word))
}

/**
 * The UTR in a block of text read off a payment screenshot.
 *
 * Returns { value, confidence, label }. confidence is 'label' when a word like
 * UTR, RRN or "UPI transaction ID" sat next to the number, 'single' when the
 * screenshot held exactly one twelve-digit number and nothing else that looked
 * like one, and 'none' when it is not worth offering a number at all.
 */
export function extractUtr(rawText) {
  const text = String(rawText || '').replace(/\u00a0/g, ' ')
  const lines = text.split(/\r?\n/)

  const labelled = []
  lines.forEach((line, index) => {
    const lower = line.toLowerCase()
    const label = LABELS.find((word) => lower.includes(word))
    if (!label) return
    // The number is usually on the same line as the word, sometimes on the next.
    const window = `${line}\n${lines[index + 1] || ''}`
    for (const value of twelves(window)) {
      labelled.push({ value, label })
    }
  })

  if (labelled.length) {
    const counts = new Map()
    labelled.forEach(({ value }) => counts.set(value, (counts.get(value) || 0) + 1))
    const best = labelled[0].value
    const repeated = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    // Two labels naming the same number is the strongest signal there is.
    const value = repeated[1] > 1 ? repeated[0] : best
    return { value, confidence: 'label', label: labelled.find((hit) => hit.value === value).label }
  }

  const loose = twelves(text)
  const distinct = [...new Set(loose)]
  if (distinct.length === 1) {
    const value = distinct[0]
    const line = lines.find((candidate) => candidate.replace(/[\s-]/g, '').includes(value)) || ''
    if (!looksLikeSomethingElse(line)) return { value, confidence: 'single', label: '' }
  }
  return { value: '', confidence: 'none', label: '' }
}

/* ── the read ───────────────────────────────────────────────── */

/**
 * Read the screenshot and return what extractUtr found.
 *
 * Rejects on a timeout or an engine failure; the caller treats any rejection
 * as "no number", and the delegate types the UTR as they do today.
 */
export async function readUtrFromImage(file, { timeoutMs = READ_TIMEOUT_MS, startTimeoutMs = START_TIMEOUT_MS } = {}) {
  const run = queue.then(async () => {
    const image = await prepare(file)
    try {
      const w = await withTimeout(getWorker(), startTimeoutMs)
      const result = await withTimeout(w.recognize(image), timeoutMs)
      return extractUtr(result && result.data ? result.data.text : '')
    } catch (err) {
      await dropWorker()
      throw err
    }
  })
  // The chain keeps going even when one read fails, so the next screenshot is read.
  queue = run.catch(() => {})
  return run
}
