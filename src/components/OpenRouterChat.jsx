import React, { useState } from 'react'

/**
 * Floating AI Assistant Provision (OpenRouter Ready)
 * Set ENABLE_AI_CHAT = true when ready to activate with VITE_OPENROUTER_API_KEY.
 */
const ENABLE_AI_CHAT = false

export default function OpenRouterChat() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([
    { role: 'assistant', content: "Vanakkam! Ask me anything about YUKTI '27 events, schedule, or registrations." }
  ])
  const [loading, setLoading] = useState(false)

  if (!ENABLE_AI_CHAT) return null

  const sendMessage = async (e) => {
    e.preventDefault()
    const text = input.trim()
    if (!text || loading) return

    const nextMessages = [...messages, { role: 'user', content: text }]
    setMessages(nextMessages)
    setInput('')
    setLoading(true)

    try {
      const apiKey = import.meta.env.VITE_OPENROUTER_API_KEY
      if (!apiKey) {
        setMessages([...nextMessages, { role: 'assistant', content: 'OpenRouter API key is not configured yet.' }])
        return
      }

      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'openai/gpt-4o-mini',
          messages: [
            { role: 'system', content: "You are the official YUKTI '27 AI assistant for Thiagarajar School of Management, Madurai." },
            ...nextMessages
          ]
        })
      })
      const data = await res.json()
      const reply = data?.choices?.[0]?.message?.content || 'Unable to reach AI right now.'
      setMessages([...nextMessages, { role: 'assistant', content: reply }])
    } catch {
      setMessages([...nextMessages, { role: 'assistant', content: 'Connection error. Please try again.' }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ position: 'fixed', right: '24px', bottom: '24px', zIndex: 9999 }}>
      {open && (
        <div
          style={{
            width: 'min(340px, 88vw)',
            height: '420px',
            marginBottom: '12px',
            background: '#14091d',
            border: '1px solid rgba(197,155,60,0.45)',
            borderRadius: '16px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 20px 60px rgba(0,0,0,0.85)'
          }}
        >
          <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(197,155,60,0.2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="mono gold">YUKTI ’27 AI</span>
            <button type="button" onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '1.1rem' }}>×</button>
          </div>
          <div style={{ flex: 1, padding: '12px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {messages.map((m, i) => (
              <div
                key={i}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  background: m.role === 'user' ? 'rgba(197,155,60,0.2)' : 'rgba(255,255,255,0.06)',
                  color: '#f8fafc',
                  padding: '8px 12px',
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  maxWidth: '85%'
                }}
              >
                {m.content}
              </div>
            ))}
          </div>
          <form onSubmit={sendMessage} style={{ padding: '10px', borderTop: '1px solid rgba(197,155,60,0.2)', display: 'flex', gap: '8px' }}>
            <input
              type="text"
              className="portal-input"
              style={{ flex: 1, padding: '8px 10px', fontSize: '0.82rem' }}
              placeholder="Ask about YUKTI '27..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="btn" style={{ padding: '8px 14px', fontSize: '0.78rem' }} disabled={loading}>
              {loading ? '...' : 'Send'}
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Open AI Assistant"
        className="btn"
        style={{ borderRadius: '999px', padding: '12px 18px', boxShadow: '0 10px 30px rgba(0,0,0,0.6)' }}
      >
        AI Help
      </button>
    </div>
  )
}
