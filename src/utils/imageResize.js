/**
 * YUKTI — a picture from a phone camera, made small enough for the site.
 *
 * A sponsor sends a logo or a photo straight from their phone: 3–8 MB, 4000 px
 * wide. The page only ever draws it at a few hundred pixels, so the upload is
 * shrunk here, in the browser, before it leaves the phone. The original is not
 * kept: the committee never needs the 8 MB version, and the site-assets bucket
 * has a size limit of its own.
 *
 * A file that is not a picture, or is absurdly large, is refused right here with
 * a sentence the person can act on, instead of failing later at the server.
 */

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024

function humanSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('That file could not be read as a picture. Try a PNG, JPG or WebP image.'))
    }
    img.src = url
  })
}

/**
 * Returns a File that is safe to upload.
 *
 * @param {File} file        what the person picked
 * @param {object} options   maxEdge: longest side in pixels, quality: 0..1
 * @returns {Promise<{file: File, note: string}>}
 */
export async function shrinkImageForWeb(file, { maxEdge = 900, quality = 0.85 } = {}) {
  if (!file) throw new Error('Choose a picture first.')

  const type = String(file.type || '').toLowerCase()
  const name = file.name || 'picture'

  if (!type.startsWith('image/')) {
    throw new Error(`${name} is not a picture. Use a PNG, JPG, WebP or GIF image.`)
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`${name} is ${humanSize(file.size)}, which is too large. Keep it under ${humanSize(MAX_UPLOAD_BYTES)}.`)
  }
  // An animated GIF loses its animation through a canvas, so it goes up as it is
  // once it is small enough to be harmless.
  if (type === 'image/gif') {
    if (file.size <= 2 * 1024 * 1024) return { file, note: `Animated GIF kept as it is (${humanSize(file.size)}).` }
    throw new Error(`${name} is a ${humanSize(file.size)} GIF. Save it as a JPG or PNG and try again.`)
  }
  if (!ACCEPTED_TYPES.includes(type)) {
    throw new Error(`${name} is a ${type.replace('image/', '').toUpperCase()} file, which browsers cannot shrink. Use a PNG, JPG or WebP image.`)
  }

  const img = await loadImage(file)
  const longest = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height)
  const scale = longest > maxEdge ? maxEdge / longest : 1
  const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale))
  const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser could not prepare the picture. Try another browser.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, width, height)

  const blob = await new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/webp', quality)
  }).then((b) => b || new Promise((resolve) => canvas.toBlob((x) => resolve(x), 'image/jpeg', quality)))

  if (!blob) throw new Error('The picture could not be compressed. Try a JPG or PNG.')

  // A small PNG that is already lighter than the re-encode stays as it is.
  if (blob.size >= file.size && scale === 1) {
    return { file, note: `Kept as it is (${humanSize(file.size)}).` }
  }

  const base = name.replace(/\.[^.]+$/, '') || 'picture'
  const out = new File([blob], `${base}.webp`, { type: blob.type || 'image/webp' })
  return {
    file: out,
    note: `${width}\u00d7${height}, ${humanSize(file.size)} \u2192 ${humanSize(out.size)}.`,
  }
}
