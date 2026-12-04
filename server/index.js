/**
 * Standalone server: serves the built app (dist/) and the API on one port.
 * Usage: npm run build && npm start   (reads .env automatically)
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { handleApi } from './api.js';

const PORT = Number(process.env.PORT || 8787);
const DIST = path.resolve('dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };

createServer((req, res) => {
  if (req.url.startsWith('/api/')) return handleApi(req, res);
  const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  let file = path.join(DIST, urlPath);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Tradebook running at http://localhost:${PORT}`));
