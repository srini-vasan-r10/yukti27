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
  build: {
    rollupOptions: {
      output: {
        // Three groups only: app code stays small, React and three keep their
        // own long-lived chunks, and everything else follows its route.
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/node_modules[\\/]three[\\/]/.test(id)) return 'vendor-three'
          if (/node_modules[\\/](react|react-dom|scheduler|react-helmet-async)[\\/]/.test(id)) return 'vendor-react'
          if (/node_modules[\\/]gsap[\\/]/.test(id)) return 'vendor-gsap'
        }
      }
    }
  },
  server: {
    port: 3000,
    open: true,
  },
  optimizeDeps: {
    include: ['three', '@react-three/fiber', '@react-three/drei', 'gsap'],
  },
})
