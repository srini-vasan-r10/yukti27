import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { cachedAdminConsolePath, loadAdminConsolePath } from './utils/siteConfig'
import './styles/global.css'
import './styles/hero-fit.css'
import './styles/polish.css'

const root = createRoot(document.getElementById('root'))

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
}

boot()
