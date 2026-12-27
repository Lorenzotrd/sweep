// Shows the site on this Mac, with a list of addresses that lives only in memory.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { downloadHandler, forgetHandler } from '../lib/handlers.js'

const PORT = Number(process.env.PORT ?? 4173)
const ROOT = join(import.meta.dirname, '..')
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const { headers, redirects } = JSON.parse(await readFile(join(ROOT, 'vercel.json'), 'utf8'))
const rules = Object.fromEntries(headers[0].headers.map(({ key, value }) => [key, value]))

const kept = new Map()
const parts = {
  store: { keep: async (email, note) => { kept.set(email, note) }, forget: async (email) => { kept.delete(email) } },
  readZip: () => readFile(join(ROOT, 'files', 'Sweep.zip')),
  domainExists: async () => true,
  now: () => new Date(),
  log: console.error,
}
const api = { '/api/download': downloadHandler(parts), '/api/forget': forgetHandler(parts) }

async function answer(req) {
  const { pathname } = new URL(req.url, `http://localhost:${PORT}`)
  if (api[pathname] && req.method === 'POST') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    return api[pathname](new Request(`http://localhost${pathname}`, { method: 'POST', headers: { 'content-type': req.headers['content-type'] ?? '', 'accept-language': req.headers['accept-language'] ?? '' }, body: Buffer.concat(chunks) }))
  }
  const front = redirects.find(({ source }) => source === '/')
  if (pathname === '/' && new RegExp(`^${front.has[0].value}$`).test(req.headers['accept-language'] ?? '')) return new Response(null, { status: 307, headers: { location: front.destination } })
  const page = pathname === '/' ? '/index.html' : pathname
  const file = normalize(extname(page) ? page : `${page}.html`)
  try {
    return new Response(await readFile(join(ROOT, 'public', file)), { headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' } })
  } catch {
    return new Response('Introuvable', { status: 404 })
  }
}

createServer(async (req, res) => {
  const said = await answer(req)
  res.writeHead(said.status, { ...rules, ...Object.fromEntries(said.headers) })
  res.end(Buffer.from(await said.arrayBuffer()))
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`))
