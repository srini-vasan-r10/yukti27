import React, { useEffect, useRef, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import { CHRISTMAS_EDITION } from '../utils/edition'
import DevaText from '../utils/deva'

/**
 * YUKTI '27 — the assistant, as a floating mascot on the home page.
 *
 * The mascot opens a small chat panel over the page. It talks to the same
 * ai-chat edge function as the private chat page, so the model key stays on the
 * server and the same guardrails and site facts apply.
 */

const ENDPOINT = `${SUPABASE_URL}/functions/v1/ai-chat`

const GREETING =
  'Vanakkam, I am Sumukha. Ask me about YUKTI ’27: events, entry fees, the schedule, or how to register.'

const SUGGESTIONS = ['Entry fees', 'Event schedule', 'How to register', 'Hackathon rules']

function Robot({ size = 34 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="20" cy="6" r="4.4" fill="#F5D77F" opacity="0.16" />
      <line x1="20" y1="8.2" x2="20" y2="11.4" stroke="#F5D77F" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="20" cy="6" r="2.2" fill="#F5D77F" />
      <rect x="8.2" y="11.4" width="23.6" height="19.2" rx="7" fill="#F5D77F" fillOpacity="0.07" stroke="#F5D77F" strokeWidth="1.9" />
      <rect x="4.2" y="16.8" width="2.8" height="8.4" rx="1.4" fill="#F5D77F" opacity="0.8" />
      <rect x="33" y="16.8" width="2.8" height="8.4" rx="1.4" fill="#F5D77F" opacity="0.8" />
      <circle cx="15.4" cy="20.2" r="4.1" fill="#F5D77F" opacity="0.18" />
      <circle cx="24.6" cy="20.2" r="4.1" fill="#F5D77F" opacity="0.18" />
      <circle cx="15.4" cy="20.2" r="2.5" fill="#F5D77F" />
      <circle cx="24.6" cy="20.2" r="2.5" fill="#F5D77F" />
      <path d="M15.2 26.3c1.4 1.2 3 1.8 4.8 1.8s3.4-.6 4.8-1.8" stroke="#F5D77F" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
    </svg>
  )
}


/**
 * The mascot's face: the hologram loop when the visitor has not asked for less
 * motion and the connection is not metered, the drawn robot otherwise. The
 * clip only starts once it is on screen, and stops when it leaves.
 */
function HologramFace() {
  const videoRef = useRef(null)
  const [playable, setPlayable] = useState(false)

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection
    const metered = Boolean(connection?.saveData) || /(^|-)2g$/.test(connection?.effectiveType || '')
    if (reduced?.matches || metered) return undefined

    const node = videoRef.current
    if (!node) return undefined
    setPlayable(true)

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) node.play().catch(() => {})
          else node.pause()
        }
      },
      { threshold: 0.15 },
    )
    observer.observe(node)

    const onChange = () => {
      if (reduced?.matches) {
        node.pause()
        setPlayable(false)
      }
    }
    reduced?.addEventListener?.('change', onChange)
    return () => {
      observer.disconnect()
      reduced?.removeEventListener?.('change', onChange)
    }
  }, [])

  return (
    <>
      <video
        ref={videoRef}
        className="yassist-face-video"
        style={{ display: playable ? 'block' : 'none' }}
        src="/sumukha-hologram.mp4"
        poster="/sumukha-hologram-poster.jpg"
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
        tabIndex={-1}
      />
      {!playable && <Robot />}
    </>
  )
}

