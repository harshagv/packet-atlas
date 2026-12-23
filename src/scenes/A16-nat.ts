import type { PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header, ipv4 } from './shared';

/*
  A16: how do many hosts share one IP?

  Rewriting, the fifth connection that times out with four ports, and the silent loss of an
  idle connection were all seen in a private lab with Linux NAT on 2026-12-23.
*/

const LAPTOP = '192.168.1.20';
const PHONE = '192.168.1.30';
const OUTSIDE = '203.0.113.5';
const SERVER = '203.0.113.10';

const tcp = (name: string, tag: string, from: string, at: string, src: [string, string], dst: [string, string], status?: 'dropped'): PacketState => ({
  name,
  tag,
  layer: 'l3',
  from,
  at,
  headers: { l4: header('TCP', 'TCP', { 'Source port': src[1], 'Destination port': dst[1] }), l3: ipv4(src[0], dst[0]) },
  ...(status ? { status } : {}),
});

const entry = (host: string, port: string, outside: string, expires: number, tone?: 'hit' | 'bad'): TableRow => ({ cells: [`${host}:${port}`, outside], expires, ...(tone ? { tone } : {}) });
const table = (rows: Record<string, Patch<TableRow> | null>): Patch<SceneState> => ({ tables: { nat: { rows } } });

const works: Step[] = [
  {
    id: 'inside',
    title: 'A packet with a private sender',
    caption: `The laptop has a private address. Millions of homes use the same one, so no server on the internet could ever answer it. The packet reaches the router as it is.`,
    focus: { actors: ['laptop', 'router'], packet: 'a' },
    set: { packets: { a: tcp('First packet', 'SYN', 'laptop', 'in-lap', [LAPTOP, '51000'], [SERVER, '443']) } },
  },
  {
    id: 'rewrite',
    title: 'The router puts its own address on it',
    caption: 'It picks a free port, replaces the source address and the source port, and writes the pair into its table. Then it sends the packet on. Open the packet and compare it with the step before.',
    focus: { actors: ['router', 'server'], packet: 'b' },
    set: { packets: { a: null, b: tcp('First packet, rewritten', 'SYN', 'out', 'server', [OUTSIDE, '40001'], [SERVER, '443']) }, ...table({ lap: entry(LAPTOP, '51000', '40001', 300) }), actors: { server: { note: `Sees ${OUTSIDE}` } } },
  },
  {
    id: 'reply',
    title: 'The answer comes to the router',
    caption: 'The server answers the only address that it saw. The router looks at the destination port, 40001, and finds the line in its table.',
    focus: { actors: ['server', 'router'], packet: 'r' },
    set: { packets: { b: null, r: tcp('Answer', 'S-A', 'server', 'out', [SERVER, '443'], [OUTSIDE, '40001']) }, ...table({ lap: { tone: 'hit' } }) },
  },
  {
    id: 'back',
    title: 'And it is translated back',
    caption: 'The router restores the private address and port. The laptop never learns that anything was changed. Neither does the server.',
    focus: { actors: ['router', 'laptop'], packet: 'd' },
    set: { packets: { r: null, d: tcp('Answer, translated back', 'S-A', 'in-lap', 'laptop', [SERVER, '443'], [LAPTOP, '51000']) } },
  },
  {
    id: 'second-host',
    title: 'The phone uses the same port',
    caption: 'It also chose 51000, for the same server. That is no problem: the router gives it another port outside. The port is what keeps the two apart. This is why it is also called port address translation.',
    focus: { actors: ['phone', 'router'], packet: 'c' },
    set: {
      packets: { d: null, p: tcp('First packet of the phone', 'SYN', 'phone', 'in-pho', [PHONE, '51000'], [SERVER, '443']), c: tcp('The same, rewritten', 'SYN', 'out', 'server', [OUTSIDE, '40002'], [SERVER, '443']) },
      ...table({ lap: { tone: null }, pho: entry(PHONE, '51000', '40002', 300) }),
    },
  },
  {
    id: 'uninvited',
    title: 'Nobody asked for this packet',
    caption: 'The server side sends something to port 40500. No line in the table fits, so the router drops it. This looks like a firewall, but it is a side effect. IPv6 usually has no NAT, so you need real rules.',
    focus: { actors: ['router'], packet: 'x' },
    set: { packets: { p: null, c: null, x: tcp('Uninvited packet', 'SYN', 'server', 'out', [SERVER, '52100'], [OUTSIDE, '40500'], 'dropped') }, actors: { router: { note: 'No line for port 40500' }, server: { note: null } } },
  },
];

const full = { p0: entry(LAPTOP, '51001', '40000', 300), p1: entry(LAPTOP, '51002', '40001', 300), p2: entry(PHONE, '52001', '40002', 300), p3: entry(LAPTOP, '51003', '40003', 300) };

