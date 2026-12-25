/**
 * YUKTI '27 — video submissions for the two events that take one.
 *
 * Meltyrag and Riff Rumbles close their first round on a video. A delegate
 * pays, the committee verifies the payment, and only then does the upload box
 * open on their docket. The file is capped at 1 GB and goes straight from the
 * browser to the committee's Drive folder, in 8 MB pieces, through a small Apps
 * Script endpoint that checks the docket before it opens the door.
 *
 * Two things this file deliberately never does:
 *   - it never asks for, builds or shows a Drive link or a Drive file id. The
 *     folder is private to the committee, and a delegate gets a confirmation
 *     line, not a door.
 *   - it never trusts the browser's word for the gate. The endpoint re-reads the
 *     docket with the delegate's own token, and the database checks it again
 *     when the upload is recorded.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

/** The events that take a video, and the folder each lands in. */
export const VIDEO_EVENTS = {
  meltyrag: { id: 'meltyrag', title: 'Meltyrag', short: 'Meltyrag' },
  'riff-rumbles': { id: 'riff-rumbles', title: 'Riff Rumbles', short: 'Riff Rumbles' },
}

export const VIDEO_MAX_BYTES = 1024 * 1024 * 1024 // 1 GB
export const VIDEO_DEADLINE = new Date('2027-01-20T23:59:59+05:30')
export const VIDEO_DEADLINE_LABEL = '20 January 2027, 11:59 PM'

/**
 * The Apps Script web app. Set VITE_VIDEO_UPLOAD_URL to move it; the value here
 * is the deployment that is live for this site.
 */
export const VIDEO_ENDPOINT =
  import.meta.env.VITE_VIDEO_UPLOAD_URL ||
  'https://script.google.com/macros/s/AKfycbyWuMVWhwsmuIY1_ghI0mPNoZazpxL7E0f7k5gWLz2VinJQXM7lzFqgdIn0Vyojdf2dgQ/exec'

const CHUNK = 8 * 1024 * 1024 // 8 MB, a multiple of the 256 KB Drive needs
const REST = `${SUPABASE_URL}/rest/v1`

const authHeaders = (token) => ({
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
  'Content-Type': 'application/json',
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Which of this docket's events take a video, in event order. */
export function videoEventsOn(items) {
  if (!Array.isArray(items)) return []
  const seen = []
  items.forEach((item) => {
    const id = item && item.event_id
    if (id && VIDEO_EVENTS[id] && !seen.includes(id)) seen.push(id)
  })
  return seen
}

export function videoWindowOpen(now = new Date()) {
  return now.getTime() <= VIDEO_DEADLINE.getTime()
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(0)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

/** "9 Jan 2027, 4:12 PM" in the delegate's own time. */
export function formatWhen(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/* ── the endpoint ─────────────────────────────────────────────── */

async function callEndpoint(payload) {
  let res
  try {
    // text/plain on purpose: Apps Script does not answer the preflight that
    // application/json triggers. It always answers 200, so success is ok:true.
    res = await fetch(VIDEO_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    })
  } catch {
    throw new Error('Could not reach the upload service. Check your connection and try again.')
  }
  const body = await res.json().catch(() => null)
  if (!body) throw new Error(`The upload service did not answer properly (HTTP ${res.status}).`)
  if (body.ok !== true) throw new Error(body.error || 'The upload service refused this file.')
  return body
}

/* ── the bytes: browser straight to Drive ─────────────────────── */

function putChunk(url, blob, start, end, total, onLoaded, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url, true)
    xhr.setRequestHeader('Content-Range', `bytes ${start}-${end - 1}/${total}`)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onLoaded(event.loaded)
    }
    xhr.onload = () => {
      let body = null
      try {
        body = JSON.parse(xhr.responseText || 'null')
      } catch {
        body = null
      }
      resolve({ status: xhr.status, body, range: xhr.getResponseHeader('Range') })
    }
    // The last chunk's answer can be lost even though Google has the bytes, so
    // it gets a short leash: ten seconds, then the recovery lookup takes over.
    xhr.timeout = end >= total ? 10000 : 45000
    xhr.ontimeout = () => reject(new Error('The upload stalled.'))
    xhr.onerror = () => reject(new Error('The connection dropped during the upload.'))
    xhr.onabort = () => reject(new Error('Upload cancelled.'))
    if (signal) {
      signal.addEventListener('abort', () => xhr.abort(), { once: true })
    }
    xhr.send(blob)
  })
}

