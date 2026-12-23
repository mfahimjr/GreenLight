// Local server for `npm run dev`: serves public/ and runs api/*.js like Vercel does
// (req.body parsed from JSON, res.status().json()). No Vercel login needed.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  res.status = c => { res.statusCode = c; return res; };
  res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); return res; };
  try {
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5).replace(/[^a-z0-9-]/gi, '');
      const file = path.join(root, 'api', name + '.js');
      await fs.access(file).catch(() => { throw Object.assign(new Error('not found'), { code: 404 }); });
      const chunks = []; for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks).toString();
      req.body = raw && (req.headers['content-type'] || '').includes('json') ? JSON.parse(raw) : raw || undefined;
      const { default: handler } = await import(pathToFileURL(file).href);
      return await handler(req, res);
    }
    const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.join(root, 'public', path.normalize(rel));
    if (!file.startsWith(path.join(root, 'public'))) return res.status(403).end();
    const data = await fs.readFile(file).catch(() => { throw Object.assign(new Error('not found'), { code: 404 }); });
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch (e) {
    if (!res.headersSent) res.status(e.code === 404 ? 404 : 500).json({ error: e.code === 404 ? 'Not found' : 'Server error' });
    if (e.code !== 404) console.error(e);
  }
}).listen(PORT, () => console.log(`GreenLight on http://localhost:${PORT}`));
