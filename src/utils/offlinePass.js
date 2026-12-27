/**
 * YUKTI '27 — the pass, kept on the device.
 *
 * The gate reads a pass from the registry, never from this file. What is
 * kept here is only the picture of the pass: the delegate can open it in a
 * hall with no signal and show it at the desk. Every copy says when it was
 * saved, so nobody mistakes an old pass for a live one.
 */
const KEY = 'yukti_offline_pass'

const codeOf = (pass) => String((pass && (pass.code || pass.regId || pass.reg_id)) || '')

/** Save the pass as it was drawn, with the minute it was saved. */
export function savePassSnapshot(pass) {
  if (!pass || !codeOf(pass)) return null
  const snapshot = { data: pass, savedAt: new Date().toISOString() }
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot))
    return snapshot
  } catch {
    return null
  }
}

/** The saved copy, only when it is the pass that was asked for. */
export function readPassSnapshot(code) {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || !parsed.data) return null
    if (code && codeOf(parsed.data).toLowerCase() !== String(code).toLowerCase()) return null
    return parsed
  } catch {
    return null
  }
}

export function clearPassSnapshot() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* private mode: nothing was stored */
  }
}

/** "27 Dec, 5:40 pm" in the reader's own clock. */
export function savedLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = d.getDate()
  const month = d.toLocaleString('en-GB', { month: 'short' })
  let hour = d.getHours()
  const minute = String(d.getMinutes()).padStart(2, '0')
  const suffix = hour >= 12 ? 'pm' : 'am'
  hour = hour % 12 || 12
  return `${day} ${month}, ${hour}:${minute} ${suffix}`
}

/** The line under the pass. Says exactly what this copy is and is not. */
export function offlineNote(iso, offline) {
  const when = savedLabel(iso)
  if (offline) {
    return `Showing the copy saved on this device${when ? ` at ${when}` : ''}. The desk scans the code to let you in, so this copy only shows, it does not admit.`
  }
  return when ? `A copy of this pass was saved on this device at ${when}, so it opens with no signal.` : ''
}
