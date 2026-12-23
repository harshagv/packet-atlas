import type { ActorState, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header, ipv4 } from './shared';

/*
  A14: how do L4 and L7 balancing differ?

  Compared with HAProxy 3.0 in a private lab on 2026-12-23. Four requests on one connection
  all reached app-1 in TCP mode, and alternated between app-1 and app-2 in HTTP mode.
*/

type Kind = '4' | '7';
type App = 'a' | 'b';
const APP = { a: 'app-1', b: 'app-2' };

/** A request as each balancer sees it. The L4 one cannot open it. */
const request = (kind: Kind, tag: string, path: string, port: string, from: string, at: string, status?: 'dropped'): PacketState => ({
  name: kind === '4' ? 'Request inside a connection' : `Request ${path}`,
  tag,
  layer: kind === '4' ? 'l4' : 'l7',
  from,
  at,
  headers: {
    l7: kind === '4' ? { ...header('HTTP', 'HTTP', { Content: 'encrypted, or not looked at' }), sealed: true } : header('HTTP', 'HTTP', { Path: path, Host: 'www.example.com' }),
    l4: header('TCP', 'TCP', { 'Source port': port, 'Destination port': '443' }),
    l3: ipv4('192.168.1.20', '203.0.113.10'),
  },
  ...(status ? { status } : {}),
});

/** The same request on its way into both balancers. */
const enter = (tag: string, path: string, port: string): Patch<SceneState>['packets'] => ({
  p4: request('4', tag, path, port, 'c4', 'in4'),
  p7: request('7', tag, path, port, 'c7', 'in7'),
});

/** The same request on its way from each balancer to the server it chose. */
const leave = (n: 1 | 2, tag: string, path: string, port: string, to4: App, to7: App): Patch<SceneState>['packets'] => ({
  ...(n === 1 ? { p4: null, p7: null } : { q4: null, q7: null }),
  [n === 1 ? 'q4' : 's4']: request('4', tag, path, port, `out4${to4}`, `${to4}4`),
  [n === 1 ? 'q7' : 's7']: request('7', tag, path, port, `out7${to7}`, `${to7}7`),
});

const row = (what: string, app: App, tone?: 'bad'): TableRow => ({ cells: [what, APP[app]], ...(tone ? { tone } : {}) });
const tables = (l4: Record<string, TableRow | null>, l7: Record<string, TableRow | null>): Patch<SceneState> => ({ tables: { l4: { rows: l4 }, l7: { rows: l7 } } });

const load = (a4: string, b4: string, a7: string, b7: string, bad: string[] = []): Record<string, Patch<ActorState>> =>
  Object.fromEntries(Object.entries({ a4, b4, a7, b7 }).map(([id, note]) => [id, { note, tone: bad.includes(id) ? ('bad' as const) : null }]));

const works: Step[] = [
  {
    id: 'arrive',
    title: 'The same request reaches both',
    caption: 'We send every request twice: once through a layer 4 balancer and once through a layer 7 balancer. Both have the same two servers behind them.',
    focus: { actors: ['client', 'l4', 'l7'], packet: 'p7' },
    set: { packets: enter('GET', '/cart', '51001') },
  },
  {
    id: 'decide',
    title: 'One picks by connection, one by request',
    caption: 'The L4 balancer sees addresses and ports. It gives the whole connection to app-1. The L7 balancer ends the connection itself, reads the request, and then chooses a server for it.',
    focus: { actors: ['l4', 'l7'], packet: 'q7' },
    set: { packets: leave(1, 'GET', '/cart', '51001', 'a', 'a'), ...tables({ c1: row('port 51001', 'a') }, { r1: row('GET /cart', 'a') }), actors: load('1 request', 'Idle', '1 request', 'Idle') },
  },
  {
    id: 'second',
    title: 'The second request goes to the other server',
    caption: 'This client opens a new connection for each request. So both balancers get a new chance to choose. Taking turns like this is called round robin.',
    focus: { actors: ['l4', 'l7'], packet: 's7' },
    set: { packets: leave(2, 'GET', '/help', '51002', 'b', 'b'), ...tables({ c2: row('port 51002', 'b') }, { r2: row('GET /help', 'b') }), actors: load('1 request', '1 request', '1 request', '1 request') },
  },
  {
    id: 'even',
    title: 'Many short connections: the same result',
    caption: 'After four requests, every server has two. If your clients connect often and leave quickly, you can hardly see a difference between the two.',
    focus: { actors: ['a4', 'b4', 'a7', 'b7'] },
    set: {
      packets: { s4: null, s7: null },
      ...tables({ c3: row('port 51003', 'a'), c4: row('port 51004', 'b') }, { r3: row('GET /img', 'a'), r4: row('GET /', 'b') }),
      actors: load('2 requests', '2 requests', '2 requests', '2 requests'),
    },
  },
  {
    id: 'price',
    title: 'What each one can do, and what it costs',
    caption: 'L7 can send `/api` and `/images` to different servers, add headers and retry. For that it needs your certificate and more work per request. L4 is simpler and fast, and it carries any TCP protocol, still encrypted.',
    focus: { actors: ['l4', 'l7'] },
    set: { actors: { l4: { note: 'Knows ports, not paths' }, l7: { note: 'Knows paths and headers' } } },
  },
];

