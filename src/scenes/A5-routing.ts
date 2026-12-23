import type { HeaderState, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header, ipv4 } from './shared';

/*
  A5: which route wins?

  Both "break it" cases were reproduced in a private lab with network namespaces on
  2026-12-23: traceroute hop by hop, and a stateful firewall that drops a reply whose
  request took the other path.
*/

/* ------------------------------------------------------- view 1: longest match */

const TARGET = '10.1.2.77';
const ROUTES = {
  zero: { cidr: '0.0.0.0/0', via: 'via 10.0.0.1' },
  eight: { cidr: '10.0.0.0/8', via: 'via 10.0.0.2' },
  sixteen: { cidr: '10.1.0.0/16', via: 'via 10.0.0.3' },
  near: { cidr: '10.1.3.0/24', via: 'via 10.0.0.4' },
  best: { cidr: '10.1.2.64/26', via: 'via 10.0.0.5' },
};

const match: Step[] = [
  {
    id: 'question',
    title: 'One address, five routes',
    caption: `A packet for \`${TARGET}\` arrives. A router compares the address with every route, bit by bit. Only the bits inside the prefix count. The dots mean "any value".`,
    set: { block: { address: TARGET }, routes: ROUTES },
  },
  {
    id: 'default',
    title: 'The default route matches everything',
    caption: 'A prefix of `/0` compares no bits at all, so it always matches. It is the answer when nothing better exists.',
    set: { routes: { zero: { checked: 0 } } },
  },
  {
    id: 'eight',
    title: 'Eight bits agree',
    caption: 'The first number is 10 in both. This route matches, and it says more about the address than the default does.',
    set: { routes: { eight: { checked: 8 } } },
  },
  {
    id: 'sixteen',
    title: 'Sixteen bits agree',
    caption: 'Better still. The order of the routes in the table does not matter. Only the length of the match does.',
    set: { routes: { sixteen: { checked: 16 } } },
  },
  {
    id: 'near-miss',
    title: 'One different bit is enough to lose',
    caption: '`10.1.3.0/24` looks very close. Bit 24 differs, so it does not match, and a route that does not match is out. Close does not count.',
    set: { routes: { near: { checked: 24 } } },
  },
  {
    id: 'winner',
    title: 'The longest match wins',
    caption: 'All 26 bits agree with `10.1.2.64/26`. Four routes match, and the most specific one is used. The packet goes to `10.0.0.5`.',
    set: { routes: { best: { checked: 26, best: true } } },
  },
];

/* --------------------------------------------------------- view 2: hop by hop */

const PC = '10.0.1.20';
const WEB = '10.0.2.10';
const HOP = { r1: '10.0.1.1', fa: '10.0.11.2', r2: '10.0.21.2' };

const tcp = (flags: string): HeaderState =>
  header('TCP', 'TCP', flags === 'SYN' ? { 'Destination port': '443', Flags: flags } : { 'Source port': '443', Flags: flags });

/** A packet on one link. The number on the token is its TTL. */
const out = (ttl: number, from: string, at: string, flags = 'SYN'): PacketState => ({
  name: flags === 'SYN' ? 'Packet to the server' : 'Reply to the PC',
  tag: String(ttl),
  layer: 'l3',
  from,
  at,
  headers: { l3: flags === 'SYN' ? ipv4(PC, WEB, { TTL: String(ttl) }) : ipv4(WEB, PC, { TTL: String(ttl) }), l4: tcp(flags) },
});

