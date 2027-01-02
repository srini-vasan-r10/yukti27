import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import { downloadCsv } from '../utils/consoleExport'

/**
 * YUKTI '27 — the sent box.
 *
 * Every mail the site has sent, newest first: who it went to, what it said,
 * which template built it, which docket it belongs to, which provider carried
 * it and whether the provider took it. Opening a row draws the mail as it was
 * sent — the html in a sandboxed frame, the plain text beside it.
 *
 * Rows come from public.mail_log through mail_log_page() / mail_log_detail():
 * the table itself is closed, and a sign-in code is only readable by the super
 * admin (every other role sees the row and "code hidden"). The database
 * deletes a code row fifteen minutes after it was written.
 *
 * History: the rows marked "backfilled" were imported from the providers' own
 * logs, from the first mail ever sent from noreply@yuktitsm.com.
 */

const GOLD = '#F5D77F'
const DIM = '#b9aecb'
const CARD = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(197,155,60,0.22)', borderRadius: '14px', padding: '16px' }
const FIELD = {
  padding: '8px 11px', borderRadius: '9px', border: '1px solid rgba(197,155,60,0.28)',
  background: 'rgba(255,255,255,0.05)', color: '#f4eefb', fontSize: '0.88rem', fontFamily: 'inherit',
}
const BUTTON = {
  padding: '8px 14px', borderRadius: '9px', border: '1px solid rgba(245,215,127,0.6)',
  background: 'rgba(197,155,60,0.18)', color: GOLD, fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem',
}
const GHOST = {
  padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(197,155,60,0.35)',
  background: 'transparent', color: GOLD, cursor: 'pointer', fontSize: '0.78rem',
}