const PORT = '51001';
const grpc: Step[] = [
  {
    id: 'one-connection',
    title: 'gRPC keeps one connection open',
    caption: 'gRPC uses HTTP/2. The client opens one connection and sends all its calls through it. For L4 that is one decision, made once.',
    focus: { actors: ['client', 'l4'], packet: 'q4' },
    set: { packets: leave(1, 'RPC', '/Orders/Get', PORT, 'a', 'a'), ...tables({ c1: row('port 51001', 'a') }, { r1: row('call 1', 'a') }), actors: load('1 call', 'Idle', '1 call', 'Idle') },
  },
  {
    id: 'follow',
    title: 'The next call follows the first',
    caption: 'At L4 there is no new connection, so there is nothing to decide: app-1 again. The L7 balancer opens the HTTP/2 connection, sees single calls, and sends this one to app-2.',
    focus: { actors: ['l4', 'l7'], packet: 's4' },
    set: { packets: leave(2, 'RPC', '/Orders/List', PORT, 'a', 'b'), ...tables({}, { r2: row('call 2', 'b') }), actors: load('2 calls', 'Idle', '1 call', '1 call') },
  },
  {
    id: 'pinned',
    title: 'Four to nothing',
    caption: 'All calls of this client are stuck on app-1. Adding a third server would not help, because connections that already exist do not move.',
    focus: { actors: ['a4', 'b4'] },
    set: { packets: { s4: null, s7: null }, ...tables({ c1: { tone: 'bad' } as TableRow }, { r3: row('call 3', 'a'), r4: row('call 4', 'b') }), actors: load('All 4 calls', 'Idle', '2 calls', '2 calls', ['a4']) },
  },
  {
    id: 'ways-out',
    title: 'Three ways out',
    caption: 'Use a balancer that understands HTTP/2. Or let the client know all servers and choose for itself. Or have the server close connections after a few minutes, so that clients have to connect again.',
    focus: { actors: ['client', 'l7', 'a4'] },
  },
  {
    id: 'confirm',
    title: 'Count connections and calls per server',
    caption: "On each server, run `ss -Htn state established '( sport = :50051 )'`. A few connections on one server and none on the other, while the calls keep coming, confirms it.",
    focus: { actors: ['a4', 'b4'] },
  },
];

const health: Step[] = [
  {
    id: 'sick',
    title: 'app-1 is running, but broken',
    caption: 'It has lost its database. The program is alive and the port is open, but every answer is an error 500. Is this server healthy? That depends on who asks, and how.',
    focus: { actors: ['a4', 'a7'] },
    set: { actors: { ...load('Error 500', 'Fine', 'Error 500', 'Fine', ['a4', 'a7']) } },
  },
  {
    id: 'check',
    title: 'Two kinds of health check',
    caption: 'This L4 balancer only tries to open a connection. That works, so app-1 stays in. This L7 balancer requests `/health` and expects a 200. After two failures it takes app-1 out.',
    focus: { actors: ['l4', 'l7'], packet: 'k7' },
    set: {
      packets: {
        k4: { ...request('4', 'SYN', '', '40100', 'out4a', 'a4'), name: 'TCP health check', headers: { l4: header('TCP', 'TCP', { Flags: 'SYN', Result: 'port is open: healthy' }) } },
        k7: { ...request('7', 'GET', '/health', '40200', 'out7a', 'a7'), name: 'HTTP health check', headers: { l7: header('HTTP', 'HTTP', { Path: '/health', Result: '500: not healthy' }) } },
      },
      actors: { l4: { note: 'app-1: port is open' }, l7: { note: 'app-1: taken out', tone: 'bad' } },
    },
  },
  {
    id: 'traffic',
    title: 'Half of the users see errors',
    caption: 'The L4 balancer still sends every second connection to app-1. The L7 balancer sends everything to app-2. The server is equally broken in both cases. Only the check is different.',
    focus: { actors: ['a4', 'b7'], packet: 'q4' },
    set: {
      packets: { k4: null, k7: null, q4: request('4', 'GET', '/cart', '51001', 'out4a', 'a4'), q7: request('7', 'GET', '/cart', '51001', 'out7b', 'b7') },
      ...tables({ c1: row('port 51001', 'a', 'bad'), c2: row('port 51002', 'b') }, { r1: row('GET /cart', 'b'), r2: row('GET /help', 'b') }),
    },
  },
  {
    id: 'better',
    title: 'Check what the user needs',
    caption: 'Many L4 balancers can also send HTTP checks. Use them. But do not test things that all servers share: if one database fails, every server would be taken out at the same moment.',
    focus: { actors: ['l4', 'l7'] },
    set: { packets: { q4: null, q7: null } },
  },
  {
    id: 'confirm',
    title: 'Ask each server directly',
    caption: 'Go around the balancer: `curl -i http://10.0.0.11:8080/health`, then the same for `10.0.0.12`. If one answers 500 and still gets traffic, the health check is too weak.',
    focus: { actors: ['a4', 'b4'] },
  },
];

