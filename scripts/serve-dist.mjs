import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const root = 'dist'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' }
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  let f = path.join(root, decodeURIComponent(u.pathname))
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html')
  const body = fs.readFileSync(f)
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  res.end(body)
}).listen(5201, '0.0.0.0', () => console.log('serving dist on 5201'))
