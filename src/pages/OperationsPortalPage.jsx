import React, { useState } from 'react'

const PORTAL_META = {
  volunteer: {
    badge: 'MODULE 03 · GATE & ENTRY VERIFICATION',
    title: 'Volunteer Verification Portal',
    subtitle: 'Scan participant QR passes, validate Individual/Team entry rules, and flag duplicates to Supervisor.',
  },
  supervisor: {
    badge: 'MODULE 05 · ESCALATION & EXCEPTIONS',
    title: 'Supervisor Management Portal',
    subtitle: 'Search participants by Name, Email, Phone, or Team ID, monitor volunteers, and authorize manual exceptions.',
  },
  finance: {
    badge: 'MODULE 06 · TREASURER & JOINT TREASURER',
    title: 'Financial Reconciliation Portal',
    subtitle: 'Monitor Razorpay collections, event-wise revenue, pending/failed payments, and audit reconciliation.',
  },
  admin: {
    badge: 'MODULE 07 & 08 · PRESIDENT / VP / SUPER ADMIN',
    title: 'Executive & Super Admin Console',
    subtitle: 'Full event control, volunteer assignments, audit logs, and offline server CSV dataset export/sync.',
  },
  spot: {
    badge: 'MODULE 02 · ON-CAMPUS DESK',
    title: 'Spot Registration Counter',
    subtitle: 'Check live event capacity, prevent duplicate participant identities, verify payment, and issue Digital Pass.',
  }
}

