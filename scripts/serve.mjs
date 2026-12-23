// @ts-check
// Serves a finished build the way GitHub Pages does, for the browser tests.
// usage: node scripts/serve.mjs <folder> <port> <base path>
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const [folder = 'dist', port = '4331', base = '/'] = process.argv.slice(2);
const root = resolve(folder);
/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
};

createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  /** @param {number} status @param {string} file */
  const send = async (status, file) => {
    const body = await readFile(file);
    response.writeHead(status, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  };
  try {
    if (!path.startsWith(base)) throw new Error('outside the base path');
    let file = join(root, normalize(`/${path.slice(base.length)}`));
    if ((await stat(file)).isDirectory()) {
      if (!path.endsWith('/')) {
        response.writeHead(301, { Location: `${path}/` }).end();
        return;
      }
      file = join(file, 'index.html');
    }
    await send(200, file);
  } catch {
    await send(404, join(root, '404.html')).catch(() => response.writeHead(404).end());
  }
}).listen(Number(port), 'localhost');
