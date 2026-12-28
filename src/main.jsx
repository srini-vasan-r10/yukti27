import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { cachedAdminConsolePath, loadAdminConsolePath } from './utils/siteConfig'
import './styles/global.css'
import './styles/hero-fit.css'
import './styles/polish.css'
import './styles/winners-deck.css'
import './styles/results-cards.css'
import './styles/results-entry.css'
import './styles/entry-editor.css'
import './styles/hackathon-glitch.css'
import './styles/merge.css'

const root = createRoot(document.getElementById('root'))

/**
 * The service worker exists for one reason: a delegate pass must open in a
 * hall with no signal. It caches only what draws a page, never the registry,
 * so a gate check can never be answered from a stale copy.
 */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

/**
 * A deploy replaces every hashed file, so a page served a moment before it can
 * ask for a file that no longer exists and render nothing at all. Reload once
 * to pick up the new files. The marker is only cleared after a page has actually
 * rendered, so a second failure does not loop.
 */
const CHUNK_RELOAD_KEY = 'yukti_chunk_reload'
const CHUNK_FAILURE = /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i

function reloadOnceOnChunkFailure(detail) {
  if (!CHUNK_FAILURE.test(String(detail || ''))) return
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY)) return
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
  } catch {
    return
  }
  window.location.reload()
}

window.addEventListener('error', (event) => {
  reloadOnceOnChunkFailure(event.message || (event.error && event.error.message))
})
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason
  reloadOnceOnChunkFailure(reason && (reason.message || reason.name))
})

/**
 * A password-reset link lands on whichever host Supabase has as the site URL,
 * and the form that reads the recovery token lives on the console path. So the
 * token is carried there before anything renders. Nothing else uses this: the
 * hash only exists on a recovery link, and a normal page has none.
 */
async function boot() {
  const hash = window.location.hash || ''
  if (/type=recovery/.test(hash)) {
    const path = cachedAdminConsolePath() || (await loadAdminConsolePath())
    const here = window.location.pathname.replace(/\/+$/, '')
    if (path && !here.startsWith(path)) {
      window.location.replace(`${window.location.origin}${path}${hash}`)
      return
    }
  }

  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )

  // The page is up, so the files it asked for were there: allow the next deploy
  // to reload once again. The delay covers files a first paint still fetches.
  window.setTimeout(() => {
    try {
      sessionStorage.removeItem(CHUNK_RELOAD_KEY)
    } catch {
      /* private mode: the marker simply stays for this tab */
    }
  }, 10000)
}

boot()
