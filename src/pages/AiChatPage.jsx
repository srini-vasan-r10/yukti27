import React, { useEffect, useRef, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import DevaText from '../utils/deva'

/**
 * YUKTI '27 — private AI chat.
 *
 * Reached only at AI_CHAT_PATH (see App.jsx): not linked from the site, not in
 * the sitemap, disallowed in robots.txt and carrying noindex. It holds no API
 * key. Every message goes to the ai-chat edge function, which keeps the
 * OpenRouter key server side.
 */

const ENDPOINT = `${SUPABASE_URL}/functions/v1/ai-chat`

const GOLD_FIGURE = '#F5D77F'
const GOLD = '#c59b3c'
const INK = '#f8fafc'

export default function AiChatPage() {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef(null)
  const inputRef = useRef(null)

  // A page nobody should index, whatever route it was reached by.
  useEffect(() => {
    const previousTitle = document.title
    document.title = "Ask Sumukha · YUKTI '27"
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'robots')
    meta.setAttribute('content', 'noindex, nofollow, noarchive, nosnippet')
    meta.setAttribute('data-ai-chat', 'true')
    document.head.appendChild(meta)
    inputRef.current?.focus()
    return () => {
      document.title = previousTitle
      meta.remove()
    }
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, sending])

  const send = async (event) => {
    event?.preventDefault()
    const text = input.trim()
    if (!text || sending) return

    const next = [...messages, { role: 'user', content: text }]
    setMessages(next)
    setInput('')
    setError('')
    setSending(true)

    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ messages: next }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.reply) {
        // Only the plain sentence the function wrote for a visitor. Hints and
        // details can name a provider or a model, so they never reach the page.
        setError(data.error || 'The assistant is busy right now. Please try again in a minute.')
        return
      }
      setMessages([...next, { role: 'assistant', content: data.reply, holiday: data.holiday }])
    } catch {
      setError('Could not reach the server. Check the connection and send again.')
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      send()
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        background: 'radial-gradient(1200px 600px at 50% -10%, #241033 0%, #0b0612 55%, #07040c 100%)',
        color: INK,
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'inherit',
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '16px',
          padding: '18px 22px 14px',
          borderBottom: `1px solid ${GOLD}33`,
        }}
      >
        <div>
          <div className="mono gold" style={{ fontSize: '0.72rem', letterSpacing: '0.14em' }}>
            YUKTI ’27 · PRIVATE
          </div>
          <h1 style={{ margin: '6px 0 0', fontSize: '1.15rem', fontWeight: 600, color: INK }}>
            Ask Sumukha
          </h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([])
                setError('')
                inputRef.current?.focus()
              }}
              style={{
                background: 'none',
                border: `1px solid ${GOLD}55`,
                color: GOLD,
                borderRadius: '999px',
                padding: '5px 12px',
                fontSize: '0.7rem',
                cursor: 'pointer',
              }}
            >
              Clear
            </button>
          )}
        </div>
      </header>

      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {messages.length === 0 && (
          <div style={{ margin: 'auto', maxWidth: '520px', textAlign: 'center', color: '#a79fb3' }}>
            <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.6 }}>
              Ask about YUKTI ’27: the tracks, fees, team sizes, dates, venue, the pass,
              or how to register. Answers come from the site's own data. If something is
              not decided yet, it says so instead of guessing.
            </p>
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            style={{
              alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: 'min(680px, 86%)',
              background: m.role === 'user' ? 'rgba(197,155,60,0.16)' : 'rgba(255,255,255,0.05)',
              border: `1px solid ${m.role === 'user' ? GOLD + '44' : 'rgba(255,255,255,0.08)'}`,
              borderRadius: '14px',
              padding: '11px 14px',
              whiteSpace: 'pre-wrap',
              wordBreak: m.holiday ? 'normal' : 'break-word',
              fontFamily: m.holiday ? "'JetBrains Mono', ui-monospace, monospace" : undefined,
              fontSize: m.holiday ? '0.78rem' : '0.9rem',
              lineHeight: m.holiday ? 1.22 : 1.6,
              color: m.holiday ? GOLD_FIGURE : undefined,
            }}
          >
            {m.holiday ? m.content : <DevaText text={m.content} />}
          </div>
        ))}

        {sending && (
          <div style={{ alignSelf: 'flex-start', color: '#9b93a8', fontSize: '0.85rem' }}>
            <span className="mono">thinking…</span>
          </div>
        )}

        {error && (
          <div
            style={{
              alignSelf: 'stretch',
              border: '1px solid rgba(255,110,110,0.4)',
              background: 'rgba(255,80,80,0.08)',
              color: '#ffc9c9',
              borderRadius: '10px',
              padding: '10px 12px',
              fontSize: '0.82rem',
              lineHeight: 1.5,
            }}
          >
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={send}
        style={{
          display: 'flex',
          gap: '10px',
          padding: '14px 22px 20px',
          borderTop: `1px solid ${GOLD}26`,
        }}
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask about YUKTI ’27…"
          style={{
            flex: 1,
            resize: 'none',
            minHeight: '46px',
            maxHeight: '160px',
            background: 'rgba(255,255,255,0.04)',
            border: `1px solid ${GOLD}44`,
            borderRadius: '12px',
            color: INK,
            padding: '12px 14px',
            fontSize: '0.9rem',
            lineHeight: 1.5,
            outline: 'none',
          }}
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          style={{
            border: 'none',
            borderRadius: '12px',
            padding: '0 22px',
            background: sending || !input.trim() ? 'rgba(197,155,60,0.35)' : GOLD,
            color: '#1a1024',
            fontWeight: 600,
            fontSize: '0.88rem',
            cursor: sending || !input.trim() ? 'default' : 'pointer',
          }}
        >
          Send
        </button>
      </form>
    </div>
  )
}
