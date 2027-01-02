import React, { useCallback, useEffect, useState } from 'react'
import { loadSession, ensureFreshSession, signOut, signIn, fetchMyRole, requestEmailCode, verifyEmailCode } from '../utils/supabaseAuth'
import { startVolunteerDeskSession, forgetVolunteerSession, myVolunteerLogin, rememberedVolunteerSession, SESSION_ENDED } from '../utils/volunteerSession'
import SpotCounterDesk from '../components/SpotCounterDesk'
import { recordDeskSignin } from '../utils/gateService'
import fullAccessList from '../config/fullAccess.json'
import GateScanDesk from '../components/GateScanDesk'
import {
  listPendingPayments,
  approvePayment,
  rejectPayment,
  proofUrlFor,
  usernameToEmail,
  whoText,
} from '../utils/volunteerService'
import YuktiSelect from '../components/YuktiSelect'

/**
 * YUKTI '27 — the volunteer payment desk.
 *
 * Not the committee console. A volunteer signs in with a username and sees a
 * queue of payments waiting for a check: the values the delegate submitted on
 * one side, the screenshot they uploaded on the other. Approving runs the same
 * chain the console runs. Nothing else about the fest is on this page.
 */

// Which counter this page is: the scan counters live on the volunteer host,
// the payment checks on the verification host.
const HOST = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : ''
const IS_VERIFY_HOST = HOST.startsWith('verification.')
const HOST_DUTIES = IS_VERIFY_HOST
  ? [{ id: 'payments', text: 'Payments to check' }]
  : [
      { id: 'entry', text: 'Entry' },
      { id: 'food', text: 'Food' },
      { id: 'arena', text: 'Arena' },
    ]
const ALL_DUTIES = [
  { id: 'entry', text: 'Entry' },
  { id: 'food', text: 'Food' },
  { id: 'arena', text: 'Arena' },
  { id: 'payments', text: 'Payments to check' },
]
const dutiesFor = (full) => (full ? ALL_DUTIES : HOST_DUTIES)

// A volunteer login carries one of four roles. The counter is not chosen on the
// desk any more: the role decides it, so a food volunteer cannot open the gate.
const DUTY_FOR_ROLE = { gate: 'entry', food: 'food', arena: 'arena', spot: 'spot' }
const ROLE_TEXT = { gate: 'Gate entry', food: 'Food token', arena: 'Arena', spot: 'Spot registration' }
// The desk's own heading, so a food volunteer is not told they scan passes.
const COUNTER_TITLE = {
  entry: 'Gate entry counter',
  food: 'Food token counter',
  arena: 'Arena counter',
  spot: 'Spot registration',
  payments: 'Payments to check',
}
const dutyForRole = (role) => DUTY_FOR_ROLE[String(role || '').toLowerCase()] || ''

// Each host admits only its own kind of account. A desk login cannot work the
// payment queue, and a verification login cannot open a scan counter.
const DESK_ROLES = ['volunteer', 'super_admin']
const VERIFY_ROLES = ['verifier', 'treasurer', 'joint_treasurer', 'super_admin']
const SHIFT_MS = 24 * 60 * 60 * 1000
const SHIFT_KEY = 'yk27.desk.since'
const shiftStarted = () => {
  try {
    return Number(localStorage.getItem(SHIFT_KEY) || 0)
  } catch {
    return 0
  }
}
const startShift = () => {
  try {
    if (!shiftStarted()) localStorage.setItem(SHIFT_KEY, String(Date.now()))
  } catch {
    /* private mode: the shift runs until the tab closes */
  }
}
const endShift = () => {
  try {
    localStorage.removeItem(SHIFT_KEY)
  } catch {
    /* nothing to clear */
  }
}
const shiftOver = () => {
  const since = shiftStarted()
  return since > 0 && Date.now() - since > SHIFT_MS
}

