// @ts-check
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Writes a service worker after the build, so lessons and search keep working offline.
 *
 * The worker stores the whole site (it is small). Pages are asked from the network
 * first, so readers never get stuck on an old version. Files under /_astro/ have a
 * hash in their name and never change, so those come from the cache.
 *
 * @returns {import('astro').AstroIntegration}
 */
export default function offline() {
  let base = '/';
  return {
    name: 'packet-atlas:offline',
    hooks: {
      'astro:config:done': ({ config }) => {
        base = config.base.endsWith('/') ? config.base : `${config.base}/`;
      },
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const files = (await readdir(root, { recursive: true, withFileTypes: true }))
          .filter((f) => f.isFile())
          .map((f) => relative(root, join(f.parentPath, f.name)).split(sep).join('/'))
          .filter(wanted)
          .sort();
        const hash = createHash('sha256');
        for (const file of files) hash.update(file).update(await readFile(join(root, file)));
        const urls = files.map((f) => base + f.replace(/(^|\/)index\.html$/, '$1'));
        const cache = `packet-atlas-${hash.digest('hex').slice(0, 12)}`;
        await writeFile(join(root, 'sw.js'), worker(cache, base, urls));
        logger.info(`sw.js stores ${urls.length} files as ${cache}`);
      },
    },
  };
}

/** @param {string} file */
const wanted = (file) =>
  /\.(html|css|js|json|svg|woff2)$/.test(file) && file !== 'sw.js' && !/(latin-ext|vietnamese|cyrillic|greek)/.test(file);

/** @param {string} cache @param {string} base @param {string[]} urls */
const worker = (cache, base, urls) => `const CACHE = ${JSON.stringify(cache)};
const BASE = ${JSON.stringify(base)};
const FILES = ${JSON.stringify(urls)};

addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'no-cache' })))).then(() => skipWaiting()),
  );
});

addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('packet-atlas-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => clients.claim()),
  );
});

addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  if (url.pathname.startsWith(BASE + '_astro/')) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
    return;
  }
  event.respondWith(
    fetch(request).catch(async () => {
      const hit = await caches.match(request, { ignoreSearch: true });
      if (hit) return hit;
      const fallback = request.mode === 'navigate' && (await caches.match(BASE + '404.html'));
      return fallback || Response.error();
    }),
  );
});
`;
