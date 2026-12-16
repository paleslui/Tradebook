/**
 * Production server: serves the built app (dist/) and the API on one port.
 * Usage: npm run build && npm start   (reads .env automatically; in Docker the env comes from compose)
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { handleApi } from './api.js';

const PORT = Number(process.env.PORT || 8787);
const DIST = path.resolve('dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  if (req.url.startsWith('/api/')) return handleApi(req, res);

  const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  let file = path.join(DIST, urlPath);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  // Hashed build assets never change; index.html must always be fresh.
  res.setHeader('Cache-Control', urlPath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Tradebook running on port ${PORT}`));
