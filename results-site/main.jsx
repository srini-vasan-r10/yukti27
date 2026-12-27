import React from 'react'
import { createRoot } from 'react-dom/client'
import ResultsCardsPage from '../src/pages/ResultsCardsPage'
import '../src/styles/global.css'
import '../src/styles/results-cards.css'

/**
 * The results site: one page, mounted on its own.
 *
 * Nothing else from the app comes with it - no hero, no robot, no menu - so
 * this build is small and has nothing to break. It reads the same results
 * source as the main site, so a result the committee posts shows here on the
 * next load without a deploy.
 */
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ResultsCardsPage />
  </React.StrictMode>,
)