const pair = (id: Kind, y: number, x: number): Extract<Scene['views'][0]['stage'], { kind: 'map' }>['actors'] =>
  (['a', 'b'] as const).map((app, i) => ({
    id: `${app}${id}`,
    name: APP[app],
    icon: 'server' as const,
    box: both({ x: 764, y: y + 12 + i * 112, w: 236, h: 96 }, { x: x + i * 89, y: 384, w: 81, h: 92 }),
  }));

export const A14: Scene = {
  id: 'A14',
  title: 'Layer 4 and layer 7 load balancing',
  question: 'How do L4 and L7 balancing differ?',
  views: [
    {
      id: 'balancers',
      label: 'Side by side',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 486 }, { w: 358, h: 476 }),
        actors: [
          { id: 'client', name: 'Client', icon: 'laptop', role: 'sends requests', box: both({ x: 0, y: 178, w: 180, h: 130 }, { x: 0, y: 0, w: 358, h: 70 }) },
          { id: 'l4', name: 'Layer 4', icon: 'balancer', role: 'sees connections', box: both({ x: 290, y: 0, w: 350, h: 234 }, { x: 0, y: 120, w: 170, h: 216 }) },
          { id: 'l7', name: 'Layer 7', icon: 'balancer', role: 'sees requests', box: both({ x: 290, y: 252, w: 350, h: 234 }, { x: 188, y: 120, w: 170, h: 216 }) },
          ...pair('4', 0, 0),
          ...pair('7', 252, 188),
        ],
        places: {
          c4: both({ x: 180, y: 214 }, { x: 85, y: 70 }),
          c7: both({ x: 180, y: 272 }, { x: 273, y: 70 }),
          in4: both({ x: 290, y: 117 }, { x: 85, y: 120 }),
          in7: both({ x: 290, y: 369 }, { x: 273, y: 120 }),
          out4a: both({ x: 640, y: 60 }, { x: 40, y: 336 }),
          out4b: both({ x: 640, y: 172 }, { x: 130, y: 336 }),
          out7a: both({ x: 640, y: 312 }, { x: 228, y: 336 }),
          out7b: both({ x: 640, y: 424 }, { x: 318, y: 336 }),
          a4: both({ x: 764, y: 60 }, { x: 40, y: 384 }),
          b4: both({ x: 764, y: 172 }, { x: 130, y: 384 }),
          a7: both({ x: 764, y: 312 }, { x: 228, y: 384 }),
          b7: both({ x: 764, y: 424 }, { x: 318, y: 384 }),
        },
        links: [
          { id: 'c4', from: 'c4', to: 'in4' },
          { id: 'c7', from: 'c7', to: 'in7' },
          { id: 'a4', from: 'out4a', to: 'a4' },
          { id: 'b4', from: 'out4b', to: 'b4' },
          { id: 'a7', from: 'out7a', to: 'a7' },
          { id: 'b7', from: 'out7b', to: 'b7' },
        ],
        tables: [
          { id: 'l4', title: 'Layer 4 decisions', columns: ['Connection', 'Goes to'], widths: both([0.62, 0.38], [0.62, 0.38]), box: both({ x: 306, y: 54, w: 318, h: 152 }, { x: 6, y: 174, w: 158, h: 132 }), capacity: 4, empty: 'Nothing yet' },
          { id: 'l7', title: 'Layer 7 decisions', columns: ['Request', 'Goes to'], widths: both([0.62, 0.38], [0.62, 0.38]), box: both({ x: 306, y: 306, w: 318, h: 152 }, { x: 194, y: 174, w: 158, h: 132 }), capacity: 4, empty: 'Nothing yet' },
        ],
      },
      tracks: [
        { id: 'works', label: 'Short connections', steps: works },
        { id: 'grpc', label: 'gRPC on one connection', steps: grpc },
        { id: 'health-check', label: 'Failed health check', steps: health },
      ],
    },
  ],
};
