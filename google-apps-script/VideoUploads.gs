// ====================================================================
// YUKTI '27 — VIDEO SUBMISSIONS (Apps Script web app)
// ====================================================================
// Meltyrag and Riff Rumbles take a video for their online round. A delegate
// pays, the committee verifies the payment, and only then does the upload box
// open in their profile. The file goes straight from the delegate's browser to
// the committee's Drive folder: this script only opens the door and checks who
// is walking through it.
//
// Why it is built this way: a 1 GB file cannot pass through Vercel (4.5 MB per
// request) or Supabase free (1 GB of storage for the whole project). Drive has
// the room, and a resumable upload session lets the browser send the file to
// Google directly, in chunks, with the progress bar the delegate needs.
//
// SETUP (once):
//   1. script.google.com -> New project -> paste this file into Code.gs.
//   2. Deploy -> New deployment -> Web app.
//      Execute as: Me.  Who has access: Anyone.
//   3. Authorise it (Drive access). Copy the /exec URL into the site as
//      VITE_VIDEO_UPLOAD_URL (or the VIDEO_UPLOAD_URL constant in
//      src/utils/videoUploadService.js).
//
// Requests (POST, text/plain so the browser sends no preflight):
//   { kind: 'ping' }
//   { kind: 'begin', token, regId, eventId, fileName, size, mime }
//   { kind: 'done',  token, regId, eventId, fileId }
// `token` is the delegate's own Supabase access token. Every request re-reads
// the docket through Supabase with that token, so row level security decides
// what this script can see: a delegate can only ever open an upload for a
// reference that is on their own account.
// ====================================================================

var SUPABASE_URL = 'https://ospfuodcoyybtdgxbhar.supabase.co'
var SUPABASE_ANON = 'sb_publishable_KF0zIbYkB84MTZULmQZOSA_1o4Ew3fg'

// The folder the committee gave for this: "YUKTI video submissions".
var ROOT_FOLDER_ID = '1GlzzGgleetYlJkNVVJAHc2vQtIjwi0oa'

// One folder per event, inside the root folder above.
var EVENT_FOLDERS = {
  meltyrag: 'Meltyrag',
  'riff-rumbles': 'Riff Rumbles',
}

var MAX_BYTES = 1024 * 1024 * 1024 // 1 GB

// One tester account, named by us and given to the committee. It may open an
// upload at any time, whatever the payment state or the deadline, and its files
// land in the TEST subfolder so real submissions stay clean. Nothing in the site
// can add an address here: the list lives only in this script.
var TESTER_EMAILS = ['tester@yuktitsm.com']
var TEST_FOLDER = 'TEST'
var DEADLINE_ISO = '2027-01-20T23:59:59+05:30'
var VERIFIED_STATUS = 'Payment Verified & Confirmed'
var VERSION = 'video-1'

function doGet() {
  return asJson({ ok: true, service: 'yukti-video-uploads', version: VERSION, deadline: DEADLINE_ISO })
}

function doPost(e) {
  var body = {}
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}')
  } catch (err) {
    return asJson({ ok: false, error: 'Could not read the request.' })
  }
  try {
    if (body.kind === 'ping') return asJson({ ok: true, version: VERSION, deadline: DEADLINE_ISO })
    if (body.kind === 'whoami') return whoAmI(body)
    if (body.kind === 'begin') return beginUpload(body)
    if (body.kind === 'done') return finishUpload(body)
    if (body.kind === 'recover') return recoverUpload(body)
    if (body.kind === 'cleanup') {
      // Only the tester account can empty the TEST folder, and it only ever
      // touches that folder. Nothing a delegate can reach comes near this.
      var who = supabaseUser(body.token)
      if (!isTester(who.email)) return asJson({ ok: false, error: 'not_allowed' })
      return asJson({ ok: true, trashed: cleanupTestFiles() })
    }
    return asJson({ ok: false, error: 'Unknown request.' })
  } catch (err) {
    return asJson({ ok: false, error: String((err && err.message) || err) })
  }
}

