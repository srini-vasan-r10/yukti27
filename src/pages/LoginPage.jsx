import React, { useState } from 'react'

const TEST_ADMIN_ACCOUNTS = {
  'admin@tsm.ac.in': { pass: 'Admin@2027', role: 'admin' },
  'finance@tsm.ac.in': { pass: 'Finance@2027', role: 'finance' },
  'supervisor@tsm.ac.in': { pass: 'Supervisor@2027', role: 'supervisor' },
  'volunteer@tsm.ac.in': { pass: 'Volunteer@2027', role: 'volunteer' },
  'spot@tsm.ac.in': { pass: 'Spot@2027', role: 'spot' }
}

export default function LoginPage({ navigateTo, onAuthChange }) {
  const [authTab, setAuthTab] = useState('signin') // 'signin' | 'signup' | 'admin'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [college, setCollege] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    setErrorMsg('')
    setStatusMsg('')

    const cleanEmail = email.trim().toLowerCase()

    if (authTab === 'admin') {
      const matched = TEST_ADMIN_ACCOUNTS[cleanEmail]
      if (!matched || matched.pass !== password) {
        setErrorMsg('Invalid college admin credentials.')
        return
      }
      const adminSession = { email: cleanEmail, role: matched.role, signedInAt: new Date().toISOString() }
      localStorage.setItem('yukti_user_session', JSON.stringify(adminSession))
      if (onAuthChange) onAuthChange(adminSession)
      setStatusMsg(`Authenticated as ${matched.role.toUpperCase()}. Opening console...`)
      setTimeout(() => navigateTo(matched.role), 500)
      return
    }

    if (authTab === 'signup') {
      const profile = {
        fullName: fullName.trim(),
        email: cleanEmail,
        phone: phone.trim(),
        college: college.trim(),
        role: 'participant',
        createdAt: new Date().toISOString()
      }
      localStorage.setItem('yukti_user_session', JSON.stringify(profile))
      if (onAuthChange) onAuthChange(profile)
      setStatusMsg(`Account created for ${profile.fullName}. Redirecting to Home...`)
      setTimeout(() => navigateTo('home'), 500)
      return
    }

    // Participant Sign In
    if (cleanEmail === 'participant@tsm.ac.in' && password === 'Yukti@2027') {
      const session = {
        fullName: 'Test Participant',
        email: cleanEmail,
        college: 'Thiagarajar School of Management',
        role: 'participant',
        signedInAt: new Date().toISOString()
      }
      localStorage.setItem('yukti_user_session', JSON.stringify(session))
      if (onAuthChange) onAuthChange(session)
      setStatusMsg('Signed in. Redirecting to Home...')
      setTimeout(() => navigateTo('home'), 500)
      return
    }

    // Allow any previously signed-up email in localStorage for local testing
    const existingRaw = localStorage.getItem('yukti_user_session')
    if (existingRaw) {
      try {
        const existing = JSON.parse(existingRaw)
        if (existing.email === cleanEmail) {
          if (onAuthChange) onAuthChange(existing)
          setStatusMsg('Signed in. Redirecting to Home...')
          setTimeout(() => navigateTo('home'), 500)
          return
        }
      } catch {}
    }

    setErrorMsg('Invalid email or password. Please check your credentials or Sign Up.')
  }

  return (
    <div className="page-container reveal in" style={{ position: 'relative', zIndex: 10, paddingTop: '120px', paddingBottom: '90px', maxWidth: '520px', margin: '0 auto', paddingLeft: '5vw', paddingRight: '5vw' }}>
      <div className="about-frosted-container" style={{ padding: '36px 32px' }}>
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <span className="mono gold">YUKTI ’27 · ACCESS PORTAL</span>
          <h1 style={{ fontSize: 'clamp(1.35rem, 3.2vw, 1.75rem)', lineHeight: 1.2, margin: '8px 0 6px' }}>
            {authTab === 'signup' ? 'Create Participant Account' : authTab === 'admin' ? 'Admin & Committee Sign In' : 'Participant Sign In'}
          </h1>
          <p style={{ color: '#cbd5e1', fontSize: '0.86rem', margin: 0 }}>
            {authTab === 'admin'
              ? 'Sign in with your assigned TSM college email ID.'
              : 'Access your permanent Participant ID, Digital Pass, and event registrations.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '24px' }}>
          <button
            type="button"
            className={`btn ${authTab === 'signin' ? '' : 'ghost'}`}
            style={{ padding: '10px 8px', fontSize: '0.78rem', justifyContent: 'center' }}
            onClick={() => { setAuthTab('signin'); setStatusMsg(''); setErrorMsg('') }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`btn ${authTab === 'signup' ? '' : 'ghost'}`}
            style={{ padding: '10px 8px', fontSize: '0.78rem', justifyContent: 'center' }}
            onClick={() => { setAuthTab('signup'); setStatusMsg(''); setErrorMsg('') }}
          >
            Sign Up
          </button>
          <button
            type="button"
            className={`btn ${authTab === 'admin' ? '' : 'ghost'}`}
            style={{ padding: '10px 8px', fontSize: '0.78rem', justifyContent: 'center' }}
            onClick={() => { setAuthTab('admin'); setStatusMsg(''); setErrorMsg('') }}
          >
            Admin
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {authTab === 'signup' && (
            <>
              <div>
                <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>Full Name *</label>
                <input
                  type="text"
                  required
                  className="portal-input"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div>
                <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>Mobile Number *</label>
                <input
                  type="tel"
                  required
                  className="portal-input"
                  placeholder="10-digit mobile number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>College / Institution *</label>
                <input
                  type="text"
                  required
                  className="portal-input"
                  placeholder="e.g. Thiagarajar School of Management"
                  value={college}
                  onChange={(e) => setCollege(e.target.value)}
                />
              </div>
            </>
          )}

          <div>
            <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>
              {authTab === 'admin' ? 'Assigned College Email ID *' : 'Email Address *'}
            </label>
            <input
              type="email"
              required
              className="portal-input"
              placeholder={authTab === 'admin' ? 'coordinator@tsm.ac.in' : 'you@college.edu'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>Password *</label>
            <input
              type="password"
              required
              className="portal-input"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {errorMsg && (
            <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'rgba(244,63,94,0.15)', border: '1px solid rgba(244,63,94,0.4)', color: '#fda4af', fontSize: '0.82rem' }}>
              {errorMsg}
            </div>
          )}

          {statusMsg && (
            <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.4)', color: '#6ee7b7', fontSize: '0.82rem' }}>
              {statusMsg}
            </div>
          )}

          <button type="submit" className="btn" style={{ width: '100%', marginTop: '6px', justifyContent: 'center' }}>
            {authTab === 'signup' ? 'Create Account & Continue' : authTab === 'admin' ? 'Sign In as Admin' : 'Sign In to Portal'}
          </button>
        </form>
      </div>
    </div>
  )
}