const exhausted: Step[] = [
  {
    id: 'four',
    title: 'Imagine a router with only four ports',
    caption: 'All four are in use, all to the same server. A real address has about 64,000 usable ports for each destination. A busy cluster that calls one API can still use them up.',
    focus: { actors: ['router'] },
    set: { ...table(full), actors: { router: { note: '4 of 4 ports in use' } } },
  },
  {
    id: 'fifth',
    title: 'The fifth connection gets no port',
    caption: 'There is no pair of address and port left that the server could tell apart from the others. The router drops the packet and tells nobody.',
    focus: { actors: ['phone', 'router'], packet: 'x' },
    set: { packets: { x: tcp('Fifth connection', 'SYN', 'phone', 'in-pho', [PHONE, '52002'], [SERVER, '443'], 'dropped') }, actors: { router: { note: 'No free port', tone: 'bad' }, phone: { note: 'Waits…' } } },
  },
  {
    id: 'symptom',
    title: 'New connections fail, old ones work',
    caption: 'The phone sees a timeout. The connections that were already open carry on. The server is healthy and its log is empty, so people often look in the wrong place.',
    focus: { actors: ['phone', 'laptop'] },
    set: { packets: { x: null }, actors: { phone: { note: 'Connection timed out', tone: 'bad' }, laptop: { note: 'Still works' } } },
  },
  {
    id: 'fix',
    title: 'Use fewer connections, or more addresses',
    caption: 'First let programs reuse connections: a pool, or HTTP keep-alive. Then give the NAT more public addresses. Closed connections also hold their port for a while, so many short ones hurt most.',
    focus: { actors: ['laptop', 'phone', 'router'] },
  },
  {
    id: 'confirm',
    title: 'Look for failed insertions',
    caption: 'On a Linux router, run `conntrack -S` and watch `insert_failed`. In our lab it rose with each lost attempt. Cloud NAT services have a metric for it, such as `ErrorPortAllocation` on AWS.',
    focus: { actors: ['router'] },
  },
];

const idle: Step[] = [
  {
    id: 'quiet',
    title: 'An open connection with nothing to say',
    caption: 'The laptop has a database connection open and sends nothing. The router cannot know whether it is still needed, so each line has a time limit. Here it is 300 seconds.',
    focus: { actors: ['laptop', 'router'] },
    set: { ...table({ lap: entry(LAPTOP, '51000', '40001', 300) }), actors: { laptop: { note: 'Connected, idle' }, server: { note: 'Connected, idle' } } },
  },
  {
    id: 'expired',
    title: 'The line disappears',
    caption: 'After 300 seconds without a packet, the router forgets the connection. It tells neither side. Both still believe that they are connected.',
    focus: { actors: ['router'] },
    set: { clock: 301, ...table({ lap: null }), actors: { router: { note: 'Forgot the connection' } } },
  },
  {
    id: 'lost',
    title: 'The next query goes nowhere',
    caption: 'The packet belongs to no known connection, so the router drops it. Some devices answer with a reset instead, and then the program fails at once. Here it waits for its own timeout.',
    focus: { actors: ['laptop', 'router'], packet: 'q' },
    set: { packets: { q: tcp('Query', 'DATA', 'laptop', 'in-lap', [LAPTOP, '51000'], [SERVER, '443'], 'dropped') }, actors: { laptop: { note: 'Query hangs', tone: 'bad' }, router: { note: 'No line for this', tone: 'bad' } } },
  },
  {
    id: 'keepalive',
    title: 'Send something before the limit',
    caption: 'TCP keepalive sends an empty packet now and then, which resets the timer. By default, Linux waits two hours before the first one. Set it below the shortest limit on the path.',
    focus: { actors: ['laptop', 'router'] },
    set: { packets: { q: null } },
  },
  {
    id: 'confirm',
    title: 'See whether keepalive is running',
    caption: 'On the client, run `ss -tno` and find the connection. `timer:(keepalive,…)` shows the time to the next probe. No timer means that nothing is sent, and the first query after a break will fail.',
    focus: { actors: ['laptop'] },
  },
];

export const A16: Scene = {
  id: 'A16',
  title: 'Network address translation',
  question: 'How do many hosts share one IP?',
  views: [
    {
      id: 'table',
      label: 'The translation table',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 300 }, { w: 358, h: 506 }),
        actors: [
          { id: 'laptop', name: 'Laptop', icon: 'laptop', role: LAPTOP, box: both({ x: 0, y: 0, w: 220, h: 126 }, { x: 0, y: 0, w: 172, h: 90 }) },
          { id: 'phone', name: 'Phone', icon: 'laptop', role: PHONE, box: both({ x: 0, y: 174, w: 220, h: 126 }, { x: 186, y: 0, w: 172, h: 90 }) },
          { id: 'router', name: 'Router with NAT', icon: 'router', role: `outside: ${OUTSIDE}`, box: both({ x: 320, y: 0, w: 380, h: 300 }, { x: 0, y: 142, w: 358, h: 224 }) },
          { id: 'server', name: 'Server', icon: 'server', role: SERVER, box: both({ x: 800, y: 85, w: 200, h: 130 }, { x: 0, y: 416, w: 358, h: 90 }) },
        ],
        places: {
          laptop: both({ x: 220, y: 63 }, { x: 86, y: 90 }),
          phone: both({ x: 220, y: 237 }, { x: 272, y: 90 }),
          'in-lap': both({ x: 320, y: 63 }, { x: 86, y: 142 }),
          'in-pho': both({ x: 320, y: 237 }, { x: 272, y: 142 }),
          out: both({ x: 700, y: 150 }, { x: 290, y: 366 }),
          server: both({ x: 800, y: 150 }, { x: 290, y: 416 }),
        },
        links: [
          { id: 'l', from: 'laptop', to: 'in-lap' },
          { id: 'p', from: 'phone', to: 'in-pho' },
          { id: 'o', from: 'out', to: 'server' },
        ],
        tables: [
          {
            id: 'nat',
            title: 'Translation table',
            columns: ['Inside', 'Port outside', 'Forget in'],
            widths: both([0.46, 0.28, 0.26], [0.48, 0.28, 0.24]),
            box: both({ x: 334, y: 74, w: 352, h: 152 }, { x: 10, y: 198, w: 338, h: 132 }),
            capacity: 4,
            empty: 'No connections',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'port-exhaustion', label: 'Out of ports', steps: exhausted },
        { id: 'idle-entry', label: 'Idle connection', steps: idle },
      ],
    },
  ],
};
