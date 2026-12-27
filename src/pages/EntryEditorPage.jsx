import React, { useEffect, useState } from 'react'
import ResultsGate from '../components/ResultsGate'
import ResultsEntryPage from './ResultsEntryPage'
import ConsoleBell from '../components/ConsoleBell'
import EntryDetails from '../components/EntryDetails'
import { signOut } from '../utils/supabaseAuth'

/**
 * YUKTI '27 — the entry desk, at entry.yuktitsm.com.
 *
 * The three things the committee changes while the fest runs, in one place and
 * without a deploy: who won what, what the bell says, and where and when each
 * arena happens. Every save writes the same row the live site already reads, so
 * a save is live on the next load of results.yuktitsm.com, the winners deck and
 * the home page.
 *
 * It is the super admin's desk. The gate asks for the console's own email and
 * password, then checks the account's role: a committee member who is not the
 * super admin gets the door.
 */

const TABS = [
  { id: 'results', label: 'Results' },
  { id: 'bell', label: 'Bell' },
  { id: 'details', label: 'Details' },
]

const BLURB = {
  results: 'Pick an arena, set the winner and the runner-up, save. Empty places stay "To be announced".',
  bell: 'Write a notice, publish it, take it down. The bell on the site picks it up within a minute.',
  details: 'Each arena\u2019s day, time and venue, and the partner strip on the home page.',
}

export default function EntryEditorPage() {
  const [session, setSession] = useState(null)
  const [tab, setTab] = useState('results')

  useEffect(() => {
    document.title = 'YUKTI Entry Desk'
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'robots')
    meta.setAttribute('content', 'noindex, nofollow, noarchive, nosnippet')
    document.head.appendChild(meta)
    document.body.classList.add('ee-open')
    return () => {
      if (meta.parentNode) meta.parentNode.removeChild(meta)
      document.body.classList.remove('ee-open')
    }
  }, [])

  return (
    <ResultsGate
      requireSuperAdmin
      onSession={setSession}
      kicker="YUKTI ’27 · Entry desk"
      title="Sign in to update the site"
      note="This desk is the super admin's. Use the same email and password as the committee console."
    >
      <div className="ee-page">
        <header className="ee-head">
          <div>
            <span className="ee-kicker">YUKTI ’27 · Entry desk</span>
            <h1 className="ee-title">Update the site</h1>
            <p className="ee-sub">Everything you save here is on the live site on its next load. Nothing here needs a deploy.</p>
          </div>
          <div className="ee-who">
            <span className="ee-who-mail">{session?.user?.email || session?.email || ''}</span>
            <button
              type="button"
              className="ee-signout"
              onClick={async () => {
                await signOut(session)
                window.location.reload()
              }}
            >
              Sign out
            </button>
          </div>
        </header>

        <nav className="ee-tabs" aria-label="What to update">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`ee-tab${tab === entry.id ? ' is-on' : ''}`}
              aria-current={tab === entry.id ? 'page' : undefined}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </nav>

        <p className="ee-blurb">{BLURB[tab]}</p>

        <div className="ee-body">
          {tab === 'results' && <ResultsEntryPage embedded />}
          {tab === 'bell' && <ConsoleBell session={session} />}
          {tab === 'details' && <EntryDetails session={session} />}
        </div>
      </div>
    </ResultsGate>
  )
}
