import type { HeaderState, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header } from './shared';

/*
  A15: what does a CDN save?

  Freshness and revalidation follow RFC 9111, and serving a stale copy RFC 5861. The two
  distances, 10 ms and 150 ms, are examples. Server time is left out to keep the sums easy.
*/

const FILE = '/logo.svg';
const V7 = '"v7"';

const http = (name: string, tag: string, from: string, at: string, fields: Record<string, string>): PacketState => ({
  name,
  tag,
  layer: 'l7',
  from,
  at,
  headers: { l7: header(name, 'HTTP', fields) satisfies HeaderState },
});

const ask = (path = FILE): PacketState => http('Request', 'GET', 'browser', 'edge-in', { Method: 'GET', Path: path });
const forward = (path = FILE, more: Record<string, string> = {}): PacketState => http('Request from the edge', 'GET', 'edge-out', 'origin', { Method: 'GET', Path: path, ...more });
const back = (tag: string, fields: Record<string, string>): PacketState => http('Answer from the origin', tag, 'origin', 'edge-out', { Status: tag, ...fields });
const deliver = (fields: Record<string, string>): PacketState => http('Answer to the browser', '200', 'edge-in', 'browser', { Status: '200', ...fields });

const PUBLIC = { 'Cache-Control': 'public, max-age=60', ETag: V7 };

const log = (id: string, file: string, time: string, by: string, tone?: 'hit' | 'bad'): Patch<SceneState>['tables'] => ({
  log: { rows: { [id]: { cells: [file, time, by], ...(tone ? { tone } : {}) } } },
});
const cache = (row: Patch<TableRow> | null): Patch<SceneState>['tables'] => ({ cache: { rows: { f: row } } });

const works: Step[] = [
  {
    id: 'request',
    title: 'The request goes to a server nearby',
    caption: 'A content delivery network (CDN) has servers in many cities, called edges. DNS or routing leads you to a close one. Here it is 10 ms away. The real server, the origin, is much further.',
    focus: { actors: ['browser', 'edge'], packet: 'q' },
    set: { packets: { q: ask() } },
  },
  {
    id: 'miss',
    title: 'Miss: the edge has no copy',
    caption: 'It has to ask the origin, 150 ms away. The first visitor pays for the whole distance, just as without a CDN.',
    focus: { actors: ['edge', 'origin'], packet: 'f' },
    set: { packets: { q: null, f: forward() }, actors: { edge: { note: 'Miss' }, origin: { note: '1 request' } } },
  },
  {
    id: 'store',
    title: 'The answer says how long it may be kept',
    caption: '`Cache-Control: public, max-age=60` allows any cache to keep the file for 60 seconds. The edge stores it and passes it on. This visitor waited 160 ms.',
    focus: { actors: ['origin', 'edge'], packet: 'r' },
    set: {
      packets: { f: null, r: back('200', PUBLIC), d: deliver(PUBLIC) },
      tables: { ...cache({ cells: ['logo.svg'], expires: 60 }), ...log('1', 'logo.svg', '160 ms', 'origin') },
      actors: { edge: { note: 'Stored a copy' } },
    },
  },
  {
    id: 'hit',
    title: 'Hit: the next visitor gets the copy',
    caption: '20 seconds later, somebody else in this city asks for the same file. The edge answers by itself in 10 ms. The origin does not even notice. That is the whole idea.',
    focus: { actors: ['edge', 'browser'], packet: 'd2' },
    set: {
      clock: 20,
      packets: { r: null, d: null, d2: deliver({ ...PUBLIC, Age: '20' }) },
      tables: log('2', 'logo.svg', '10 ms', 'edge', 'hit'),
      actors: { edge: { note: 'Hit', tone: 'ok' } },
    },
  },
  {
    id: 'stale',
    title: 'After 60 seconds the copy is stale',
    caption: 'The edge still has it, but may not use it without asking. It sends the version label (ETag) that it holds: "I have v7. Is that still right?"',
    focus: { actors: ['edge', 'origin'], packet: 'v' },
    set: { clock: 65, packets: { d2: null, v: forward(FILE, { 'If-None-Match': V7 }) }, actors: { edge: { note: 'Stale: asks first', tone: null }, origin: { note: '2 requests' } } },
  },
  {
    id: 'revalidated',
    title: '304: nothing has changed',
    caption: 'The answer has no body, so a large file costs almost nothing. The copy is fresh again. The visitor still waited 160 ms. With `stale-while-revalidate`, the edge may answer first and ask afterwards.',
    focus: { actors: ['origin', 'edge'], packet: 'n' },
    set: {
      packets: { v: null, n: back('304', { ETag: V7, Body: 'none' }), d3: deliver(PUBLIC) },
      tables: { ...cache({ expires: 125 }), ...log('3', 'logo.svg', '160 ms', 'edge, asked') },
      actors: { edge: { note: 'Fresh again' }, origin: { note: 'Sent the file once' } },
    },
  },
];