/** Asks Drive how much of this file it already holds, so a retry resumes. */
async function resumeOffset(url, total) {
  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Range': `bytes */${total}` },
    })
    if (res.status === 308) {
      const range = res.headers.get('Range') || ''
      const match = /bytes=0-(\d+)/.exec(range)
      if (match) return Number(match[1]) + 1
      return 0
    }
    return 0
  } catch {
    return 0
  }
}

/**
 * Sends the file in 8 MB pieces, reporting real progress. A dropped chunk is
 * retried three times, and each retry asks Drive where it actually got to, so a
 * flaky phone connection does not mean starting a 1 GB upload again.
 */
export async function uploadToDrive(uploadUrl, file, onProgress, signal) {
  const total = file.size
  let offset = 0

  while (offset < total) {
    const end = Math.min(offset + CHUNK, total)
    const blob = file.slice(offset, end)
    let attempt = 0

    for (;;) {
      if (signal && signal.aborted) throw new Error('Upload cancelled.')
      try {
        const result = await putChunk(uploadUrl, blob, offset, end, total, (loaded) => {
          if (onProgress) onProgress(Math.min(offset + loaded, total), total)
        }, signal)

        if (result.status === 200 || result.status === 201) {
          if (onProgress) onProgress(total, total)
          return result.body
        }
        if (result.status === 308) {
          offset = end
          break
        }
        throw new Error(`Drive answered ${result.status}.`)
      } catch (err) {
        if (signal && signal.aborted) throw new Error('Upload cancelled.')
        attempt += 1
        if (attempt > 3) {
          const done = Math.round((offset / total) * 100)
          throw new Error(
            `The upload stopped at ${done}%. Your file is safe on this phone; ` +
              'check the connection and try again, it picks up where it left off.'
          )
        }
        await sleep(1200 * attempt)
        const next = await resumeOffset(uploadUrl, total)
        if (next > offset) {
          offset = Math.min(next, total)
          break
        }
      }
    }
  }
  throw new Error('The upload finished without Drive confirming the file.')
}

/**
 * The single tester account the committee uses to try an upload whenever it
 * likes. The answer comes from the endpoint, not from the bundle: the script
 * holds the one address and decides.
 */
export async function whoAmI(token) {
  if (!token) return { tester: false, email: '' }
  try {
    const body = await callEndpoint({ kind: 'whoami', token })
    return { tester: body.tester === true, email: body.email || '' }
  } catch {
    return { tester: false, email: '' }
  }
}