function asJson(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

/* ── who is asking ────────────────────────────────────────────── */

function supabaseUser(token) {
  var res = UrlFetchApp.fetch(SUPABASE_URL + '/auth/v1/user', {
    method: 'get',
    headers: { apikey: SUPABASE_ANON, Authorization: 'Bearer ' + token },
    muteHttpExceptions: true,
  })
  if (res.getResponseCode() !== 200) throw new Error('Sign in to the site again, then retry.')
  return JSON.parse(res.getContentText() || '{}')
}

function isTester(email) {
  var needle = String(email || '').toLowerCase()
  for (var i = 0; i < TESTER_EMAILS.length; i++) {
    if (String(TESTER_EMAILS[i]).toLowerCase() === needle) return true
  }
  return false
}

function whoAmI(body) {
  if (!body.token) return asJson({ ok: false, error: 'Sign in first.' })
  var user = supabaseUser(body.token)
  return asJson({ ok: true, email: user.email || '', tester: isTester(user.email) })
}

/* ── the gate ─────────────────────────────────────────────────── */

function supabaseRows(path, token) {
  var res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: 'get',
    headers: { apikey: SUPABASE_ANON, Authorization: 'Bearer ' + token },
    muteHttpExceptions: true,
  })
  var code = res.getResponseCode()
  if (code === 401 || code === 403) throw new Error('Sign in to the site again, then retry the upload.')
  if (code !== 200) throw new Error('Could not check your reference just now (HTTP ' + code + ').')
  var rows = JSON.parse(res.getContentText() || '[]')
  return Array.isArray(rows) ? rows : []
}

/**
 * The delegate's own docket, and whether it may upload for this event. Every
 * refusal here is a sentence the delegate can act on.
 */
function checkDocket(token, regId, eventId) {
  if (!token) throw new Error('Sign in to the site again, then retry the upload.')
  if (!regId) throw new Error('No reference number came with the upload.')
  if (!EVENT_FOLDERS[eventId]) throw new Error('This event does not take a video.')
  if (new Date().getTime() > new Date(DEADLINE_ISO).getTime()) {
    throw new Error('The video window closed on 20 January.')
  }

  var rows = supabaseRows(
    'registrations?select=reg_id,status,team_name,lead_name,email&reg_id=eq.' + encodeURIComponent(regId),
    token
  )
  if (!rows.length) throw new Error('That reference is not on your account.')
  var row = rows[0]
  if (String(row.status || '') !== VERIFIED_STATUS) {
    throw new Error('The committee has not approved this payment yet.')
  }

  var items = supabaseRows(
    'registration_items?select=event_id&reg_id=eq.' + encodeURIComponent(regId),
    token
  )
  var has = false
  for (var i = 0; i < items.length; i++) {
    if (items[i].event_id === eventId) has = true
  }
  if (!has) throw new Error('That event is not on this reference.')

  return row
}

/* ── Drive ────────────────────────────────────────────────────── */

function testFolder() {
  var root = DriveApp.getFolderById(ROOT_FOLDER_ID)
  var found = root.getFoldersByName(TEST_FOLDER)
  if (found.hasNext()) return found.next()
  return root.createFolder(TEST_FOLDER)
}

function folderFor(eventId) {
  var root = DriveApp.getFolderById(ROOT_FOLDER_ID)
  var name = EVENT_FOLDERS[eventId]
  var found = root.getFoldersByName(name)
  if (found.hasNext()) return found.next()
  return root.createFolder(name)
}

function clean(value) {
  return String(value == null ? '' : value)
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110)
}

function extensionOf(fileName) {
  var name = String(fileName || '')
  var dot = name.lastIndexOf('.')
  if (dot < 0) return '.mp4'
  var ext = name.slice(dot).toLowerCase()
  if (!/^\.[a-z0-9]{2,5}$/.test(ext)) return '.mp4'
  return ext
}

/**
 * Opens a resumable upload session in the event's folder and hands its URL to
 * the browser. Nothing is uploaded here: the browser sends the bytes to Google
 * in 8 MB pieces, which is what keeps a 1 GB file off this script's shoulders.
 */
