import React, { useEffect, useRef, useState } from 'react'
import {
  VIDEO_EVENTS,
  VIDEO_MAX_BYTES,
  VIDEO_DEADLINE_LABEL,
  formatBytes,
  formatWhen,
  uploadVideo,
  uploadTestVideo,
  videoWindowOpen,
} from '../utils/videoUploadService'

/**
 * The video box on a delegate's docket.
 *
 * It is closed until the committee has approved the payment, because that is
 * the order the committee asked for: pay, get approved, then send the video.
 * Once open it takes one file up to 1 GB, shows real progress as the pieces go
 * to Drive, and lets the team replace it until the deadline.
 *
 * Nothing here ever shows a Drive link or a file id. The delegate gets a line
 * that says the committee has it.
 */
export default function VideoUploadCard({ regId, eventId, token, existing, lockedReason, onUploaded, tester = false }) {
  const event = VIDEO_EVENTS[eventId]
  const inputRef = useRef(null)
  const abortRef = useRef(null)
  const [picked, setPicked] = useState(null)
  const [progress, setProgress] = useState(null) // { sent, total }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [replace, setReplace] = useState(false)
  const open = tester ? true : videoWindowOpen()
  const locked = tester ? false : Boolean(lockedReason)

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort()
    }
  }, [])

  if (!event) return null

  const uploaded = existing && existing.uploaded_at

  const choose = (event_) => {
    setError('')
    setNotice('')
    const file = event_.target.files && event_.target.files[0]
    if (!file) return
    if (file.size > VIDEO_MAX_BYTES) {
      setError(`That file is ${formatBytes(file.size)}. The limit is 1 GB.`)
      setPicked(null)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    if (!/^video\//i.test(file.type || '')) {
      setError('Send a video file (mp4, mov or webm).')
      setPicked(null)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setPicked(file)
  }

  const start = async () => {
    if (!picked || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    setProgress({ sent: 0, total: picked.size })
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    abortRef.current = controller
    try {
      const row = tester
        ? await uploadTestVideo({
            eventId,
            file: picked,
            token,
            label: event.title,
            signal: controller ? controller.signal : undefined,
            onProgress: (sent, total) => setProgress({ sent, total }),
          })
        : await uploadVideo({
            regId,
            eventId,
            file: picked,
            token,
            signal: controller ? controller.signal : undefined,
            onProgress: (sent, total) => setProgress({ sent, total }),
          })
      setNotice(
        tester
          ? 'Sent to the TEST folder in the committee Drive. Nothing was recorded against a docket.'
          : 'Sent. The committee can see it now.'
      )
      setPicked(null)
      setReplace(false)
      if (inputRef.current) inputRef.current.value = ''
      if (onUploaded) onUploaded(row)
    } catch (err) {
      setError(err.message || 'The upload did not finish.')
    } finally {
      setBusy(false)
      setProgress(null)
      abortRef.current = null
    }
  }

  const cancel = () => {
    if (abortRef.current) abortRef.current.abort()
  }

  const percent = progress && progress.total ? Math.min(100, Math.round((progress.sent / progress.total) * 100)) : 0

  const shell = {
    marginTop: '12px',
    border: '1px solid rgba(197,155,60,0.28)',
    borderRadius: '12px',
    padding: '14px 16px',
    background: 'rgba(197,155,60,0.06)',
  }

  const heading = {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  }

  const tag = (text, tone) => (
    <span
      style={{
        fontFamily: "'JetBrains Mono',monospace",
        fontSize: '0.6rem',
        letterSpacing: '0.12em',
        textTransform: 'uppercase',
        padding: '3px 8px',
        borderRadius: '999px',
        border: '1px solid',
        borderColor: tone === 'done' ? 'rgba(120,220,150,0.5)' : tone === 'locked' ? 'rgba(160,150,175,0.4)' : 'rgba(245,215,127,0.55)',
        color: tone === 'done' ? '#9be3a8' : tone === 'locked' ? '#a99fba' : '#F5D77F',
      }}
    >
      {text}
    </span>
  )

  return (
    <div style={shell}>
      <div style={heading}>
        <div>
          <span className="mono gold" style={{ fontSize: '0.62rem', letterSpacing: '0.14em' }}>
            ROUND 1 VIDEO
          </span>
          <div style={{ color: '#f8fafc', fontSize: '0.92rem', marginTop: '2px' }}>
            {event.title}
          </div>
        </div>
        {tester ? tag('Tester', 'open') : locked ? tag('Waiting for verification', 'locked') : uploaded ? tag('Received', 'done') : tag('Open', 'open')}
      </div>

      {locked && (
        <p style={{ color: '#cbb9a0', fontSize: '0.82rem', margin: '10px 0 0' }}>
          {lockedReason}
        </p>
      )}

      {!locked && !open && !uploaded && (
        <p style={{ color: '#cbb9a0', fontSize: '0.82rem', margin: '10px 0 0' }}>
          The video window closed on {VIDEO_DEADLINE_LABEL}.
        </p>
      )}

      {tester && (
        <p style={{ color: '#cbb9a0', fontSize: '0.82rem', margin: '10px 0 0' }}>
          Tester account: this box is always open, ignores the deadline, and files go to the
          TEST folder in the committee&apos;s Drive. No docket is touched.
        </p>
      )}

      {!locked && open && (
        <>
          {uploaded && !replace && (
            <div style={{ marginTop: '10px' }}>
              <p style={{ color: '#9be3a8', fontSize: '0.84rem', margin: '0 0 4px' }}>
                Received by the committee.
              </p>
              <p style={{ color: '#cbd5e1', fontSize: '0.78rem', margin: 0 }}>
                {formatBytes(existing.size_bytes)}
                {existing.uploaded_at ? ` · sent ${formatWhen(existing.uploaded_at)}` : ''}
                {existing.replaced_count > 0 ? ' · replaced once since' : ''}
              </p>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '10px', alignItems: 'center' }}>
                <button type="button" className="btn ghost" onClick={() => { setReplace(true); setNotice(''); setError('') }}>
                  Replace the video
                </button>
                <span style={{ color: '#94a3b8', fontSize: '0.74rem' }}>
                  You can replace it until {VIDEO_DEADLINE_LABEL}.
                </span>
              </div>
            </div>
          )}

          {(!uploaded || replace) && (
            <div style={{ marginTop: '10px' }}>
              <p style={{ color: '#cbd5e1', fontSize: '0.8rem', margin: '0 0 10px' }}>
                Send one video for this round, up to 1 GB. mp4, mov or webm.
                {' '}It goes straight to the committee; you do not need a Drive account.
              </p>

              {!busy && (
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,video/*"
                    onChange={choose}
                    style={{ display: 'none' }}
                  />
                  <button type="button" className="btn ghost" onClick={() => inputRef.current && inputRef.current.click()}>
                    {picked ? 'Choose a different file' : 'Choose video'}
                  </button>
                  {picked && (
                    <span style={{ color: '#cbd5e1', fontSize: '0.78rem' }}>
                      {picked.name} · {formatBytes(picked.size)}
                    </span>
                  )}
                  {picked && (
                    <button type="button" className="btn" onClick={start}>
                      {uploaded ? 'Send the new video' : 'Send the video'}
                    </button>
                  )}
                  {replace && (
                    <button
                      type="button"
                      className="delegate-link"
                      onClick={() => {
                        setReplace(false)
                        setPicked(null)
                        setError('')
                      }}
                    >
                      Keep the one you have
                    </button>
                  )}
                </div>
              )}

              {busy && (
                <div style={{ marginTop: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '0.76rem', color: '#cbd5e1' }}>
                    <span>
                      Sending{picked ? ` ${picked.name}` : ''}
                    </span>
                    <span style={{ fontFamily: "'JetBrains Mono',monospace", color: '#F5D77F' }}>{percent}%</span>
                  </div>
                  <div
                    style={{
                      height: '8px',
                      borderRadius: '999px',
                      background: 'rgba(255,255,255,0.08)',
                      overflow: 'hidden',
                      margin: '8px 0 8px',
                    }}
                  >
                    <div
                      style={{
                        width: `${percent}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg,#C59B3C,#F5D77F)',
                        transition: 'width 0.25s ease',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ color: '#94a3b8', fontSize: '0.74rem' }}>
                      {progress ? `${formatBytes(progress.sent)} of ${formatBytes(progress.total)}` : ''}
                      {' '}Keep this page open. If the connection drops, send again and it picks up where it stopped.
                    </span>
                    <button type="button" className="delegate-link" onClick={cancel}>
                      Stop
                    </button>
                  </div>
                </div>
              )}

              {!busy && (
                <p style={{ color: '#8d81a0', fontSize: '0.72rem', margin: '10px 0 0' }}>
                  On a phone, use Wi-Fi if you can: a 1 GB video is a long upload on mobile data.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {error && (
        <p style={{ color: '#ff9b9b', fontSize: '0.8rem', margin: '10px 0 0' }}>{error}</p>
      )}
      {notice && !error && (
        <p style={{ color: '#9be3a8', fontSize: '0.8rem', margin: '10px 0 0' }}>{notice}</p>
      )}
    </div>
  )
}