export default function YuktiAssistant() {
  const [open, setOpen] = useState(false)
  // Step one of the dock: the mascot is out of the wall, the chat is not open.
  const [summoned, setSummoned] = useState(false)

  // The bell's Ask Sumukha row opens the panel through this event.
  useEffect(() => {
    const openIt = () => setOpen(true)
    window.addEventListener('yukti:open-assistant', openIt)
    return () => window.removeEventListener('yukti:open-assistant', openIt)
  }, [])
  const [messages, setMessages] = useState([{ role: 'assistant', content: GREETING }])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  // The greeting easter egg: three seconds of snow, a santa hat and a bell.
  const [holiday, setHoliday] = useState(null)
  const bodyRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    if (!open) return
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, sending, open])

  const send = async (event, preset) => {
    event?.preventDefault()
    const text = (preset ?? input).trim()
    if (!text || sending) return

    const next = [...messages, { role: 'user', content: text }]
    setMessages(next)
    setInput('')
    setError('')
    setSending(true)

    try {
      // The same ceiling as the itinerary: a stalled answer is asked for once
      // more, then reported, rather than leaving the box spinning.
      const ask = async () => {
        const controller = new AbortController()
        const timer = window.setTimeout(() => controller.abort(), 26000)
        try {
          const res = await fetch(ENDPOINT, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            },
            body: JSON.stringify({ messages: next }),
            signal: controller.signal,
          })
          return { res, data: await res.json().catch(() => ({})) }
        } finally {
          window.clearTimeout(timer)
        }
      }
      let answer = null
      for (let attempt = 0; attempt < 2 && !answer; attempt += 1) {
        try {
          answer = await ask()
        } catch {
          answer = null
        }
      }
      if (!answer) throw new Error('no answer')
      const { res, data } = answer
      if (!res.ok || !data.reply) {
        // Only the plain sentence the function wrote for a visitor. Hints and
        // details can name a provider or a model, so they never reach the page.
        setError(data.error || 'The assistant is busy right now. Please try again in a minute.')
        return
      }
      setMessages([...next, { role: 'assistant', content: data.reply, holiday: data.holiday }])
      if (CHRISTMAS_EDITION && data.holiday) {
        setHoliday(data.holiday)
      }
    } catch {
      setError('Could not reach the server. Check the connection and send again.')
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  // The easter egg lasts three seconds and then the chat is itself again.
  useEffect(() => {
    if (!holiday) return undefined
    const done = window.setTimeout(() => setHoliday(null), 3000)
    return () => window.clearTimeout(done)
  }, [holiday])

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      send()
    }
  }

  const showSuggestions = messages.length === 1 && !sending

  return (
    <div className={`yassist${open ? ' is-open' : ''}`}>
      {open && (
        <div
          className={`yassist-panel${holiday ? ` is-holiday is-holiday-${holiday}` : ''}`}
          role="dialog"
          aria-label="Ask Sumukha"
        >
          {holiday && (
            <div className="yassist-snow" aria-hidden="true">
              {Array.from({ length: 16 }).map((_, i) => (
                <span key={i} style={{ '--i': i }} />
              ))}
            </div>
          )}
          <div className="yassist-head">
            <span className={`yassist-avatar${holiday ? ' has-hat' : ''}`}>
              <Robot size={22} />
              {holiday && (
                <svg className="yassist-hat" viewBox="0 0 24 16" aria-hidden="true" focusable="false">
                  <path d="M3 14.4c.4-5.6 4.6-11 11-11.6 2.6-.2 4.4.7 5.4 2.2-2.4.3-3.6 1.6-3.9 3.4-.3 2.1-2 3.4-4.4 3.6L11 14.4z" fill="#E31E24" />
                  <path d="M3 14.4h8.6c.2 1-.5 1.6-1.6 1.6H3.6c-.5 0-.7-.4-.6-1.6z" fill="#FDFBF6" />
                  <circle cx="19.6" cy="4.4" r="2.1" fill="#FDFBF6" />
                </svg>
              )}
            </span>
            <span className="yassist-title">
              <span className="yassist-name">Ask Sumukha</span>
              <span className="yassist-sub">Events · fees · schedule</span>
            </span>
            <button
              type="button"
              className="yassist-close"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="yassist-body" ref={bodyRef}>
            {messages.map((m, i) => (
              <div
                key={i}
                className={`yassist-msg ${m.role === 'user' ? 'is-user' : 'is-bot'}${m.holiday ? ' is-holiday-msg' : ''}`}
              >
                {m.holiday ? m.content : <DevaText text={m.content} />}
              </div>
            ))}
            {sending && (
              <div className="yassist-msg is-bot yassist-typing" aria-label="Thinking">
                <span /><span /><span />
              </div>
            )}
            {error && <div className="yassist-error">{error}</div>}
            {showSuggestions && (
              <div className="yassist-chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className="yassist-chip" onClick={() => send(null, s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form className="yassist-form" onSubmit={send}>
            <input
              ref={inputRef}
              className="yassist-input"
              type="text"
              value={input}
              placeholder="Ask about YUKTI ’27…"
              aria-label="Your question"
              autoComplete="off"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
            />
            <button
              type="submit"
              className={`yassist-send${holiday ? ' is-bell' : ''}`}
              disabled={sending || !input.trim()}
              aria-label="Send"
            >
              {holiday ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M8 2.2c2.3 0 3.9 1.7 3.9 4 0 2 .4 3.1 1.2 3.9H2.9c.8-.8 1.2-1.9 1.2-3.9 0-2.3 1.6-4 3.9-4z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  <path d="M6.6 12.2a1.5 1.5 0 003 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M8 1.1v1.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2 8h11M9 3.5L13.5 8 9 12.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
          </form>
        </div>
      )}

      {!open && (
        <button
          type="button"
          className="yassist-handle"
          onClick={() => setSummoned((v) => !v)}
          aria-expanded={summoned}
          aria-label={summoned ? 'Put Sumukha away' : 'Bring out Sumukha, the YUKTI assistant'}
          title={summoned ? 'Put Sumukha away' : 'Ask Sumukha'}
        >
          <span className="yassist-handle-text">Sumukha</span>
        </button>
      )}

      {!open && summoned && (
        <button
          type="button"
          className="yassist-summon"
          onClick={() => setOpen(true)}
          aria-label="Open the Ask Sumukha chat"
          title="Ask Sumukha"
        >
          <span className="yassist-summon-disc">
            <HologramFace />
          </span>
          <span className="yassist-summon-label">Ask Sumukha</span>
        </button>
      )}
    </div>
  )
}
