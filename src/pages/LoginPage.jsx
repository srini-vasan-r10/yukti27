import React, { useState } from 'react'

export default function LoginPage({ navigateTo }) {
  const [authTab, setAuthTab] = useState('signin') // 'signin' | 'signup' | 'admin'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [college, setCollege] = useState('')
  const [adminRole, setAdminRole] = useState('admin')
  const [statusMsg, setStatusMsg] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    if (authTab === 'admin') {
      // Provisions ready for Supabase Auth + role verification
      setStatusMsg(`Admin authentication provisioned for ${adminRole.toUpperCase()}. Redirecting to ${adminRole} console...`)
      setTimeout(() => {
        navigateTo(adminRole)
      }, 600)
      return
    }

    if (authTab === 'signup') {
      // Save local participant profile provision until Supabase Auth is connected
      const profile = { fullName, email, phone, college, role: 'participant', createdAt: new Date().toISOString() }
      localStorage.setItem('yukti_user_session', JSON.stringify(profile))
      setStatusMsg(`Account created for ${fullName}. Redirecting to Registration Portal...`)
      setTimeout(() => {
        navigateTo('portal')
      }, 600)
      return
    }

    // Sign In
    const session = { email, role: 'participant', signedInAt: new Date().toISOString() }
    localStorage.setItem('yukti_user_session', JSON.stringify(session))
    setStatusMsg(`Signed in as ${email}. Redirecting to Registration Portal...`)
    setTimeout(() => {
      navigateTo('portal')
    }, 600)
  }

  return (
    <div className="page-container reveal in" style={{ position: 'relative', zIndex: 10, paddingTop: '120px', paddingBottom: '90px', maxWidth: '520px', margin: '0 auto', paddingLeft: '5vw', paddingRight: '5vw' }}>
      <div className="about-frosted-container" style={{ padding: '36px 32px' }}>
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <span className="mono gold">YUKTI ’27 · ACCESS PORTAL</span>
          <h1 style={{ fontSize: 'clamp(1.8rem, 4vw, 2.4rem)', margin: '8px 0 6px' }}>
            {authTab === 'signup' ? 'Create Participant Account' : authTab === 'admin' ? 'Admin & Committee Sign In' : 'Participant Sign In'}
          </h1>
          <p style={{ color: '#cbd5e1', fontSize: '0.86rem', margin: 0 }}>
            {authTab === 'admin'
              ? 'Authorized access for Super Admin, President, VP, Treasurer, Supervisor & Volunteers.'
              : 'Access your permanent Participant ID, Digital Pass, and event registrations.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '24px' }}>
          <button
            type="button"
            className={`btn ${authTab === 'signin' ? '' : 'ghost'}`}
            style={{ padding: '10px 8px', fontSize: '0.78rem', justifyContent: 'center' }}
            onClick={() => { setAuthTab('signin'); setStatusMsg('') }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`btn ${authTab === 'signup' ? '' : 'ghost'}`}
            style={{ padding: '10px 8px', fontSize: '0.78rem', justifyContent: 'center' }}
            onClick={() => { setAuthTab('signup'); setStatusMsg('') }}
          >
            Sign Up
          </button>
          <button
            type="button"
            className={`btn ${authTab === 'admin' ? '' : 'ghost'}`}
            style={{ padding: '10px 8px', fontSize: '0.78rem', justifyContent: 'center' }}
            onClick={() => { setAuthTab('admin'); setStatusMsg('') }}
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

          {authTab === 'admin' && (
            <div>
              <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>Select Portal Role *</label>
              <select
                className="portal-input"
                value={adminRole}
                onChange={(e) => setAdminRole(e.target.value)}
                style={{ background: '#14091d', color: '#fff' }}
              >
                <option value="admin">Super Admin / President / Vice President</option>
                <option value="finance">Treasurer / Joint Treasurer</option>
                <option value="supervisor">Supervisor</option>
                <option value="volunteer">Volunteer (QR Gate Scanner)</option>
                <option value="spot">Spot Registration Counter</option>
              </select>
            </div>
          )}

          <div>
            <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>Email Address *</label>
            <input
              type="email"
              required
              className="portal-input"
              placeholder={authTab === 'admin' ? 'staff@tsm.ac.in' : 'you@college.edu'}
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