/** True on a phone: the list becomes cards, the filters stack. */
function useNarrow(breakpoint = 720) {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(`(max-width: ${breakpoint}px)`).matches : false)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`)
    const onChange = (e) => setNarrow(e.matches)
    mq.addEventListener('change', onChange)
    setNarrow(mq.matches)
    return () => mq.removeEventListener('change', onChange)
  }, [breakpoint])
  return narrow
}

const TEMPLATES = [
  ['', 'All mail'],
  ['signin-code', 'Sign-in code'],
  ['pass', 'Delegate pass'],
  ['receipt', 'Receipt'],
  ['reminder', 'Unpaid reminder'],
  ['announcement', 'Announcement'],
  ['quotation', 'Quotation'],
  ['video', 'Video mail'],
  ['docket-closed', 'Docket closed'],
  ['password-reset', 'Password reset'],
  ['manual', 'Manual'],
  ['other', 'Other'],
]

const LABELS = {
  'signin-code': 'Sign-in code',
  pass: 'Pass',
  receipt: 'Receipt',
  reminder: 'Reminder',
  announcement: 'Announcement',
  quotation: 'Quotation',
  video: 'Video',
  'docket-closed': 'Docket closed',
  'password-reset': 'Password reset',
  manual: 'Manual',
  other: 'Other',
}

function when(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
    timeZone: 'Asia/Kolkata',
  })
}

function csvCell(value) {
  const s = String(value == null ? '' : value)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

async function callRpc(name, body, token) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body || {}),
  })
  const raw = await res.text()
  if (!res.ok) {
    let message = `Could not read the sent box (HTTP ${res.status})`
    try {
      const parsed = JSON.parse(raw)
      if (parsed && parsed.message) message = parsed.message
    } catch { /* keep the status line */ }
    if (/committee_only/i.test(message)) message = 'This account is not on the committee list.'
    throw new Error(message)
  }
  return raw ? JSON.parse(raw) : null
}

export default function ConsoleMails({ session }) {
  const token = session?.access_token
  const narrow = useNarrow()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [template, setTemplate] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)
  const [detail, setDetail] = useState(null)
  const [view, setView] = useState('html')
  const [isSuperAdmin, setIsSuperAdmin] = useState(false)
  const [notice, setNotice] = useState('')
  const PAGE = 50
  const searchRef = useRef(null)

  const filters = useCallback(() => ({
    p_search: search.trim() || null,
    p_template: template || null,
    p_category: template === 'signin-code' || template === 'password-reset' ? 'otp' : null,
    p_from: from ? new Date(`${from}T00:00:00+05:30`).toISOString() : null,
    p_to: to ? new Date(`${to}T23:59:59+05:30`).toISOString() : null,
  }), [search, template, from, to])

  const load = useCallback(async (offset = 0) => {
    setBusy(offset ? 'more' : 'load')
    setError('')
    try {
      const answer = await callRpc('mail_log_page', { ...filters(), p_limit: PAGE, p_offset: offset }, token)
      const next = (answer && answer.rows) || []
      setRows((prev) => (offset ? [...prev, ...next] : next))
      setTotal(Number(answer?.total || 0))
      setIsSuperAdmin(Boolean(answer?.is_super_admin))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }, [filters, token])

  useEffect(() => { load(0) }, [load])

  const openRow = async (row) => {
    setOpen(row)
    setDetail(null)
    setView('html')
    setBusy('detail')
    try {
      const answer = await callRpc('mail_log_detail', { p_id: row.id }, token)
      setDetail(answer)
    } catch (err) {
      setError(err.message)
      setOpen(null)
    } finally {
      setBusy('')
    }
  }

  const exportCsv = async () => {
    setBusy('export')
    setError('')
    try {
      const f = filters()
      const answer = await callRpc('mail_log_export', {
        p_search: f.p_search, p_category: f.p_category, p_from: f.p_from, p_to: f.p_to,
      }, token)
      const list = Array.isArray(answer) ? answer : []
      const head = ['sent_at', 'to', 'subject', 'template', 'category', 'docket', 'provider', 'provider_message_id', 'status', 'error', 'backfilled']
      const body = list.map((r) => [
        when(r.created_at), r.to_email, r.subject, r.template, r.category, r.reg_id || '',
        r.provider, r.provider_message_id || '', r.status, r.error || '', r.backfilled ? 'yes' : '',
      ].map(csvCell).join(','))
      downloadCsv(`yukti-sent-mails-${new Date().toISOString().slice(0, 10)}.csv`, [head.join(','), ...body].join('\n'))
      setNotice(`Exported ${list.length} mail${list.length === 1 ? '' : 's'}.`)
      window.setTimeout(() => setNotice(''), 6000)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const statusDot = (row) => {
    const ok = row.status === 'sent'
    const colour = ok ? '#7ee2a8' : row.status === 'sending' ? GOLD : '#ff8f8f'
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: DIM, fontSize: '0.78rem' }}>
        <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: colour, display: 'inline-block' }} />
        {row.status || 'sent'}
      </span>
    )
  }

  const empty = !busy && !error && rows.length === 0
  const html = detail && (detail.body_html || '')
  const text = detail && (detail.body_text || '')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={CARD}>
        <div style={{
          display: 'flex', flexDirection: narrow ? 'column' : 'row', flexWrap: narrow ? 'nowrap' : 'wrap',
          gap: '10px', alignItems: narrow ? 'stretch' : 'flex-end',
        }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: narrow ? '0 0 auto' : '1 1 240px' }}>
            <span style={{ fontSize: '0.68rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: DIM }}>Search</span>
            <input
              ref={searchRef}
              style={FIELD}
              value={search}
              placeholder="recipient, subject or docket"
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') load(0) }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '0.68rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: DIM }}>Kind of mail</span>
            <select style={FIELD} value={template} onChange={(e) => setTemplate(e.target.value)}>
              {TEMPLATES.map(([value, label]) => <option key={value || 'all'} value={value}>{label}</option>)}
            </select>
          </label>
          <div style={{ display: narrow ? 'grid' : 'contents', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '0.68rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: DIM }}>From</span>
              <input type="date" style={{ ...FIELD, width: '100%', minWidth: 0 }} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '0.68rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: DIM }}>To</span>
              <input type="date" style={{ ...FIELD, width: '100%', minWidth: 0 }} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button style={{ ...BUTTON, flex: narrow ? '1 1 0' : undefined }} onClick={() => load(0)} disabled={busy === 'load'}>
              {busy === 'load' ? 'Reading…' : 'Apply'}
            </button>
            <button style={{ ...GHOST, flex: narrow ? '1 1 0' : undefined }} onClick={() => { setSearch(''); setTemplate(''); setFrom(''); setTo('') }}>Clear</button>
            <button
              style={{ ...GHOST, flex: narrow ? '1 1 100%' : undefined, padding: narrow ? '10px 14px' : GHOST.padding }}
              onClick={exportCsv}
              disabled={busy === 'export'}
            >
              {busy === 'export' ? 'Exporting…' : 'Export CSV'}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '10px', color: DIM, fontSize: '0.78rem' }}>
          <span>{total} mail{total === 1 ? '' : 's'}{rows.length < total ? ` · showing ${rows.length}` : ''}</span>
          <span>From noreply@yuktitsm.com · newest first</span>
          <span>{isSuperAdmin ? 'Sign-in codes are visible to you as super admin; the code is cleared fifteen minutes after sending, the row stays' : 'Sign-in codes are hidden from this role'}</span>
        </div>
        {notice && <div style={{ marginTop: '8px', color: GOLD, fontSize: '0.8rem' }}>{notice}</div>}
        {error && <div style={{ marginTop: '8px', color: '#ff9c9c', fontSize: '0.82rem' }}>{error}</div>}
      </div>

      <div style={{ ...CARD, padding: 0, overflow: 'hidden' }}>
        {!narrow && (
          <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr 130px 90px 92px', gap: '8px', padding: '10px 14px', borderBottom: '1px solid rgba(197,155,60,0.18)', color: DIM, fontSize: '0.68rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            <span>Sent</span>
            <span>To / subject</span>
            <span>Kind</span>
            <span>Provider</span>
            <span>Status</span>
          </div>
        )}
        {narrow && rows.map((row) => {
          const failed = row.status && row.status !== 'sent' && row.status !== 'sending'
          const note = row.code_hidden ? 'code hidden' : row.category === 'otp' && !row.body_available ? 'code cleared' : ''
          return (
            <button
              key={row.id}
              onClick={() => openRow(row)}
              style={{
                display: 'block', width: '100%', maxWidth: '100%', boxSizing: 'border-box', textAlign: 'left', padding: '12px 14px 12px 12px',
                background: 'transparent', border: 'none',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                borderLeft: `3px solid ${failed ? '#ff8f8f' : 'rgba(197,155,60,0.45)'}`,
                color: '#f4eefb', cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <span style={{ color: DIM, fontSize: '0.74rem' }}>{when(row.created_at)}</span>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem',
                  color: failed ? '#ff8f8f' : '#7ee2a8', fontWeight: 600,
                }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: failed ? '#ff8f8f' : '#7ee2a8' }} />
                  {row.status || 'sent'}
                </span>
              </span>
              <span style={{ display: 'block', marginTop: '6px', fontSize: '0.92rem', lineHeight: 1.35, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                {row.subject || '(no subject)'}
              </span>
              <span style={{ display: 'block', marginTop: '4px', color: DIM, fontSize: '0.78rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {row.to_email}{row.reg_id ? ` · ${row.reg_id}` : ''}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                <span style={{ color: GOLD, fontSize: '0.74rem', letterSpacing: '0.04em' }}>{LABELS[row.template] || row.template}</span>
                <span style={{ color: 'rgba(185,174,203,0.7)', fontSize: '0.72rem' }}>{row.provider}</span>
                {row.backfilled && <span style={{ color: 'rgba(185,174,203,0.7)', fontSize: '0.72rem' }}>· from provider log</span>}
                {note && <span style={{ color: 'rgba(185,174,203,0.7)', fontSize: '0.72rem' }}>· {note}</span>}
              </span>
            </button>
          )
        })}
        {!narrow && rows.map((row) => (
          <button
            key={row.id}
            onClick={() => openRow(row)}
            style={{
              display: 'grid', gridTemplateColumns: '150px 1fr 130px 90px 92px', gap: '8px', alignItems: 'center',
              width: '100%', textAlign: 'left', padding: '10px 14px', background: 'transparent',
              border: 'none', borderBottom: '1px solid rgba(255,255,255,0.05)', color: '#f4eefb',
              cursor: 'pointer', fontFamily: 'inherit', fontSize: '0.85rem',
            }}
          >
            <span style={{ color: DIM, fontSize: '0.78rem' }}>{when(row.created_at)}</span>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.subject || '(no subject)'}</span>
              <span style={{ display: 'block', color: DIM, fontSize: '0.76rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {row.to_email}{row.reg_id ? ` · ${row.reg_id}` : ''}{row.backfilled ? ' · from provider log' : ''}
                {row.code_hidden ? ' · code hidden' : row.category === 'otp' && !row.body_available ? ' · code cleared' : ''}
              </span>
            </span>
            <span style={{ color: GOLD, fontSize: '0.78rem' }}>{LABELS[row.template] || row.template}</span>
            <span style={{ color: DIM, fontSize: '0.78rem' }}>{row.provider}</span>
            <span>{statusDot(row)}</span>
          </button>
        ))}
        {empty && (
          <div style={{ padding: '22px 14px', color: DIM, fontSize: '0.86rem' }}>
            Nothing here yet. A mail appears the moment the site sends one.
          </div>
        )}
        {rows.length > 0 && rows.length < total && (
          <div style={{ padding: '12px 14px' }}>
            <button style={GHOST} onClick={() => load(rows.length)} disabled={busy === 'more'}>
              {busy === 'more' ? 'Loading…' : `Load ${Math.min(PAGE, total - rows.length)} more`}
            </button>
          </div>
        )}
      </div>

      {open && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(8,4,14,0.72)', zIndex: 60, display: 'flex', justifyContent: 'flex-end' }}
          onClick={() => { setOpen(null); setDetail(null) }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(760px, 100%)', height: '100%', overflowY: 'auto', background: '#140d1e',
              borderLeft: '1px solid rgba(197,155,60,0.3)', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div>
                <div style={{ color: GOLD, fontFamily: 'Georgia, serif', fontSize: '1.05rem' }}>{open.subject || '(no subject)'}</div>
                <div style={{ color: DIM, fontSize: '0.8rem', marginTop: '4px' }}>
                  To {open.to_email} · {when(open.created_at)} · {LABELS[open.template] || open.template} · {open.provider}
                  {open.reg_id ? ` · ${open.reg_id}` : ''}
                </div>
              </div>
              <button style={GHOST} onClick={() => { setOpen(null); setDetail(null) }}>Close</button>
            </div>

            {busy === 'detail' && <div style={{ color: DIM, fontSize: '0.85rem' }}>Opening the mail…</div>}

            {detail && (
              <>
                {detail.code_hidden ? (
                  <div style={{ ...CARD, color: DIM, fontSize: '0.85rem' }}>
                    This is a sign-in code. Only the super admin can read it, and the code itself is cleared
                    fifteen minutes after it was sent. The row stays, so the sent box shows the code went out.
                  </div>
                ) : detail.category === 'otp' && !detail.body_html && !detail.body_text ? (
                  <div style={{ ...CARD, color: DIM, fontSize: '0.85rem' }}>
                    The code in this mail was cleared fifteen minutes after it was sent, as agreed. The row stays
                    so the sent box always shows that a sign-in code went to this address at this minute.
                  </div>
                ) : detail.body_available === false ? (
                  <div style={{ ...CARD, color: DIM, fontSize: '0.85rem' }}>
                    The provider kept no copy of this mail's body, so only the recipient, subject and time are known.
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button style={view === 'html' ? BUTTON : GHOST} onClick={() => setView('html')}>As it was sent</button>
                      <button style={view === 'text' ? BUTTON : GHOST} onClick={() => setView('text')}>Plain text</button>
                    </div>
                    {view === 'html' ? (
                      html ? (
                        <iframe
                          title="The mail as it was sent"
                          sandbox=""
                          srcDoc={html}
                          style={{ width: '100%', height: '620px', border: '1px solid rgba(197,155,60,0.25)', borderRadius: '10px', background: '#fff' }}
                        />
                      ) : (
                        <div style={{ ...CARD, color: DIM, fontSize: '0.85rem' }}>This mail had no html part.</div>
                      )
                    ) : (
                      <pre style={{
                        ...CARD, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#eae2f6',
                        fontSize: '0.84rem', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', margin: 0,
                      }}>{text || '(no plain text part)'}</pre>
                    )}
                  </>
                )}

                <div style={{ ...CARD, fontSize: '0.8rem', color: DIM, display: 'grid', gap: '6px' }}>
                  <div><strong style={{ color: '#f4eefb' }}>From</strong> {detail.from_name || ''} &lt;{detail.from_email || 'noreply@yuktitsm.com'}&gt;</div>
                  <div><strong style={{ color: '#f4eefb' }}>To</strong> {detail.to_email}{detail.to_name ? ` (${detail.to_name})` : ''}</div>
                  <div><strong style={{ color: '#f4eefb' }}>Provider</strong> {detail.provider}{detail.provider_message_id ? ` · ${detail.provider_message_id}` : ''}</div>
                  <div><strong style={{ color: '#f4eefb' }}>Status</strong> {detail.status}{detail.error ? ` · ${detail.error}` : ''}</div>
                  <div><strong style={{ color: '#f4eefb' }}>Built by</strong> {LABELS[detail.template] || detail.template}{detail.backfilled ? ' · imported from the provider log' : ''}</div>
                  {Array.isArray(detail.attachments) && detail.attachments.length > 0 && (
                    <div>
                      <strong style={{ color: '#f4eefb' }}>Attached</strong>{' '}
                      {detail.attachments.map((a) => a.filename).filter(Boolean).join(', ') || `${detail.attachments.length} file(s)`}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
