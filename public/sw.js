/**
 * YUKTI '27 — a small service worker, only so a delegate pass opens without
 * signal.
 *
 * It caches what a page needs to draw itself: the HTML, the hashed bundles,
 * the fonts and the pass artwork. It never caches the registry, the console
 * or the functions, so a gate check can never be answered from a stale copy.
 *
 * Strategy: for page loads and static files, answer from the cache straight
 * away and refresh it in the background (stale-while-revalidate). Everything
 * else goes to the network untouched.
 */
const CACHE = 'yukti-static-v1'
const PRECACHE = ['/', '/index.html', '/pass']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => undefined))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const CACHEABLE = /\.(?:js|css|woff2?|ttf|png|jpe?g|webp|svg|ico|json)$/i

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  // Never answer a data call from the cache: the desk, the console and the
  // bell all need the truth.
  if (/\/(rest|auth|functions|storage)\/v1\//.test(url.pathname)) return
  if (url.pathname.startsWith('/api/')) return

  const isPage = req.mode === 'navigate'
  const isAsset = CACHEABLE.test(url.pathname)
  if (!isPage && !isAsset) return

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: isPage })
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone()).catch(() => undefined)
          return res
        })
        .catch(() => null)

      if (cached) {
        event.waitUntil(network.then(() => undefined))
        return cached
      }

      const fresh = await network
      if (fresh) return fresh

      // Offline and nothing cached for this page: fall back to the shell, so
      // the app can still route to the pass on its own.
      if (isPage) {
        const shell = await cache.match('/index.html')
        if (shell) return shell
      }
      return new Response('', { status: 504, statusText: 'offline' })
    }),
  )
})
