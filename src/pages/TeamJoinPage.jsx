import { useEffect, useState } from 'react'
import { fetchInvite, submitJoin } from '../utils/teamJoinService'

/**
 * One member fills only their own row. The lead keeps the docket; this page
 * appends a name to that arena's roster and nothing else.
 */
export default function TeamJoinPage({ token }) {
  const [info, setInfo] = useState(null)
  const [state, setState] = useState('loading') // loading | ready | gone | done
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [college, setCollege] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.title = "Join a team | YUKTI ’27 · TSM Madurai"
    let cancelled = false
    fetchInvite(token).then((data) => {
      if (cancelled) return
      if (!data) { setState('gone'); return }
      setInfo(data)
      setState('ready')
    })
    return () => { cancelled = true }
  }, [token])

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (!name.trim()) { setError('Your name is required.'); return }
    setBusy(true)
    try {
      const out = await submitJoin(token, { name, phone, college })
      if (out && out.members) setInfo((prev) => ({ ...(prev || {}), members: out.members }))
      setState('done')
    } catch (err) {
      setError((err && err.message) || 'Could not add you to the team.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="subpage-wrapper">
      <div className="subpage-hero">
        <div className="subpage-hero-content">
          <div className="eyebrow mono">YUKTI ’27 · Team invite</div>
          <h1 className="subpage-title">Join <span className="gold">the roster</span></h1>
          <p className="subpage-lead">
            {state === 'ready' || state === 'done'
              ? `${info.event_title}${info.team_name ? ` · ${info.team_name}` : ''}. Your name goes on this arena's roster only.`
              : 'Open the link your team lead sent you.'}
          </p>
        </div>
      </div>

      <div className="subpage-content-container">
        {state === 'loading' && <p style={{ color: '#cbd5e1' }}>Checking the link…</p>}

        {state === 'gone' && (
          <div className="reg-block">
            <p style={{ color: '#f8fafc', margin: 0 }}>This link is not valid any more. Ask your team lead for a new one.</p>
          </div>
        )}

        {(state === 'ready' || state === 'done') && (
          <div className="reg-block">
            {info && info.members && (
              <p style={{ color: '#cbd5e1', fontSize: '0.86rem', margin: '0 0 14px' }}>
                Already in: {info.members}
              </p>
            )}
            {state === 'done' ? (
              <p style={{ color: '#F5D77F', margin: 0 }}>You are on the roster. Your lead can see you on the docket.</p>
            ) : (
              <form onSubmit={submit} noValidate>
                <div style={{ display: 'grid', gap: '12px', marginBottom: '16px' }}>
                  <input className="portal-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
                  <input className="portal-input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (optional)" />
                  <input className="portal-input" value={college} onChange={(e) => setCollege(e.target.value)} placeholder="College (optional)" />
                </div>
                {error && <p style={{ color: '#fca5a5', fontSize: '0.82rem', margin: '0 0 10px' }}>{error}</p>}
                <button type="submit" className="btn" disabled={busy}>{busy ? 'Adding…' : 'Add me to the team'}</button>
              </form>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