const purge: Step[] = [
  {
    id: 'old',
    title: 'A new logo, but visitors see the old one',
    caption: 'The file may be kept for an hour, and you have just published version 8. Every edge goes on serving version 7. The cache does what you told it to do.',
    focus: { actors: ['edge', 'browser'], packet: 'd' },
    set: {
      packets: { d: deliver({ 'Cache-Control': 'public, max-age=3600', ETag: V7, Age: '600' }) },
      tables: { ...cache({ cells: ['logo.svg, v7'], expires: 3000, tone: 'bad' }), ...log('1', 'logo.svg, v7', '10 ms', 'edge') },
      actors: { edge: { note: 'Serves the old file' }, origin: { note: 'Has version 8' } },
    },
  },
  {
    id: 'purged',
    title: 'You purge the file',
    caption: 'Purge means: every edge, throw your copy away now. The next request will be a miss, and a miss brings the new version.',
    focus: { actors: ['edge'] },
    set: { packets: { d: null }, tables: cache(null), actors: { edge: { note: 'Empty' } } },
  },
  {
    id: 'rush',
    title: 'Now every edge asks the origin',
    caption: 'For one logo this is harmless. If you purge a whole busy site, all edges miss everything at the same moment. The origin gets traffic that it has not seen for months.',
    focus: { actors: ['edge', 'origin'], packet: 'f' },
    set: { packets: { f: forward() }, actors: { edge: { note: 'Miss' }, origin: { note: 'Many at once', tone: 'bad' } } },
  },
  {
    id: 'names',
    title: 'Better: a new name for a new version',
    caption: 'Call the file `logo.v8.svg` and let caches keep it for a year. The page points to the new name, so nobody needs to purge. Build tools do this for you with a hash in the file name.',
    focus: { actors: ['origin', 'edge'], packet: 'r' },
    set: {
      packets: { f: null, r: back('200', { 'Cache-Control': 'public, max-age=31536000, immutable', ETag: '"v8"' }) },
      tables: { ...cache({ cells: ['logo.v8.svg', '1 year'] }), ...log('2', 'logo.v8.svg', '160 ms', 'origin') },
      actors: { edge: { note: 'Stored a copy' }, origin: { note: 'Calm again', tone: null } },
    },
  },
  {
    id: 'confirm',
    title: 'Ask how old the copy is',
    caption: 'Run `curl -sI https://www.example.com/logo.svg`. `Age: 600` means that this copy has been in a cache for ten minutes. Many CDNs add a header that says hit or miss.',
    focus: { actors: ['edge'] },
    set: { packets: { r: null } },
  },
];