export default function OperationsPortalPage({ mode = 'volunteer', navigateTo }) {
  const meta = PORTAL_META[mode] || PORTAL_META.volunteer
  const [roleUser, setRoleUser] = useState('')
  const [rolePass, setRolePass] = useState('')
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [offlineMode, setOfflineMode] = useState(false)
  const [scanInput, setScanInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const handleLogin = (e) => {
    e.preventDefault()
    if (!roleUser.trim() || !rolePass.trim()) return
    setIsAuthenticated(true)
  }

  return (
    <div className="page-container reveal in" style={{ position: 'relative', zIndex: 10, paddingTop: '110px', paddingBottom: '80px', maxWidth: '1080px', margin: '0 auto', paddingLeft: '5vw', paddingRight: '5vw' }}>
      <div className="portal-header-bar" style={{ marginBottom: '28px' }}>
        <span className="mono gold">{meta.badge}</span>
        <h1 style={{ fontSize: 'clamp(1.8rem, 3.5vw, 2.8rem)', margin: '8px 0' }}>{meta.title}</h1>
        <p style={{ color: '#cbd5e1', maxWidth: '680px', lineHeight: 1.6 }}>{meta.subtitle}</p>
      </div>

      {/* Quick Role Switcher */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '28px' }}>
        {Object.keys(PORTAL_META).map((key) => (
          <button
            key={key}
            className={`btn ${mode === key ? '' : 'ghost'}`}
            style={{ padding: '8px 16px', fontSize: '0.78rem', textTransform: 'uppercase' }}
            onClick={() => navigateTo(key)}
          >
            {key}
          </button>
        ))}
        <button className="btn ghost" style={{ padding: '8px 16px', fontSize: '0.78rem' }} onClick={() => navigateTo('portal')}>
          Participant Portal
        </button>
      </div>

      {!isAuthenticated ? (
        <div className="about-frosted-container" style={{ maxWidth: '460px', padding: '32px' }}>
          <span className="mono gold">AUTHORISED ACCESS ONLY</span>
          <h3 style={{ margin: '8px 0 18px', color: '#fff' }}>Staff & Committee Login</h3>
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>Official Email / Staff ID</label>
              <input
                type="text"
                required
                className="portal-input"
                placeholder="e.g. volunteer01@tsm.ac.in"
                value={roleUser}
                onChange={(e) => setRoleUser(e.target.value)}
              />
            </div>
            <div>
              <label className="mono" style={{ display: 'block', marginBottom: '6px' }}>Password</label>
              <input
                type="password"
                required
                className="portal-input"
                placeholder="••••••••"
                value={rolePass}
                onChange={(e) => setRolePass(e.target.value)}
              />
            </div>
            <button type="submit" className="btn" style={{ marginTop: '6px' }}>
              Authenticate & Open {mode.toUpperCase()} Portal
            </button>
          </form>
        </div>
      ) : (
        <div className="about-frosted-container" style={{ padding: '32px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px', borderBottom: '1px solid rgba(197,155,60,0.2)', paddingBottom: '16px' }}>
            <div>
              <span className="mono gold">AUTHENTICATED SESSION · {roleUser}</span>
              <h3 style={{ margin: '4px 0 0', color: '#fff' }}>{meta.title}</h3>
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              {mode === 'volunteer' && (
                <button
                  className="btn ghost"
                  style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                  onClick={() => setOfflineMode(!offlineMode)}
                >
                  Mode: {offlineMode ? 'OFFLINE LOCAL SERVER' : 'ONLINE CENTRAL DB'}
                </button>
              )}
              <button className="btn ghost" style={{ padding: '6px 12px', fontSize: '0.75rem' }} onClick={() => setIsAuthenticated(false)}>
                Sign Out
              </button>
            </div>
          </div>

          {mode === 'volunteer' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <label className="mono">Scan QR Token or Enter Permanent Participant ID (e.g. Y27-P-0001)</label>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="portal-input"
                  style={{ flex: 1, minWidth: '240px' }}
                  placeholder="Paste QR payload or Y27-P-XXXX..."
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                />
                <button className="btn" onClick={() => alert(`Ready to verify "${scanInput || 'Y27-P-0001'}" via ${offlineMode ? 'Local Offline Server' : 'Central Supabase API (/api/gate/verify)'}.`)}>
                  Verify & Record Check-In
                </button>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.82rem' }}>
                Rules: Individual events allow 1 scan per participant per event. Team events allow 1 scan per team per event. Duplicate scans are flagged to Supervisor.
              </p>
            </div>
          )}

          {mode === 'supervisor' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <label className="mono">Alternative Participant Search (Name / Email / Phone / Team ID)</label>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="portal-input"
                  style={{ flex: 1, minWidth: '240px' }}
                  placeholder="Search participant or team..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button className="btn" onClick={() => alert(`Searching central/offline DB for: ${searchQuery || 'All records'}`)}>
                  Search Record
                </button>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.82rem' }}>
                Use this portal to resolve QR scan issues, authorize provisional manual exceptions, and monitor assigned volunteers.
              </p>
            </div>
          )}

          {mode === 'finance' && (
            <div className="why-attend-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
              <div className="why-card">
                <span className="mono gold">Total Collections</span>
                <h3>₹0.00</h3>
                <p>Verified via Razorpay & Spot Desk</p>
              </div>
              <div className="why-card">
                <span className="mono gold">Confirmed Paid</span>
                <h3>0</h3>
                <p>Idempotent webhook-verified</p>
              </div>
              <div className="why-card">
                <span className="mono gold">Pending / Failed</span>
                <h3>0</h3>
                <p>Requires reconciliation check</p>
              </div>
            </div>
          )}

          {mode === 'admin' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ color: '#cbd5e1', fontSize: '0.9rem' }}>
                Master controls for <strong>Super Admin, President, and Vice President</strong>: manage event capacities, assign volunteers, inspect audit logs, and export the CSV snapshot for the Offline Entry Server.
              </p>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <button className="btn" onClick={() => alert('CSV Snapshot export will be active once Supabase is connected.')}>
                  Export Offline Server CSV Snapshot
                </button>
                <button className="btn ghost" onClick={() => alert('Audit Logs viewer will stream from Supabase audit_logs table.')}>
                  View System Audit Logs
                </button>
              </div>
            </div>
          )}

          {mode === 'spot' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ color: '#cbd5e1', fontSize: '0.9rem' }}>
                Spot Registration Counter uses the exact same central database as online registrations, enforces event capacity limits, and prevents duplicate participant identities.
              </p>
              <button className="btn" onClick={() => navigateTo('portal')}>
                Open Registration Form (Spot Mode)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
