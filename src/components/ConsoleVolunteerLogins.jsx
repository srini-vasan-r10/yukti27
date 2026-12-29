import React, { useEffect, useState } from 'react'
import { listVolunteerLogins, createVolunteerLogin, setVolunteerRole, VOLUNTEER_ROLES, roleLabel } from '../utils/volunteerAccountsService'

/**
 * Volunteer logins, in the console.
 *
 * The super admin makes one here: a username, a password he picks, and the role
 * the desk will hold them to. He can read the password again afterwards to hand
 * it over, and can change the role. The President and the Vice President see the
 * list and the roles and nothing else; the database refuses them any write.
 */
export default function ConsoleVolunteerLogins({ token, canEdit, onNotice }) {
  const [state, setState] = useState({ loading: true, logins: [], canEdit: Boolean(canEdit), error: '' })
  const [form, setForm] = useState({ username: '', password: '', role: 'gate' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shown, setShown] = useState({})

  const load = async () => {
    setState((prev) => ({ ...prev, loading: true, error: '' }))
    try {
      const out = await listVolunteerLogins(token)
      setState({ loading: false, logins: out.logins || [], canEdit: Boolean(out.can_edit), error: '' })
    } catch (err) {
      setState({ loading: false, logins: [], canEdit: false, error: err.message || 'Could not load volunteer logins.' })
    }
  }

  useEffect(() => { load() }, [token])

  const create = async (event) => {
    event.preventDefault()
    setError('')
    if (!form.username.trim()) { setError('Type a username.'); return }
    if (form.password.length < 6) { setError('Give the volunteer a password of at least six characters.'); return }
    setBusy(true)
    try {
      const out = await createVolunteerLogin(token, form)
      setForm({ username: '', password: '', role: 'gate' })
      if (onNotice) onNotice(`${out.username} created, role ${roleLabel(out.role)}. The password is below; hand it over as it is.`)
      await load()
    } catch (err) {
      setError(err.message || 'Could not create that login.')
    } finally {
      setBusy(false)
    }
  }

  const changeRole = async (username, role) => {
    setError('')
    try {
      await setVolunteerRole(token, username, role)
      await load()
    } catch (err) {
      setError(err.message || 'Could not change that role.')
    }
  }

  const input = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '10px',
    border: '1px solid rgba(197,155,60,0.35)',
    background: 'rgba(11,5,20,0.55)',
    color: '#f8fafc',
    fontSize: '0.9rem',
  }
  const cell = { padding: '10px 12px', borderBottom: '1px solid rgba(197,155,60,0.14)', fontSize: '0.86rem' }

  return (
    <div>
      {state.canEdit && (
        <form onSubmit={create} style={{ border: '1px solid rgba(197,155,60,0.28)', borderRadius: '14px', padding: '16px', marginBottom: '18px', background: 'rgba(11,5,20,0.35)' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '10px' }}>
            New volunteer login
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <label style={{ flex: '1 1 160px', fontSize: '0.72rem', color: '#b9aecb' }}>
              Username
              <input style={input} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="gate1" autoComplete="off" />
            </label>
            <label style={{ flex: '1 1 200px', fontSize: '0.72rem', color: '#b9aecb' }}>
              Password
              <input style={input} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least six characters" autoComplete="new-password" />
            </label>
            <label style={{ flex: '1 1 160px', fontSize: '0.72rem', color: '#b9aecb' }}>
              Role
              <select style={input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {VOLUNTEER_ROLES.map((role) => (
                  <option key={role.id} value={role.id}>{role.label}</option>
                ))}
              </select>
            </label>
          </div>
          <p style={{ color: '#8d81a0', fontSize: '0.76rem', margin: '10px 0 0' }}>
            The volunteer signs in at the desk with this username and password. You can read the password here afterwards.
          </p>
          {error && <p style={{ color: '#f3a1a1', fontSize: '0.82rem', margin: '10px 0 0' }}>{error}</p>}
          <button type="submit" className="btn" disabled={busy} style={{ marginTop: '12px' }}>
            {busy ? 'Creating\u2026' : 'Create the login'}
          </button>
        </form>
      )}

      {state.error && <p style={{ color: '#f3a1a1', fontSize: '0.85rem' }}>{state.error}</p>}
      {state.loading ? (
        <p style={{ color: '#b9aecb' }}>Loading volunteer logins\u2026</p>
      ) : state.logins.length === 0 ? (
        <p style={{ color: '#b9aecb' }}>No volunteer logins yet.</p>
      ) : (
        <div style={{ overflowX: 'auto', border: '1px solid rgba(197,155,60,0.2)', borderRadius: '14px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: '#C59B3C', fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                <th style={cell}>Username</th>
                <th style={cell}>Role</th>
                <th style={cell}>Password</th>
                <th style={cell}>Created</th>
              </tr>
            </thead>
            <tbody>
              {state.logins.map((row) => (
                <tr key={row.username}>
                  <td style={cell}>{row.username}</td>
                  <td style={cell}>
                    {state.canEdit ? (
                      <select
                        value={row.role}
                        onChange={(e) => changeRole(row.username, e.target.value)}
                        style={{ ...input, padding: '6px 8px', fontSize: '0.84rem' }}
                      >
                        {VOLUNTEER_ROLES.map((role) => (
                          <option key={role.id} value={role.id}>{role.label}</option>
                        ))}
                      </select>
                    ) : (
                      roleLabel(row.role)
                    )}
                  </td>
                  <td style={cell}>
                    {row.password ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                        <code style={{ fontFamily: "'JetBrains Mono', monospace", color: shown[row.username] ? '#3ddc84' : '#b9aecb' }}>
                          {shown[row.username] ? row.password : '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022'}
                        </code>
                        <button
                          type="button"
                          className="delegate-link"
                          onClick={() => setShown((prev) => ({ ...prev, [row.username]: !prev[row.username] }))}
                        >
                          {shown[row.username] ? 'Hide' : 'Show'}
                        </button>
                      </span>
                    ) : (
                      <span style={{ color: '#8d81a0' }}>Only the super admin sees it</span>
                    )}
                  </td>
                  <td style={{ ...cell, color: '#8d81a0' }}>
                    {row.created_at ? new Date(row.created_at).toLocaleDateString('en-IN') : '\u2014'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