const PRIVATE = { 'Cache-Control': 'private, no-store' };
const uncacheable: Step[] = [
  {
    id: 'first',
    title: 'This answer may not be stored',
    caption: '`Cache-Control: private, no-store` forbids it. The page shows the account of one person, so that is right. The edge passes the answer on and forgets it.',
    focus: { actors: ['origin', 'edge'], packet: 'r' },
    set: {
      packets: { r: { ...back('200', PRIVATE) }, d: deliver(PRIVATE) },
      tables: log('1', '/account', '160 ms', 'origin'),
      actors: { edge: { note: 'Not allowed to store' }, origin: { note: '1 request' } },
    },
  },
  {
    id: 'again',
    title: 'Every request goes all the way',
    caption: 'The second visit costs 160 ms again, and the third as well. A CDN still helps a little: TCP and TLS are set up with the nearby edge, and the edge keeps connections to the origin open.',
    focus: { actors: ['edge', 'origin'], packet: 'f' },
    set: {
      packets: { r: null, d: null, f: forward('/account') },
      tables: { log: { rows: { 2: { cells: ['/account', '160 ms', 'origin'] }, 3: { cells: ['/account', '160 ms', 'origin'] } } } },
      actors: { origin: { note: '3 requests' } },
    },
  },
  {
    id: 'mistakes',
    title: 'Two opposite mistakes',
    caption: 'If a framework puts `no-store` or a cookie on every answer, your images are never cached. The other mistake is worse: if a personal page is stored, the next visitor sees the account of somebody else.',
    focus: { actors: ['edge'] },
    set: { packets: { f: null }, actors: { edge: { note: 'Does what headers say' } } },
  },
  {
    id: 'confirm',
    title: 'Read the headers, then ask twice',
    caption: 'Run `curl -sI https://www.example.com/account` twice. Look at `Cache-Control`, `Set-Cookie`, `Vary` and `Age`. A personal page must never come back with an `Age`.',
    focus: { actors: ['edge', 'origin'] },
  },
];

export const A15: Scene = {
  id: 'A15',
  title: 'A content delivery network',
  question: 'What does a CDN save?',
  views: [
    {
      id: 'cache',
      label: 'The cache',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 226 }, { w: 358, h: 542 }),
        actors: [
          { id: 'browser', name: 'Visitors', icon: 'browser', role: 'in one city', box: both({ x: 0, y: 0, w: 340, h: 226 }, { x: 0, y: 0, w: 358, h: 204 }) },
          { id: 'edge', name: 'CDN edge', icon: 'server', role: '10 ms from the visitors', box: both({ x: 436, y: 0, w: 264, h: 226 }, { x: 0, y: 256, w: 358, h: 142 }) },
          { id: 'origin', name: 'Origin', icon: 'server', role: '150 ms from the edge', box: both({ x: 800, y: 48, w: 200, h: 130 }, { x: 0, y: 450, w: 358, h: 92 }) },
        ],
        places: {
          browser: both({ x: 340, y: 113 }, { x: 290, y: 204 }),
          'edge-in': both({ x: 436, y: 113 }, { x: 290, y: 256 }),
          'edge-out': both({ x: 700, y: 113 }, { x: 290, y: 398 }),
          origin: both({ x: 800, y: 113 }, { x: 290, y: 450 }),
        },
        links: [
          { id: 'near', from: 'browser', to: 'edge-in' },
          { id: 'far', from: 'edge-out', to: 'origin' },
        ],
        tables: [
          { id: 'log', title: 'What visitors waited', columns: ['File', 'Waited', 'Served by'], widths: both([0.4, 0.26, 0.34], [0.4, 0.26, 0.34]), box: both({ x: 12, y: 66, w: 316, h: 120 }, { x: 10, y: 60, w: 338, h: 105 }), capacity: 3, empty: 'Nothing loaded yet' },
          { id: 'cache', title: 'Stored at the edge', columns: ['Stored copy', 'Fresh for'], widths: both([0.52, 0.48], [0.6, 0.4]), box: both({ x: 448, y: 66, w: 240, h: 56 }, { x: 10, y: 314, w: 338, h: 51 }), capacity: 1, empty: 'No copy' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'purge', label: 'Purge', steps: purge },
        { id: 'uncacheable', label: 'Uncacheable answer', steps: uncacheable },
      ],
    },
  ],
};
