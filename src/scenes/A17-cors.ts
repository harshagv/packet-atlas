import type { PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header } from './shared';

/*
  A17: what does CORS actually block?

  The order follows the Fetch standard and CSP level 3. Headers and console messages were
  compared with curl and Chrome in a private lab on 2026-12-23.
*/

const PAGE = 'https://app.example.com';
const API = 'https://api.example.com/account';

const http = (name: string, tag: string, from: string, at: string, fields: Record<string, string>, status?: 'dropped'): PacketState => ({
  name,
  tag,
  layer: 'l7',
  from,
  at,
  headers: { l7: header(name, 'HTTP', fields) },
  ...(status ? { status } : {}),
});

const rules = (rows: Record<string, [string, string, ('hit' | 'bad')?] | null>): Patch<SceneState> => ({
  tables: {
    rules: {
      rows: Object.fromEntries(Object.entries(rows).map(([id, row]): [string, TableRow | null] => [id, row && { cells: [row[0], row[1]], ...(row[2] ? { tone: row[2] } : {}) }])),
    },
  },
});

const works: Step[] = [
  {
    id: 'call',
    title: 'A page calls another origin',
    caption: 'A script on `https://app.example.com` wants to change data at `https://api.example.com`. An origin is scheme, host and port together. These two differ in the host, so the browser gets careful.',
    focus: { actors: ['page', 'rules'], packet: 'c' },
    set: { packets: { c: http('Call from the script', 'PUT', 'page', 'rules-in', { Method: 'PUT', URL: API, 'Content-Type': 'application/json' }) }, actors: { page: { note: 'Wants to save' } } },
  },
  {
    id: 'preflight',
    title: 'The browser asks for permission first',
    caption: 'A PUT with JSON is something that an ordinary link or form could never send. So the browser sends an OPTIONS request before it. This question is called a preflight. The script does not see it.',
    focus: { actors: ['rules', 'api'], packet: 'o' },
    set: { packets: { c: null, o: http('Preflight', 'OPT', 'rules-api', 'api', { Method: 'OPTIONS', Origin: PAGE, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type' }) }, actors: { rules: { note: 'Asks before sending' } } },
  },
  {
    id: 'allowed',
    title: 'The server lists what it allows',
    caption: 'It names the origin and the methods. This is a statement by the server. The one who acts on it is the browser.',
    focus: { actors: ['api', 'rules'], packet: 'a' },
    set: {
      packets: { o: null, a: http('Preflight answer', '204', 'api', 'rules-api', { Status: '204', 'Access-Control-Allow-Origin': PAGE, 'Access-Control-Allow-Methods': 'GET, PUT', 'Access-Control-Max-Age': '600' }) },
      ...rules({ origin: ['Allow-Origin', 'app.example.com', 'hit'], methods: ['Allow-Methods', 'GET, PUT', 'hit'] }),
      actors: { rules: { note: 'Origin and method fit' } },
    },
  },
  {
    id: 'request',
    title: 'Now the real request is sent',
    caption: 'The browser adds an `Origin` header that the script cannot change. The server does the work. For the next ten minutes no new preflight is needed, because the answer said `Max-Age: 600`.',
    focus: { actors: ['rules', 'api'], packet: 'r' },
    set: { packets: { a: null, r: http('Request', 'PUT', 'rules-api', 'api', { Method: 'PUT', Origin: PAGE, URL: API }) }, actors: { api: { note: 'Saved' } } },
  },
  {
    id: 'readable',
    title: 'The script may read the answer',
    caption: 'The answer carries `Access-Control-Allow-Origin` as well, so the browser hands it to the script. The header is needed on every answer, not only on the preflight.',
    focus: { actors: ['rules', 'page'], packet: 'd' },
    set: { packets: { r: null, d: http('Answer', '200', 'rules-in', 'page', { Status: '200', 'Access-Control-Allow-Origin': PAGE }) }, actors: { page: { note: 'Got the answer', tone: 'ok' }, rules: { note: 'Handed over' } } },
  },
];

const missing: Step[] = [
  {
    id: 'sent',
    title: 'A plain GET needs no permission',
    caption: 'Links, images and forms have always been able to send such requests to other sites. So the browser does not ask first. It adds the `Origin` header and sends the request.',
    focus: { actors: ['rules', 'api'], packet: 'r' },
    set: { packets: { r: http('Request', 'GET', 'rules-api', 'api', { Method: 'GET', Origin: PAGE, URL: API }) }, actors: { page: { note: 'Wants to read data' }, rules: { note: 'Sends it at once' } } },
  },
  {
    id: 'answered',
    title: 'The server answers with the data',
    caption: 'It did all the work and sent status 200. But the answer has no `Access-Control-Allow-Origin` header. Nobody configured it.',
    focus: { actors: ['api', 'rules'], packet: 'a' },
    set: {
      packets: { r: null, a: http('Answer', '200', 'api', 'rules-api', { Status: '200', 'Access-Control-Allow-Origin': 'missing', Body: '{"balance": 120}' }) },
      ...rules({ origin: ['Allow-Origin', 'missing', 'bad'] }),
      actors: { api: { note: 'Answered with 200' } },
    },
  },
  {
    id: 'withheld',
    title: 'The browser keeps it from the script',
    caption: 'The data is already on your computer. The browser refuses to hand it over, and the script gets only "Failed to fetch". The reason is in the console, not in the error that the script sees.',
    focus: { actors: ['rules', 'page'], packet: 'a' },
    set: { packets: { a: { status: 'dropped' } }, actors: { rules: { note: 'Withholds the answer', tone: 'bad' }, page: { note: 'Failed to fetch', tone: 'bad' } } },
  },
  {
    id: 'meaning',
    title: 'So CORS did not protect the server',
    caption: 'The request arrived and was carried out. CORS protects what a user’s browser can read. It does not stop a request with side effects, and it means nothing to `curl` or to another server.',
    focus: { actors: ['api'] },
    set: { packets: { a: null }, actors: { api: { note: 'Did the work anyway' } } },
  },
  {
    id: 'confirm',
    title: 'Send the Origin header yourself',
    caption: "Run `curl -i -H 'Origin: https://app.example.com' https://api.example.com/account`. You see the data, because curl has no such rule. If `access-control-allow-origin` is missing, fix the server, not the page.",
    focus: { actors: ['api'] },
  },
];

const csp: Step[] = [
  {
    id: 'injected',
    title: 'A comment contains a script',
    caption: 'The site forgot to clean up a comment before showing it. Now the page contains `<script src="https://other.example/x.js">`. This is cross-site scripting (XSS).',
    focus: { actors: ['page'] },
    set: { actors: { page: { note: 'Injected script', tone: 'bad' } } },
  },
  {
    id: 'same-rights',
    title: 'It would run with your rights',
    caption: 'A script belongs to the page that loads it, not to the site it comes from. It could read the page and act as the user. The same-origin policy and CORS do not help: it is already inside.',
    focus: { actors: ['page', 'other'] },
    set: { actors: { other: { note: 'Offers x.js' } } },
  },
  {
    id: 'blocked',
    title: 'The policy says: only our own scripts',
    caption: "The page came with the header `Content-Security-Policy: script-src 'self'`. The browser compares the address with that list and does not even send the request.",
    focus: { actors: ['rules', 'page'], packet: 's' },
    set: {
      packets: { s: http('Request for a script', 'GET', 'page', 'rules-in', { URL: 'https://other.example/x.js', Result: 'blocked before it was sent' }, 'dropped') },
      ...rules({ script: ['script-src', "'self'", 'hit'] }),
      actors: { rules: { note: 'Blocked by CSP' }, other: { note: 'Was never asked' } },
    },
  },
  {
    id: 'second-line',
    title: 'A second line of defence',
    caption: "The same policy also stops scripts written directly into the page, unless you allow them with `'unsafe-inline'`. It does not repair the bug. Escape what users write first, and let CSP catch what you missed.",
    focus: { actors: ['rules', 'page'] },
    set: { packets: { s: null } },
  },
  {
    id: 'confirm',
    title: 'Is the policy really sent?',
    caption: 'Run `curl -sI https://app.example.com/ | grep -i content-security-policy`. In the browser, the console lists everything that was blocked. Start with the report-only header to see what would break.',
    focus: { actors: ['rules'] },
  },
];

export const A17: Scene = {
  id: 'A17',
  title: 'CORS and CSP',
  question: 'What does CORS actually block?',
  views: [
    {
      id: 'browser',
      label: 'Inside the browser',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 320 }, { w: 358, h: 494 }),
        groups: [{ id: 'browser', name: 'The user’s browser', box: both({ x: 0, y: 0, w: 652, h: 320 }, { x: 0, y: 0, w: 358, h: 352 }) }],
        actors: [
          { id: 'page', name: 'Page', icon: 'browser', role: 'app.example.com', box: both({ x: 14, y: 106, w: 224, h: 130 }, { x: 10, y: 32, w: 338, h: 80 }) },
          { id: 'rules', name: 'Browser rules', icon: 'resolver', role: 'applied for every page', box: both({ x: 336, y: 36, w: 302, h: 270 }, { x: 10, y: 156, w: 338, h: 186 }) },
          { id: 'api', name: 'API server', icon: 'server', role: 'api.example.com', box: both({ x: 776, y: 14, w: 224, h: 130 }, { x: 0, y: 404, w: 172, h: 90 }) },
          { id: 'other', name: 'Another site', icon: 'server', role: 'other.example', box: both({ x: 776, y: 176, w: 224, h: 130 }, { x: 186, y: 404, w: 172, h: 90 }) },
        ],
        places: {
          page: both({ x: 238, y: 212 }, { x: 290, y: 112 }),
          'rules-in': both({ x: 336, y: 212 }, { x: 290, y: 156 }),
          'rules-api': both({ x: 638, y: 79 }, { x: 86, y: 342 }),
          api: both({ x: 776, y: 79 }, { x: 86, y: 404 }),
          'rules-other': both({ x: 638, y: 241 }, { x: 272, y: 342 }),
          other: both({ x: 776, y: 241 }, { x: 272, y: 404 }),
        },
        links: [
          { id: 'p', from: 'page', to: 'rules-in' },
          { id: 'a', from: 'rules-api', to: 'api' },
          { id: 'o', from: 'rules-other', to: 'other' },
        ],
        tables: [
          { id: 'rules', title: 'What the headers say', columns: ['Header', 'Value'], widths: both([0.46, 0.54], [0.46, 0.54]), box: both({ x: 348, y: 100, w: 278, h: 88 }, { x: 20, y: 212, w: 318, h: 78 }), capacity: 2, empty: 'Nothing to check yet' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'missing-header', label: 'Missing header', steps: missing },
        { id: 'csp', label: 'Injected script', steps: csp },
      ],
    },
  ],
};
