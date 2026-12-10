import fs from 'fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { SITE_ORIGIN } from './site.config.js'
import { buildEventSchema } from './src/seo/eventSchema.js'

/**
 * Writes the site origin into index.html (%SITE_ORIGIN%) and injects the
 * Event JSON-LD into the static <head>, so both exist without JavaScript.
 * One constant, so the host can never drift again.
 */
function siteHtmlPlugin() {
  let ldJson = ''
  return {
    name: 'yukti-site-html',
    configResolved() {
      const events = JSON.parse(fs.readFileSync(new URL('./public/events.json', import.meta.url), 'utf-8'))
      ldJson = JSON.stringify(buildEventSchema({ siteUrl: SITE_ORIGIN, events }))
    },
    transformIndexHtml(html) {
      return html
        .replaceAll('%SITE_ORIGIN%', SITE_ORIGIN)
        .replace('</head>', `    <script type="application/ld+json">${ldJson}</script>\n  </head>`)
    }
  }
}

export default defineConfig({
  plugins: [react(), siteHtmlPlugin()],
  server: {
    port: 3000,
    open: true,
  },
  optimizeDeps: {
    include: ['three', '@react-three/fiber', '@react-three/drei', 'gsap'],
  },
})
