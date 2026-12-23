// @ts-check
// Checks the links in a finished build.
//   node scripts/check-links.mjs dist             internal links and anchors, fails on a broken one
//   node scripts/check-links.mjs dist --external  links to other sites, only warns
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { parse } from 'node-html-parser';

const root = process.argv[2] ?? 'dist';
const external = process.argv.includes('--external');
const base = `/${(process.env.BASE_PATH ?? '').replace(/^\/|\/$/g, '')}/`.replace('//', '/');

const files = (await readdir(root, { recursive: true })).filter((f) => f.endsWith('.html'));
/** @type {Map<string, { ids: Set<string>, links: string[] }>} */
const pages = new Map();
for (const file of files) {
  const html = parse(await readFile(join(root, file), 'utf8'));
  const url = base + relative('.', file).split(sep).join('/').replace(/(^|\/)index\.html$/, '$1');
  pages.set(url, {
    ids: new Set(html.querySelectorAll('[id]').map((e) => e.id)),
    links: html
      .querySelectorAll('[href], [src], [data-index], [component-url], [renderer-url]')
      .flatMap((e) => ['href', 'src', 'data-index', 'component-url', 'renderer-url'].map((a) => e.getAttribute(a)))
      .filter((v) => v !== undefined),
  });
}
/** @type {{ url: string }[]} */
const search = JSON.parse(await readFile(join(root, 'search.json'), 'utf8'));

/** @type {string[]} */
const problems = [];
/** @type {Map<string, string>} */
const outside = new Map();
let checked = 0;

/** @param {string} from @param {string} link */
async function check(from, link) {
  const url = new URL(link, `http://site${from}`);
  if (url.host !== 'site') {
    if (url.protocol.startsWith('http')) outside.set(url.href.replace(/#.*/, ''), from);
    return;
  }
  checked += 1;
  const page = pages.get(url.pathname);
  if (page) {
    const id = decodeURIComponent(url.hash.slice(1));
    if (id && !page.ids.has(id)) problems.push(`${from}: no "#${id}" on ${url.pathname}`);
    return;
  }
  const found = url.pathname.startsWith(base) && (await stat(join(root, url.pathname.slice(base.length))).then((s) => s.isFile(), () => false));
  if (!found) problems.push(`${from}: ${link} does not exist`);
}

for (const [from, page] of pages) for (const link of page.links) await check(from, link);
for (const doc of search) await check(`${base}search.json`, doc.url);

if (!external) {
  for (const problem of new Set(problems)) console.error(`✗ ${problem}`);
  console.log(`${checked} internal links on ${pages.size} pages, ${problems.length} broken`);
  process.exit(problems.length ? 1 : 0);
}

const results = await Promise.all(
  [...outside].map(async ([url, from]) => {
    try {
      const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'link-checker' } });
      return { url, from, status: response.status };
    } catch (error) {
      return { url, from, status: error instanceof Error ? error.name : 'failed' };
    }
  }),
);
for (const { url, from, status } of results) {
  if (status === 200) continue;
  // Many sites refuse robots. That says nothing about the link itself.
  const kind = status === 403 || status === 429 ? 'refused the check' : 'may be broken';
  console.log(`::warning::${url} (${from}) ${kind}: ${status}`);
}
console.log(`${results.length} external links, ${results.filter((r) => r.status === 200).length} answered 200`);
