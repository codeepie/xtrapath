import http from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAiMiddleware } from './ai.mjs';

const defaultDist = fileURLToPath(new URL('../dist/', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};
const inside = (root, candidate) => candidate === root || candidate.startsWith(root + path.sep);

export function createAppServer({ env = process.env, fetchImpl = fetch, distDir = defaultDist } = {}) {
  const ai = createAiMiddleware({ env, fetchImpl });
  async function serve(req, res) {
    const end = (status, message) => {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      res.end(message);
    };
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
    catch { return end(400, 'Invalid path.'); }
    if (pathname === '/api' || pathname.startsWith('/api/')) return end(404, 'Not found.');
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.setHeader('Allow', 'GET, HEAD');
      return end(405, 'Method not allowed.');
    }
    if (pathname.includes('\0') || pathname.includes('\\') ||
        pathname.split('/').some(segment => segment === '..' || segment.startsWith('.'))) {
      return end(403, 'Forbidden.');
    }
    try {
      const root = await realpath(distDir);
      let candidate = path.resolve(root, '.' + pathname);
      if (!inside(root, candidate)) return end(403, 'Forbidden.');
      let info;
      try {
        candidate = await realpath(candidate);
        if (!inside(root, candidate)) return end(403, 'Forbidden.');
        info = await stat(candidate);
      } catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
      }
      if (!info?.isFile()) {
        if (path.extname(pathname)) return end(404, 'Not found.');
        candidate = await realpath(path.join(root, 'index.html'));
        if (!inside(root, candidate)) return end(403, 'Forbidden.');
        info = await stat(candidate);
        if (!info.isFile()) return end(404, 'Not found.');
      }
      res.writeHead(200, {
        'Content-Type': mime[path.extname(candidate).toLowerCase()] || 'application/octet-stream',
        'Content-Length': info.size, 'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') return res.end();
      const stream = createReadStream(candidate);
      stream.on('error', () => res.destroy());
      res.once('close', () => stream.destroy());
      stream.pipe(res);
    } catch { return end(404, 'Not found.'); }
  }
  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    Promise.resolve(ai(req, res, () => serve(req, res))).catch(() => {
      if (res.headersSent) res.destroy();
      else { res.writeHead(500); res.end('Internal server error.'); }
    });
  });
  server.requestTimeout = 35_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5000;
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  createAppServer().listen(port, process.env.HOST || '127.0.0.1');
}