const hops: Step[] = [
  {
    id: 'leave',
    title: 'The PC knows only its gateway',
    caption: `The server is on another network, so the packet goes to the default gateway. It starts with a TTL of 64, which is the number on the token.`,
    focus: { actors: ['pc', 'r1'], packet: 'p' },
    set: { packets: { p: out(64, 'pc', 'r1-pc') } },
  },
  {
    id: 'first-router',
    title: 'Router 1 picks a next hop',
    caption: 'It finds the longest match, lowers the TTL to 63 and passes the packet to firewall A. It does not know the whole path. It knows only the next step.',
    focus: { actors: ['r1', 'fa'], packet: 'p2' },
    set: { packets: { p: null, p2: out(63, 'r1-fa', 'fa-r1') }, actors: { r1: { note: 'Next hop: firewall A' } } },
  },
  {
    id: 'firewall',
    title: 'The firewall remembers the connection',
    caption: 'It allows the packet and writes down who talks to whom. It will use that record to recognise the reply. It is a router too, so the TTL drops to 62.',
    focus: { actors: ['fa', 'r2'], packet: 'p3' },
    set: { packets: { p2: null, p3: out(62, 'fa-r2', 'r2-fa') }, actors: { fa: { note: 'Connection noted' } } },
  },
  {
    id: 'arrive',
    title: 'Router 2 is on the server’s network',
    caption: 'The destination is directly connected, so the packet goes straight to the server. Each hop made its own decision with its own table.',
    focus: { actors: ['r2', 'web'], packet: 'p4' },
    set: { packets: { p3: null, p4: out(61, 'r2-web', 'web') }, actors: { r2: { note: 'Directly connected' } } },
  },
  {
    id: 'way-back',
    title: 'The reply is routed from scratch',
    caption: 'Nothing in the reply says "go back the way you came". Router 2 looks up the PC’s address in its own table. Here it also chooses firewall A.',
    focus: { actors: ['web', 'r2', 'fa'], packet: 'b' },
    set: { packets: { p4: null, b: out(63, 'r2-fa', 'fa-r2', 'SYN, ACK') }, actors: { r2: { note: 'Next hop: firewall A' } } },
  },
  {
    id: 'recognised',
    title: 'The firewall recognises the reply',
    caption: 'It belongs to a connection the firewall has seen, so it passes. Both directions used the same path. That is common, but nothing guarantees it.',
    focus: { actors: ['fa', 'r1', 'pc'], packet: 'b2' },
    set: { packets: { b: null, b2: out(61, 'r1-pc', 'pc', 'SYN, ACK') }, actors: { fa: { note: 'Known connection' } } },
  },
];

const probe = (ttl: number, from: string, at: string, sent: number): PacketState => ({
  name: `Probe with TTL ${sent}`,
  tag: String(ttl),
  layer: 'l3',
  from,
  at,
  headers: { l3: ipv4(PC, WEB, { TTL: String(ttl) }), l4: header('UDP', 'UDP', { 'Destination port': String(33433 + sent) }) },
});

const exceeded = (hop: string, from: string, at: string): PacketState => ({
  name: 'ICMP time exceeded',
  tag: 'ICMP',
  layer: 'l3',
  from,
  at,
  headers: { l3: header('ICMP in IPv4', 'ICMP', { Source: hop, Destination: PC, Type: '11 (time exceeded)' }) },
});

const trace = (rows: Record<string, Patch<TableRow>>): Patch<SceneState> => ({ tables: { trace: { rows } } });

