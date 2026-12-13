#!/usr/bin/env node
/**
 * serve.mjs — a tiny static server for the development copy in src/.
 *
 * Usage:  node scripts/serve.mjs [port]   →  http://localhost:5173/
 *
 * The published build does not need this: dist/africa-atlas.html opens by
 * double-click. This is only so the un-bundled src/ copy can fetch data/*.json.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || 5173);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
};

createServer(async (req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = url === '/' ? '/src/index.html' : (url.startsWith('/data/') ? url : '/src' + url);
  try {
    const buf = await readFile(join(ROOT, rel));
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] || 'application/octet-stream' });
    res.end(buf);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found: ' + rel);
  }
}).listen(PORT, () => console.log(`cairo-atlas dev server → http://localhost:${PORT}/`));
