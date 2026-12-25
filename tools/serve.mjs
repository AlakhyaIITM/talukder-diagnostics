// Tiny static file server (no dependencies). Usage: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
};

// The site-wide headers from _headers (the "/*" block), as Cloudflare Pages sends them. Locally the
// policy also lets the page reach a local Supabase (npm run test:local-ui) and any configured project.
async function siteHeaders() {
  const text = await readFile(join(ROOT, '_headers'), 'utf8').catch(() => '');
  const out = {}; let inAll = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) { inAll = line.trim() === '/*'; continue; }
    const m = inAll && line.match(/^\s+([\w-]+):\s*(.+)$/);
    if (m && m[1] !== 'Strict-Transport-Security') out[m[1]] = m[2];
  }
  const csp = out['Content-Security-Policy'];
  if (csp) {
    const local = 'http://127.0.0.1:54321 ws://127.0.0.1:54321 http://localhost:54321 ws://localhost:54321';
    out['Content-Security-Policy'] = csp.replace('connect-src', `connect-src ${local}`).replace('img-src', 'img-src http://127.0.0.1:54321 http://localhost:54321').replace(/; upgrade-insecure-requests/, '');
  }
  return out;
}

// demo: serve js/config.js with the Supabase keys blanked, so the site runs in demo mode
// (the browser tests use this; the real config points at the live project).
export function startServer(port = 0, { demo = false } = {}) {
  const site = siteHeaders();
  const server = createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = normalize(join(ROOT, p));
      if (!file.startsWith(ROOT) || /[\\/](node_modules|\.git|\.github|supabase|tests|tools|docs)[\\/]/.test(file.slice(ROOT.length))) { res.writeHead(404).end(); return; }
      if (!(await stat(file)).isFile()) throw new Error('not a file');
      const type = TYPES[extname(file)] || 'application/octet-stream';
      let body = await readFile(file);
      if (demo && p === '/js/config.js') body = Buffer.from(body.toString('utf8').replace(/(SUPABASE_URL|SUPABASE_ANON_KEY): '[^']*'/g, "$1: ''"));
      const headers = { ...(await site), 'Content-Type': type, 'Cache-Control': 'no-store' };
      // compress text like Cloudflare Pages does, so load-time measurements are realistic
      if (/text|javascript|json|svg|manifest/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        body = gzipSync(body); headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding';
      }
      res.writeHead(200, headers);
      res.end(body);
    } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = await startServer(Number(process.argv[2]) || 8080, { demo: process.argv.includes('--demo') });
  console.log(`Serving on http://127.0.0.1:${s.address().port}`);
}