const ttl: Step[] = [
  {
    id: 'one',
    title: 'Send a packet that may take one hop',
    caption: 'Traceroute turns the TTL into a tool. The first probe starts with a TTL of 1.',
    focus: { actors: ['pc', 'r1'], packet: 'p' },
    set: { packets: { p: probe(1, 'pc', 'r1-pc', 1) } },
  },
  {
    id: 'first-answer',
    title: 'Router 1 drops it and says so',
    caption: `The TTL reaches zero, so the packet is discarded. The router sends back an ICMP "time exceeded" message from its own address. Now the PC knows hop 1.`,
    focus: { actors: ['r1', 'pc'], packet: 'e' },
    set: { packets: { p: null, e: exceeded(HOP.r1, 'r1-pc', 'pc') }, actors: { r1: { note: 'TTL 0: dropped' } }, ...trace({ a: { cells: ['1', HOP.r1] } }) },
  },
  {
    id: 'two',
    title: 'The next probe gets one hop further',
    caption: 'TTL 2 passes router 1 and expires at firewall A. That hop answers as well. Many firewalls are set not to, and then you see `* * *` for that line.',
    focus: { actors: ['fa'], packet: 'p2' },
    set: {
      packets: { e: null, p2: probe(1, 'r1-fa', 'fa-r1', 2) },
      actors: { r1: { note: null }, fa: { note: 'TTL 0: dropped' } },
      ...trace({ b: { cells: ['2', HOP.fa] } }),
    },
  },
  {
    id: 'three',
    title: 'And one further',
    caption: 'TTL 3 reaches router 2. The list grows one line at a time. Each answer travels back on its own, by whatever route that hop chooses.',
    focus: { actors: ['r2'], packet: 'p3' },
    set: {
      packets: { p2: null, p3: probe(1, 'fa-r2', 'r2-fa', 3) },
      actors: { fa: { note: null }, r2: { note: 'TTL 0: dropped' } },
      ...trace({ c: { cells: ['3', HOP.r2] } }),
    },
  },
  {
    id: 'four',
    title: 'The last probe arrives',
    caption: 'TTL 4 is enough. The server answers for itself: nothing listens on that UDP port, so it replies "port unreachable", and traceroute stops.',
    focus: { actors: ['web'], packet: 'p4' },
    set: {
      packets: { p3: null, p4: probe(1, 'r2-web', 'web', 4) },
      actors: { r2: { note: null }, web: { note: 'Arrived' } },
      ...trace({ d: { cells: ['4', WEB] } }),
    },
  },
  {
    id: 'confirm',
    title: 'Read the end first',
    caption:
      'Run `traceroute -n 10.0.2.10`. If the last hop answers, the path works, whatever the stars in the middle say. If every line after one hop is empty, look at that hop and the one behind it.',
    focus: { actors: ['web'], packet: 'p4' },
  },
];

