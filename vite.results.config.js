/**
 * The results site, built on its own.
 *
 * results.yuktitsm.com is a separate deploy target with its own project, so it
 * gets its own build: one page, the results cards, nothing else. It imports the
 * page and the styles from src/, so what deploys there is the same code the
 * main site already runs - there is no second copy to drift.
 *
 *   npm run build:results   ->  dist-results/
 */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Only what this page reads. The main site's public folder carries 29 MB of
 * video and 3D models that mean nothing here, so the results build copies the
 * two results files and the logo by hand instead of dragging the whole folder.
 */
const RESULTS_PUBLIC = [
  ['public/results.json', 'results.json'],
  ['public/results-sample.json', 'results-sample.json'],
  ['public/yukti-logo-128.webp', 'yukti-logo-128.webp'],
]

function resultsAssets() {
  let outDir = 'dist-results'
  return {
    name: 'yukti-results-assets',
    apply: 'build',
    configResolved(config) {
      // root is results-site, so resolve the output against it, not the cwd.
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      for (const [from, to] of RESULTS_PUBLIC) {
        try {
          copyFileSync(from, join(outDir, to))
        } catch {
          /* a missing optional file must not fail the build */
        }
      }
      writeFileSync(join(outDir, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://results.yuktitsm.com/sitemap.xml\n')
      writeFileSync(
        join(outDir, 'sitemap.xml'),
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://results.yuktitsm.com/</loc><changefreq>hourly</changefreq></url>\n</urlset>\n',
      )
    },
  }
}

export default defineConfig({
  root: 'results-site',
  publicDir: false,
  plugins: [react(), resultsAssets()],
  build: {
    outDir: '../dist-results',
    emptyOutDir: true,
    rollupOptions: {
      input: { index: 'index.html' },
    },
  },
})