/** A tester upload: no docket, no payment check, no deadline, TEST folder only. */
export async function uploadTestVideo({ eventId, file, token, label, onProgress, signal }) {
  if (!file) throw new Error('Choose a video first.')
  if (!token) throw new Error('Sign in again before uploading.')
  if (file.size > VIDEO_MAX_BYTES) {
    throw new Error(`That file is ${formatBytes(file.size)}. The limit is 1 GB.`)
  }
  if (!file.size) throw new Error('That file looks empty.')
  const mime = file.type || 'video/mp4'
  if (!/^video\//i.test(mime)) throw new Error('Send a video file (mp4, mov or webm).')

  const begun = await callEndpoint({
    kind: 'begin',
    token,
    regId: 'TEST',
    eventId,
    label: label || (VIDEO_EVENTS[eventId] ? VIDEO_EVENTS[eventId].title : eventId),
    fileName: file.name,
    size: file.size,
    mime,
  })
  const finished = await settleUpload({
    begun,
    file,
    token,
    regId: 'TEST',
    eventId,
    onProgress,
    signal,
  })
  const fileId = finished.id
  const done = await callEndpoint({ kind: 'done', token, regId: 'TEST', eventId, fileId })
  return { fileName: done.fileName || file.name, size: Number(done.size) || file.size }
}

/**
 * Finishes a session even when the last answer was lost. If the chunk loop
 * cannot confirm the file, the endpoint is asked whether a file of exactly this
 * size is already sitting in the folder under the session's name; a phone that
 * dropped its last response should not have to send 1 GB twice.
 */
async function settleUpload({ begun, file, token, regId, eventId, onProgress, signal }) {
  let finished = null
  let failure = null
  try {
    finished = await uploadToDrive(begun.uploadUrl, file, onProgress, signal)
  } catch (err) {
    failure = err
  }
  if (finished && finished.id) return finished
  const recovered = await callEndpoint({
    kind: 'recover',
    token,
    regId,
    eventId,
    fileName: begun.fileName,
    size: file.size,
  }).catch(() => null)
  if (recovered && recovered.fileId) {
    if (onProgress) onProgress(file.size, file.size)
    return { id: recovered.fileId, name: recovered.fileName, size: recovered.size }
  }
  throw failure || new Error('Drive did not return the finished file.')
}

/* ── the whole flow ───────────────────────────────────────────── */

/**
 * Uploads one video for one docket. onProgress gets (sentBytes, totalBytes).
 * Returns the recorded row (size and date, no ids).
 */
export async function uploadVideo({ regId, eventId, file, token, onProgress, signal }) {
  if (!file) throw new Error('Choose a video first.')
  if (!VIDEO_EVENTS[eventId]) throw new Error('This event does not take a video.')
  if (!token) throw new Error('Sign in again before uploading.')
  if (!videoWindowOpen()) throw new Error(`The video window closed on ${VIDEO_DEADLINE_LABEL}.`)
  if (file.size > VIDEO_MAX_BYTES) {
    throw new Error(`That file is ${formatBytes(file.size)}. The limit is 1 GB.`)
  }
  if (!file.size) throw new Error('That file looks empty.')

  const mime = file.type || 'video/mp4'
  if (!/^video\//i.test(mime)) throw new Error('Send a video file (mp4, mov or webm).')

  const begun = await callEndpoint({
    kind: 'begin',
    token,
    regId,
    eventId,
    fileName: file.name,
    size: file.size,
    mime,
  })

  const finished = await settleUpload({ begun, file, token, regId, eventId, onProgress, signal })

  const fileId = finished.id
  const done = await callEndpoint({
    kind: 'done',
    token,
    regId,
    eventId,
    fileId,
  })

  const res = await fetch(`${REST}/rpc/record_video_submission`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      p_reg_id: regId,
      p_event_id: eventId,
      p_file_name: done.fileName || file.name,
      p_drive_file_id: fileId,
      p_size_bytes: Number(done.size) || file.size,
      p_mime_type: mime,
    }),
  })
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}))
    throw new Error(detail.message || 'The video is in Drive but the site could not record it. Tell the committee.')
  }
  return res.json()
}

/* ── reading back ─────────────────────────────────────────────── */

/** The caller's own uploads: size and date only, never a file id or a link. */
export async function fetchMyVideos(token) {
  if (!token) return []
  const res = await fetch(`${REST}/rpc/my_video_submissions`, {
    method: 'POST',
    headers: authHeaders(token),
    body: '{}',
  })
  if (!res.ok) return []
  const rows = await res.json().catch(() => [])
  return Array.isArray(rows) ? rows : []
}

/** The committee's view: every recorded upload, with the file id for Drive. */
export async function fetchVideoSubmissions(token) {
  const res = await fetch(
    `${REST}/video_submissions?select=reg_id,event_id,team_name,file_name,drive_file_id,size_bytes,uploaded_at,uploaded_by_email,replaced_count&order=uploaded_at.desc`,
    { headers: authHeaders(token) }
  )
  if (!res.ok) return []
  const rows = await res.json().catch(() => [])
  return Array.isArray(rows) ? rows : []
}

/** The console's Drive link. Committee only: delegates never get one. */
export function driveLinkFor(fileId) {
  return fileId ? `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view` : ''
}