// src/config/fullAccess.json is the one list of accounts that may work every
// counter on either host. Add a line there; nothing else changes.
const FULL_ACCESS = new Set(
  (fullAccessList.fullAccess || []).map((row) => String(row.email || '').trim().toLowerCase()),
)
const isFullAccess = (email) => FULL_ACCESS.has(String(email || '').trim().toLowerCase())

const ALLOWED_ROLES = IS_VERIFY_HOST ? VERIFY_ROLES : DESK_ROLES
const WRONG_ROLE = IS_VERIFY_HOST
  ? 'This account is not a verification account.'
  : 'This account is not a volunteer account.'

const money = (value) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? `\u20b9${n.toLocaleString('en-IN')}` : '\u2014'
}

const when = (iso) => {
  if (!iso) return '\u2014'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '\u2014'
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const GOLD = '#F5D77F'
const LINE = 'rgba(197,155,60,0.35)'
const CARD = { background: 'linear-gradient(160deg, #1F0E2C 0%, #150A21 100%)', border: `1px solid ${LINE}`, borderRadius: '16px' }

const label = {
  fontFamily: "'Space Grotesk', 'Helvetica Neue', Arial, sans-serif",
  fontSize: '0.68rem',
  letterSpacing: '0.14em',
  textTransform: 'uppercase',
  color: '#C59B3C',
}

export default function VolunteerVerifyPage() {
  const [session, setSession] = useState(null)
  const [role, setRole] = useState(null)
  const [username, setUsername] = useState('')
  const [myName, setMyName] = useState('')
  const [myRegno, setMyRegno] = useState('')
  const [who, setWho] = useState(() => {
    try {
      const saved = sessionStorage.getItem('yk27.volunteer.who')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const [code, setCode] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [queue, setQueue] = useState([])
  const [openId, setOpenId] = useState('')
  const [note, setNote] = useState('')
  const [shot, setShot] = useState({})
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState(IS_VERIFY_HOST ? 'payments' : 'scan')
  // The counter is picked once at sign-in and kept with the session: one
  // volunteer, one job. The other counters are not shown at all.
  const [duty, setDuty] = useState(() => {
    try {
      return localStorage.getItem('yk27.desk.duty') || ''
    } catch {
      return ''
    }
  })
  const [dutyPick, setDutyPick] = useState(IS_VERIFY_HOST ? 'payments' : 'entry')
  // The volunteer login's own role, once we know it. Empty for committee and
  // shared logins, which keep the counter picker.
  // The role is remembered with the session, so a reload lands on the right
  // counter straight away instead of flashing the gate.
  const [volunteerRole, setVolunteerRole] = useState(() => {
    try {
      return rememberedVolunteerSession()?.role || ''
    } catch {
      return ''
    }
  })
  // The counter the desk actually shows: the login's role wins over anything
  // remembered on the device, and it is derived at render time so a race between
  // the sign-in and the role can never leave a spot login on the gate desk.
  const counter = dutyForRole(volunteerRole) || duty
  const fullAccess = isFullAccess(session?.email || usernameToEmail(username))
  // Each volunteer has their own login now, so a personal username needs no name
  // and register number. The old shared Volunteer_N logins still do.
  const typedUsername = String(username || '').trim()
  const sharedLogin = otpSent || typedUsername.includes('@') || typedUsername === ''

  // A login used on another device stops this desk: back to the sign-in screen,
  // with the reason, instead of a button that silently does nothing.
  useEffect(() => {
    const onEnded = () => {
      setSession(null)
      setRole(null)
      setVolunteerRole('')
      setDuty('')
      setTab('scan')
      setError(SESSION_ENDED)
      forgetVolunteerSession()
    }
    window.addEventListener('yk27:session-ended', onEnded)
    return () => window.removeEventListener('yk27:session-ended', onEnded)
  }, [])

  // The desk is its own page: the marketing header and footer would only get in
  // the way of a volunteer working through a queue.
  useEffect(() => {
    document.body.classList.add('volunteer-desk')
    const style = document.createElement('style')
    style.id = 'volunteer-desk-style'
    style.textContent = '.volunteer-desk .topbar, .volunteer-desk footer, .volunteer-desk .site-footer, .volunteer-desk canvas { display: none !important; }'
    document.head.appendChild(style)
    return () => {
      document.body.classList.remove('volunteer-desk')
      const existing = document.getElementById('volunteer-desk-style')
      if (existing) existing.remove()
    }
  }, [])

  const refresh = useCallback(async (active) => {
    const fresh = (await ensureFreshSession(active)) || active
    if (!fresh) return []
    setLoading(true)
    try {
      const rows = await listPendingPayments(fresh.access_token)
      setQueue(rows)
      return rows
    } catch (err) {
      setError(err.message || 'Could not load the queue.')
      return []
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const saved = loadSession()
    if (!saved) return
    if (shiftOver()) {
      ;(async () => {
        await signOut(saved).catch(() => {})
        setSession(null)
        setRole(null)
        setDuty('')
        endShift()
        setNotice('Your 24 hours at the desk are up. Sign in again to carry on.')
      })()
      return
    }
    startShift()
    setSession(saved)
    ;(async () => {
      try {
        const fresh = (await ensureFreshSession(saved)) || saved
        const row = await fetchMyRole(fresh.access_token)
        setRole(row?.role || null)
        if (row?.role) await refresh(fresh)
      } catch {
        setRole(null)
      }
    })()
  }, [refresh])

  const doSignIn = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (sharedLogin && (!myName.trim() || !myRegno.trim())) {
      setError('Put your name and your register number in, so the record shows who checked it.')
      return
    }
    const typed = String(username || '').trim()
    const mail = usernameToEmail(typed)
    if (!mail) {
      setError('Enter your volunteer username.')
      return
    }
    // A username with no "@" is one of the shared Volunteer_N logins. Those
    // accounts live on a local domain that cannot receive mail, so they sign in
    // with the password they were issued - the same one they have always used.
    const byPassword = !typed.includes('@')
    setBusy('signin')
    try {
      if (byPassword) {
        if (!password) {
          setError('Enter the password you were given with this username.')
          setBusy('')
          return
        }
        // The console makes volunteer accounts on volunteers.yuktitsm.com; the
        // oldest shared logins were made by hand on volunteers.yuktitsm.local.
        // Try the current one first, then the old one, so both still sign in.
        let next = null
        try {
          next = await signIn(mail, password)
        } catch (err) {
          if (String(typed).includes('@')) throw err
          next = await signIn(`${typed.toLowerCase()}@volunteers.yuktitsm.local`, password)
        }
        const row = await fetchMyRole(next.access_token)
        // A volunteer login made in the console is a real auth account but not a
        // console role, so it is checked against volunteer_logins instead.
        let volunteerRow = null
        if (!fullAccess && (!row || !ALLOWED_ROLES.includes(row.role))) {
          volunteerRow = await myVolunteerLogin(next.access_token)
          if (!volunteerRow || volunteerRow.active === false) {
            await signOut(next)
            throw new Error(WRONG_ROLE)
          }
        }
        setSession(next)
        setRole(row?.role || 'volunteer')
        setPassword('')
        // Mint this device's session: one live session per volunteer login.
        const desk = await startVolunteerDeskSession(next.access_token, typed)
        const role_ = desk?.role || volunteerRow?.role || ''
        setVolunteerRole(role_)
        // Set the counter here, in the same breath as the role: waiting for an
        // effect to notice left the desk on the gate counter now and then.
        const forced = dutyForRole(role_)
        if (forced) {
          setDuty(forced)
          setTab(forced === 'payments' ? 'payments' : 'scan')
          try {
            localStorage.setItem('yk27.desk.duty', forced)
          } catch {
            /* private mode */
          }
        }
        const person = {
          name: myName.trim() || typed.toLowerCase(),
          regno: myRegno.trim(),
          username: typed.toLowerCase(),
        }
        setWho(person)
        try {
          sessionStorage.setItem('yk27.volunteer.who', JSON.stringify(person))
        } catch {
          /* private mode: they retype it next time */
        }
        await refresh(next)
        return
      }
      if (!otpSent) {
        await requestEmailCode(mail)
        setOtpSent(true)
        setCode('')
        setNotice(`Code sent to ${mail}. Type it below.`)
        return
      }
      const next = await verifyEmailCode(mail, code)
      setSession(next)
      const row = await fetchMyRole(next.access_token)
      if (!fullAccess && (!row || !ALLOWED_ROLES.includes(row.role))) {
        await signOut(next)
        setSession(null)
        throw new Error(WRONG_ROLE)
      }
      setRole(row.role)
      setCode('')
      const person = {
        name: myName.trim() || username.trim().toLowerCase(),
        regno: myRegno.trim(),
        username: username.trim().toLowerCase(),
      }
      setWho(person)
      try {
        sessionStorage.setItem('yk27.volunteer.who', JSON.stringify(person))
      } catch {
        /* private mode: they retype it next time */
      }
      await refresh(next)
    } catch (err) {
      setError(err.message || 'Could not sign in.')
    } finally {
      setBusy('')
    }
  }

  useEffect(() => {
    if (!session || !role) return
    const forced = dutyForRole(volunteerRole)
    if (forced && forced !== duty) {
      // A remembered counter from another login never wins over this role.
      setDuty(forced)
      setTab(forced === 'payments' ? 'payments' : 'scan')
      try {
        localStorage.setItem('yk27.desk.duty', forced)
      } catch {
        /* private mode */
      }
      return
    }
    if (duty) return
    const picked = forced || dutyPick
    const finish = () => {
      startShift()
      setDuty(picked)
      setTab(picked === 'payments' ? 'payments' : 'scan')
      try {
        localStorage.setItem('yk27.desk.duty', picked)
      } catch {
        /* private mode: the pick lasts for this visit */
      }
    }
    recordDeskSignin({ duty: picked, name: myName || who?.name || '', regno: myRegno, host: HOST }, session.access_token)
      .then(finish)
      .catch(finish)
    // volunteerRole is in the list because the role arrives a moment after the
    // session does: without it the picker's default would win over the role.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, role, volunteerRole])

  const openDocket = async (docket) => {
    setError('')
    setNotice('')
    setNote('')
    setOpenId(openId === docket.reg_id ? '' : docket.reg_id)
    if (shot[docket.reg_id] || !docket.proof_path || !session) return
    try {
      const url = await proofUrlFor(docket.proof_path, session.access_token)
      setShot((prev) => ({ ...prev, [docket.reg_id]: url }))
    } catch {
      setShot((prev) => ({ ...prev, [docket.reg_id]: '' }))
    }
  }

  const approve = async (docket) => {
    setError('')
    setNotice('')
    setBusy(`approve:${docket.reg_id}`)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const result = await approvePayment(docket, note, fresh.access_token, who)
      if (!result.ok) {
        setError(result.error)
        return
      }
      const mailed = result.mail && result.mail.sent
      setNotice(
        mailed
          ? `${docket.code || docket.reg_id} approved. The pass is on its way to ${docket.email}.`
          : `${docket.code || docket.reg_id} approved. The pass was not mailed: ${result.mail?.reason || 'no mail provider'}.`,
      )
      setOpenId('')
      await refresh(fresh)
    } catch (err) {
      setError(err.message || 'The approval did not go through.')
    } finally {
      setBusy('')
    }
  }

  const reject = async (docket) => {
    if (!note.trim()) {
      setError('Say what is wrong before rejecting, so the delegate can fix it.')
      return
    }
    setError('')
    setNotice('')
    setBusy(`reject:${docket.reg_id}`)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await rejectPayment(docket.reg_id, note.trim(), fresh.access_token, who)
      setNotice(`${docket.code || docket.reg_id} rejected. The delegate will be told what to fix.`)
      setOpenId('')
      await refresh(fresh)
    } catch (err) {
      setError(err.message || 'The rejection did not go through.')
    } finally {
      setBusy('')
    }
  }

  /* ── signed out ─────────────────────────────────────────────── */

  if (!session || !role) {
    return (
      <div style={{ minHeight: '100vh', background: '#0b0514', color: '#EDE6F5', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
        <form onSubmit={doSignIn} style={{ ...CARD, padding: '28px', width: '100%', maxWidth: '380px' }}>
          <div style={label}>YUKTI &rsquo;27 &middot; TSM Madurai</div>
          <h1 style={{ fontSize: '1.5rem', margin: '6px 0 4px', color: GOLD }}>Volunteer desk</h1>
          <p style={{ color: '#b9aecb', fontSize: '0.86rem', margin: '0 0 20px' }}>
            Sign in with the username and password the committee gave you. Your counter opens with your role.
          </p>
          {volunteerRole ? (
            <p style={{ color: '#b9aecb', fontSize: '0.86rem', margin: '4px 0 12px' }}>
              Your counter: <strong style={{ color: GOLD }}>{ROLE_TEXT[volunteerRole] || volunteerRole}</strong>
              {' '}· it is set by your login, so there is nothing to choose here.
            </p>
          ) : (
            <>
              <div style={{ ...label, marginTop: '4px', marginBottom: '6px' }}>Which counter are you on?</div>
              <YuktiSelect
                ariaLabel="Which counter are you on?"
                value={dutyPick}
                onChange={(next) => setDutyPick(next)}
                style={{ marginBottom: '12px' }}
                options={dutiesFor(isFullAccess(usernameToEmail(username))).map((d) => ({ value: d.id, label: d.text }))}
              />
            </>
          )}
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            autoComplete="username"
            style={inputStyle}
          />
          {!otpSent && !String(username || '').includes('@') && (
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              type="password"
              autoComplete="current-password"
              style={{ ...inputStyle, marginTop: '10px' }}
            />
          )}
          {otpSent && (
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
              placeholder="Code from the mail"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              style={{ ...inputStyle, marginTop: '10px', letterSpacing: '0.35em' }}
            />
          )}
          <div style={{ color: '#b9aecb', fontSize: '0.78rem', margin: '10px 0 0' }}>
            {otpSent ? 'Type the code we mailed to your volunteer address.' : String(username || '').includes('@') ? 'We mail a sign-in code to that address.' : 'Use the password that came with your volunteer username.'}
          </div>
          {sharedLogin && (
            <>
              <div style={{ color: '#b9aecb', fontSize: '0.78rem', margin: '14px 0 8px' }}>
                The login is shared, so say who you are. This is what the sheet records.
              </div>
              <input
                value={myName}
                onChange={(e) => setMyName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
                style={inputStyle}
              />
              <input
                value={myRegno}
                onChange={(e) => setMyRegno(e.target.value)}
                placeholder="Register number"
                autoComplete="off"
                style={{ ...inputStyle, marginTop: '10px' }}
              />
            </>
          )}
          {error && <div style={{ color: '#ffb4a2', fontSize: '0.8rem', marginTop: '12px' }}>{error}</div>}
          <button type="submit" disabled={busy === 'signin'} style={buttonStyle}>
            {busy === 'signin' ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    )
  }

  /* ── signed in ──────────────────────────────────────────────── */

  return (
    <div style={{ minHeight: '100vh', background: '#0b0514', color: '#EDE6F5', padding: '28px 18px 60px' }}>
      <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px', flexWrap: 'wrap' }}>
          <div>
            <div style={label}>YUKTI &rsquo;27 &middot; TSM Madurai</div>
            <h1 style={{ fontSize: '1.6rem', margin: '6px 0 2px', color: GOLD }}>
              {tab === 'scan' ? COUNTER_TITLE[counter] || 'Gate scan' : 'Payments to check'}
            </h1>
            <div style={{ color: '#b9aecb', fontSize: '0.84rem' }}>
              {tab === 'scan'
                ? who
                  ? whoText(who) || 'volunteer'
                  : role === 'volunteer'
                    ? 'volunteer'
                    : role
                : `${queue.length} waiting \u00b7 ${who ? whoText(who) || 'volunteer' : role === 'volunteer' ? 'volunteer' : role}`}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button type="button" onClick={() => refresh(session)} style={{ ...buttonStyle, width: 'auto', marginTop: 0, padding: '10px 16px', background: 'transparent', border: `1px solid ${LINE}`, color: GOLD }}>
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut(session)
                forgetVolunteerSession()
                setVolunteerRole('')
                setSession(null)
                setRole(null)
                setDuty('')
                endShift()
                try {
                  localStorage.removeItem('yk27.desk.duty')
                } catch {
                  /* nothing to clear */
                }
                setQueue([])
                setWho(null)
                try {
                  sessionStorage.removeItem('yk27.volunteer.who')
                } catch {
                  /* nothing to clear */
                }
              }}
              style={{ ...buttonStyle, width: 'auto', marginTop: 0, padding: '10px 16px', background: 'transparent', border: `1px solid ${LINE}`, color: '#b9aecb' }}
            >
              Sign out
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', marginTop: '18px', flexWrap: 'wrap' }}>
          {(fullAccess
            ? [{ id: 'scan', text: 'Gate scan' }, { id: 'payments', text: 'Payments to check' }]
            : counter === 'payments'
              ? [{ id: 'payments', text: 'Payments to check' }]
              : [{ id: 'scan', text: counter ? `${counter.charAt(0).toUpperCase()}${counter.slice(1)} counter` : 'Gate scan' }]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                padding: '10px 18px',
                borderRadius: '999px',
                border: `1px solid ${tab === t.id ? GOLD : LINE}`,
                background: tab === t.id ? 'rgba(245,215,127,0.12)' : 'transparent',
                color: tab === t.id ? GOLD : '#b9aecb',
                fontWeight: 700,
                fontSize: '0.86rem',
                cursor: 'pointer',
              }}
            >
              {t.text}
            </button>
          ))}
        </div>

        {tab === 'scan' && counter === 'spot' && <SpotCounterDesk session={session} />}

        {tab === 'scan' && counter !== 'spot' && <GateScanDesk session={session} who={who} duty={fullAccess ? '' : counter} />}

        {tab === 'payments' && (
          <>
            {error && <div style={{ ...CARD, padding: '14px 16px', marginTop: '18px', borderColor: 'rgba(255,120,100,0.5)', color: '#ffb4a2', fontSize: '0.86rem' }}>{error}</div>}
            {notice && <div style={{ ...CARD, padding: '14px 16px', marginTop: '18px', borderColor: 'rgba(155,227,168,0.5)', color: '#9be3a8', fontSize: '0.86rem' }}>{notice}</div>}

            {queue.length === 0 && !loading && (
              <div style={{ ...CARD, padding: '22px', marginTop: '20px', color: '#b9aecb' }}>
                Nothing is waiting for a check right now. New payments appear here as delegates submit them.
              </div>
            )}

            <div style={{ display: 'grid', gap: '14px', marginTop: '20px' }}>
              {queue.map((docket) => {
                const open = openId === docket.reg_id
                const working = busy.endsWith(docket.reg_id)
                return (
                  <div key={docket.reg_id} style={{ ...CARD, padding: '18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '14px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ ...label, color: GOLD, letterSpacing: '0.1em' }}>{docket.code || docket.reg_id}</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 600, marginTop: '4px' }}>{docket.name}</div>
                        <div style={{ color: '#b9aecb', fontSize: '0.84rem', marginTop: '2px' }}>
                          {[docket.team_name, docket.college].filter(Boolean).join(' \u00b7 ') || '\u2014'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ color: GOLD, fontSize: '1.15rem', fontWeight: 700 }}>{money(docket.amount)}</div>
                        <div style={{ color: '#b9aecb', fontSize: '0.78rem' }}>submitted {when(docket.submitted_at)}</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '10px', marginTop: '14px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <button type="button" onClick={() => openDocket(docket)} style={{ ...buttonStyle, width: 'auto', marginTop: 0, padding: '9px 16px', background: open ? 'transparent' : GOLD, color: open ? GOLD : '#0b0514', border: `1px solid ${GOLD}` }}>
                        {open ? 'Hide the check' : 'Check this payment'}
                      </button>
                    </div>

                    {open && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginTop: '16px' }}>
                        <div>
                          <div style={{ ...label, marginBottom: '8px' }}>What the delegate submitted</div>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                            <tbody>
                              {[
                                ['Code', docket.code],
                                ['Name', docket.name],
                                ['Team', docket.team_name],
                                ['College', docket.college],
                                ['Arena', (docket.arenas || []).map((a) => a.title).join(', ') || docket.event_title],
                                ['Participants', docket.participants],
                                ['Amount', money(docket.amount)],
                              ].map(([k, v]) => (
                                <tr key={k}>
                                  <td style={{ padding: '6px 0', color: '#b9aecb', width: '42%' }}>{k}</td>
                                  <td style={{ padding: '6px 0', color: '#EDE6F5', fontWeight: k === 'Code' || k === 'Amount' ? 700 : 400 }}>{v || '\u2014'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div>
                          <div style={{ ...label, marginBottom: '8px' }}>What the screenshot shows</div>
                          {shot[docket.reg_id] ? (
                            <a href={shot[docket.reg_id]} target="_blank" rel="noreferrer">
                              <img
                                src={shot[docket.reg_id]}
                                alt="Payment screenshot"
                                style={{ width: '100%', maxHeight: '540px', objectFit: 'contain', borderRadius: '12px', border: `1px solid ${LINE}`, background: '#0b0514' }}
                              />
                            </a>
                          ) : (
                            <div style={{ color: '#b9aecb', fontSize: '0.84rem', border: `1px dashed ${LINE}`, borderRadius: '12px', padding: '18px', textAlign: 'center' }}>
                              {docket.proof_path ? 'Loading the screenshot…' : 'No screenshot was attached to this payment.'}
                            </div>
                          )}
                          <div style={{ color: '#b9aecb', fontSize: '0.76rem', marginTop: '6px' }}>Tap the image to open it full size.</div>
                        </div>
                      </div>
                    )}

                    {open && (
                      <div style={{ marginTop: '16px', borderTop: `1px solid ${LINE}`, paddingTop: '14px' }}>
                        <div style={{ ...label, marginBottom: '8px' }}>Note (required to reject)</div>
                        <textarea
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          rows={2}
                          placeholder="What you saw, or what is wrong with this payment"
                          style={{ ...inputStyle, resize: 'vertical', minHeight: '58px' }}
                        />
                        <div style={{ display: 'flex', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            disabled={working}
                            onClick={() => approve(docket)}
                            style={{ ...buttonStyle, width: 'auto', marginTop: 0, padding: '11px 22px', background: '#9be3a8', color: '#0b0514' }}
                          >
                            {busy === `approve:${docket.reg_id}` ? 'Approving…' : 'Approve and send the pass'}
                          </button>
                          <button
                            type="button"
                            disabled={working}
                            onClick={() => reject(docket)}
                            style={{ ...buttonStyle, width: 'auto', marginTop: 0, padding: '11px 22px', background: 'transparent', border: '1px solid rgba(255,120,100,0.6)', color: '#ffb4a2' }}
                          >
                            {busy === `reject:${docket.reg_id}` ? 'Rejecting…' : 'Reject'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

const inputStyle = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.35)',
  background: 'rgba(255,255,255,0.04)',
  color: '#EDE6F5',
  fontSize: '0.92rem',
  outline: 'none',
  boxSizing: 'border-box',
}

const buttonStyle = {
  width: '100%',
  marginTop: '16px',
  padding: '12px 18px',
  borderRadius: '10px',
  border: 'none',
  background: GOLD,
  color: '#0b0514',
  fontWeight: 700,
  fontSize: '0.92rem',
  cursor: 'pointer',
}