const asymmetric: Step[] = [
  {
    id: 'request',
    title: 'The request goes through firewall A',
    caption: 'Two firewalls stand side by side for safety. Router 1 prefers A. The firewall sees the SYN, allows it and remembers it.',
    focus: { actors: ['r1', 'fa'], packet: 'p' },
    set: { packets: { p: out(62, 'fa-r2', 'r2-fa') }, actors: { r1: { note: 'Next hop: firewall A' }, fa: { note: 'Connection noted' } } },
  },
  {
    id: 'other-way',
    title: 'Router 2 prefers firewall B',
    caption: 'The server answers. Router 2 has its own table, and a route change made B the better choice for the way back. Both routers are working correctly.',
    focus: { actors: ['web', 'r2', 'fb'], packet: 'b' },
    set: { packets: { p: null, b: out(63, 'r2-fb', 'fb-r2', 'SYN, ACK') }, actors: { r2: { note: 'Next hop: firewall B' } } },
  },
  {
    id: 'stranger',
    title: 'Firewall B has never seen this connection',
    caption: 'A SYN-ACK without a SYN looks like nonsense or an attack. A stateful firewall drops it. The rule list on both firewalls is identical and correct.',
    focus: { actors: ['fb'], packet: 'b' },
    set: { packets: { b: { status: 'dropped' } }, actors: { fb: { note: 'No record: drop', tone: 'bad' } } },
  },
  {
    id: 'timeout',
    title: 'The PC sees a timeout',
    caption: 'It sends its SYN again and again, and the server answers each one. Ping may work, because many firewalls treat it differently. This is why the case is so confusing.',
    focus: { actors: ['pc'] },
    set: { packets: { b: null }, actors: { pc: { note: 'Timed out', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Check the route from both ends',
    caption:
      'Run `ip route get` on each router, once for the server and once for the PC. A capture on the server that shows a SYN and its own SYN-ACK proves that the way back is broken. Then make both directions agree, or let the firewalls share their state.',
    focus: { actors: ['r1', 'r2'] },
  },
];

export const A5: Scene = {
  id: 'A5',
  title: 'Routing',
  question: 'Which route wins?',
  views: [
    { id: 'match', label: 'One decision', stage: { kind: 'bits', mode: 'routes' }, tracks: [{ id: 'works', label: 'All working', steps: match }] },
    {
      id: 'hops',
      label: 'Hop by hop',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 456 }, { w: 358, h: 566 }),
        actors: [
          { id: 'pc', name: 'PC', icon: 'laptop', role: PC, box: both({ x: 0, y: 150, w: 158, h: 110 }, { x: 0, y: 0, w: 112, h: 106 }) },
          { id: 'r1', name: 'Router 1', icon: 'router', box: both({ x: 226, y: 150, w: 172, h: 110 }, { x: 0, y: 156, w: 176, h: 84 }) },
          { id: 'fa', name: 'Firewall A', icon: 'chip', role: 'stateful', box: both({ x: 440, y: 0, w: 172, h: 110 }, { x: 0, y: 296, w: 164, h: 96 }) },
          { id: 'fb', name: 'Firewall B', icon: 'chip', role: 'stateful', box: both({ x: 440, y: 300, w: 172, h: 110 }, { x: 194, y: 296, w: 164, h: 96 }) },
          { id: 'r2', name: 'Router 2', icon: 'router', box: both({ x: 654, y: 150, w: 172, h: 110 }, { x: 0, y: 448, w: 176, h: 84 }) },
          { id: 'web', name: 'Server', icon: 'server', role: WEB, box: both({ x: 890, y: 150, w: 110, h: 110 }, { x: 246, y: 448, w: 112, h: 106 }) },
        ],
        places: {
          pc: both({ x: 158, y: 205 }, { x: 56, y: 109 }),
          'r1-pc': both({ x: 226, y: 205 }, { x: 56, y: 153 }),
          'r1-fa': both({ x: 340, y: 150 }, { x: 82, y: 243 }),
          'fa-r1': both({ x: 440, y: 66 }, { x: 82, y: 293 }),
          'r1-fb': both({ x: 340, y: 260 }, { x: 150, y: 243 }),
          'fb-r1': both({ x: 440, y: 344 }, { x: 276, y: 293 }),
          'fa-r2': both({ x: 612, y: 66 }, { x: 82, y: 395 }),
          'r2-fa': both({ x: 712, y: 150 }, { x: 82, y: 445 }),
          'fb-r2': both({ x: 612, y: 344 }, { x: 276, y: 395 }),
          'r2-fb': both({ x: 712, y: 260 }, { x: 150, y: 445 }),
          'r2-web': both({ x: 826, y: 205 }, { x: 176, y: 490 }),
          web: both({ x: 890, y: 205 }, { x: 246, y: 490 }),
        },
        links: [
          { id: '1', from: 'pc', to: 'r1-pc' },
          { id: '2', from: 'r1-fa', to: 'fa-r1' },
          { id: '3', from: 'r1-fb', to: 'fb-r1' },
          { id: '4', from: 'fa-r2', to: 'r2-fa' },
          { id: '5', from: 'fb-r2', to: 'r2-fb' },
          { id: '6', from: 'r2-web', to: 'web' },
        ],
        tables: [
          {
            id: 'trace',
            title: 'Traceroute so far',
            columns: ['Hop', 'Answered by'],
            widths: both([0.24, 0.76], [0.22, 0.78]),
            box: both({ x: 0, y: 300, w: 300, h: 156 }, { x: 136, y: 0, w: 222, h: 134 }),
            capacity: 4,
            empty: '',
            optional: true,
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: hops },
        { id: 'ttl-expires', label: 'TTL expires (traceroute)', steps: ttl },
        { id: 'asymmetric', label: 'Reply takes another path', steps: asymmetric },
      ],
    },
  ],
};