function beginUpload(body) {
  var user = supabaseUser(body.token)
  var tester = isTester(user.email)
  var reg = tester ? { team_name: '', lead_name: 'tester' } : checkDocket(body.token, body.regId, body.eventId)
  var size = Number(body.size || 0)
  if (!(size > 0)) throw new Error('That file looks empty.')
  if (size > MAX_BYTES) throw new Error('The file is larger than 1 GB.')

  var team = tester
    ? 'TEST ' + clean(body.label || body.eventId || 'video')
    : clean(reg.team_name || reg.lead_name || 'Team') || 'Team'
  var ref = tester ? String(new Date().getTime()) : clean(body.regId)
  var name = team + '_' + ref + extensionOf(body.fileName)
  var folder = tester ? testFolder() : folderFor(body.eventId)
  var mime = String(body.mime || 'video/mp4')

  var res = UrlFetchApp.fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,size',
    {
      method: 'post',
      contentType: 'application/json; charset=UTF-8',
      headers: {
        Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
        'X-Upload-Content-Type': mime,
        'X-Upload-Content-Length': String(size),
      },
      payload: JSON.stringify({ name: name, parents: [folder.getId()], mimeType: mime }),
      followRedirects: false,
      muteHttpExceptions: true,
    }
  )

  var code = res.getResponseCode()
  var headers = res.getAllHeaders()
  var location = headers.Location || headers.location
  if (Array.isArray(location)) location = location[0]
  if (code !== 200 || !location) {
    throw new Error('Drive did not open an upload (HTTP ' + code + '). Try again in a minute.')
  }

  return asJson({
    ok: true,
    uploadUrl: String(location),
    fileName: name,
    folder: EVENT_FOLDERS[body.eventId],
  })
}

/**
 * The browser lost track of a session that may have finished anyway (a dropped
 * final response, a phone that slept). This looks for the finished file by the
 * name the session was opened with, and only accepts it when the size matches.
 */
function recoverUpload(body) {
  var user = supabaseUser(body.token)
  var tester = isTester(user.email)
  if (!tester) checkDocket(body.token, body.regId, body.eventId)
  var folder = tester ? testFolder() : folderFor(body.eventId)
  var name = String(body.fileName || '')
  var size = Number(body.size || 0)
  if (!name) return asJson({ ok: false, error: 'no_file' })
  var files = folder.getFilesByName(name)
  var found = null
  while (files.hasNext()) {
    var candidate = files.next()
    if (!size || candidate.getSize() === size) found = candidate
  }
  if (!found) return asJson({ ok: false, error: 'no_file' })
  return asJson({ ok: true, fileId: found.getId(), fileName: found.getName(), size: found.getSize() })
}

/**
 * Called once the browser's last chunk lands. Confirms the file really is in
 * the event folder, then trashes any earlier copy of the same team's video so
 * a replacement leaves one file, not two.
 */
function finishUpload(body) {
  var user = supabaseUser(body.token)
  var tester = isTester(user.email)
  var reg = tester ? { team_name: '', lead_name: 'tester' } : checkDocket(body.token, body.regId, body.eventId)
  var fileId = String(body.fileId || '')
  if (!fileId) throw new Error('Drive did not return the finished file.')

  var file
  try {
    file = DriveApp.getFileById(fileId)
  } catch (err) {
    throw new Error('That upload did not land in Drive. Try again.')
  }

  var folder = tester ? testFolder() : folderFor(body.eventId)
  var inFolder = false
  var parents = file.getParents()
  while (parents.hasNext()) {
    if (parents.next().getId() === folder.getId()) inFolder = true
  }
  if (!inFolder) throw new Error('That file is not in the submissions folder.')

  var name = file.getName()
  var dupes = folder.getFilesByName(name)
  while (dupes.hasNext()) {
    var other = dupes.next()
    if (other.getId() !== file.getId()) {
      try {
        other.setTrashed(true)
      } catch (err) {
        // a trashed copy that refuses to go is not worth failing the upload
      }
    }
  }

  // No Drive link and no folder path in this response: the delegate's browser
  // never learns where the committee keeps its files. The console builds its
  // own link from the file id in the database.
  return asJson({
    ok: true,
    fileId: file.getId(),
    fileName: name,
    size: file.getSize(),
    team: reg.team_name || reg.lead_name || '',
  })
}


/**
 * Housekeeping, run by hand from the editor: empties the TEST folder so the
 * committee's test uploads never pile up. Nothing else calls this.
 */
function cleanupTestFiles() {
  var folder = testFolder()
  var files = folder.getFiles()
  var n = 0
  while (files.hasNext()) {
    files.next().setTrashed(true)
    n++
  }
  return n
}
