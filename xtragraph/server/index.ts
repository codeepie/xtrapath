import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAiHandler } from './ai.ts'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const ai = createAiHandler({ apiKey: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL })
const mime: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' }
const server = createServer(async (req, res) => {
  if (await ai(req, res)) return
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return }
  try {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
    if (pathname.startsWith('/api/')) { res.writeHead(404); res.end(); return }
    let path = resolve(root, `.${pathname}`)
    if (path !== root.slice(0, -1) && !path.startsWith(root.endsWith(sep) ? root : root + sep)) { res.writeHead(403); res.end(); return }
    try { if (!(await stat(path)).isFile()) path = resolve(root, 'index.html') } catch { if (!req.headers.accept?.includes('text/html')) throw Error(); path = resolve(root, 'index.html') }
    const body = await readFile(path)
    res.writeHead(200, { 'Content-Type': `${mime[extname(path)] ?? 'application/octet-stream'}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': extname(path) === '.html' ? 'no-cache' : 'public, max-age=3600' })
    res.end(req.method === 'HEAD' ? undefined : body)
  } catch { res.writeHead(404); res.end('Not found. Run npm run build before starting the server.') }
})
const port = Number(process.env.PORT || 3000)
server.requestTimeout = 45000
server.headersTimeout = 15000
server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`XtraGraph running at http://${process.env.HOST || '127.0.0.1'}:${port}`))
