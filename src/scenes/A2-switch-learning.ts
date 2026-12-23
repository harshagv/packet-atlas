import type { Headers, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { BROADCAST, both, ethernet, header, ipv4, mac } from './shared';

/*
  A2: how does a switch learn?

  Behaviour checked in a private lab with a Linux bridge on 2026-12-23. The 300 second
  age limit is the default of the Linux bridge (kernel documentation, same day).
*/

const M = { laptop: mac('0a'), printer: mac('0b'), guest: mac('0c'), router: mac('01') };
const IP = { laptop: '192.168.1.20', printer: '192.168.1.30', guest: '192.168.1.66', router: '192.168.1.1' };
type Host = keyof typeof M;

const PORT: Record<Host, string> = { laptop: 'p1', printer: 'p2', guest: 'p3', router: 'p4' };

const frame = (name: string, tag: string, headers: Headers, from: string, at: string, status?: 'lost' | 'forged'): PacketState => ({
  name,
  tag,
  layer: 'l2',
  from,
  at,
  headers,
  ...(status ? { status } : {}),
});

const request: Headers = { l2: ethernet(M.laptop, BROADCAST, { Type: 'ARP', Question: `who has ${IP.router}? Tell ${IP.laptop}` }) };
const reply: Headers = { l2: ethernet(M.router, M.laptop, { Type: 'ARP', Answer: `${IP.router} is at ${M.router}` }) };
const lie: Headers = { l2: ethernet(M.guest, M.laptop, { Type: 'ARP', Answer: `${IP.router} is at ${M.guest}` }) };

/** A web request on its way out: the IP address is far away, the MAC address is next door. */
const data = (to: Host): Headers => ({
  l2: ethernet(M.laptop, M[to]),
  l3: ipv4(IP.laptop, '203.0.113.10', { TTL: '64' }),
  l4: header('TCP', 'TCP', { 'Destination port': '443' }),
});

const learned = (host: Host, bound = '–'): TableRow => ({ cells: [M[host], PORT[host].slice(1), bound] });

const tables = (macRows: Record<string, Patch<TableRow> | null>, arpRows: Record<string, Patch<TableRow> | null> = {}): Patch<SceneState> => ({
  tables: { mac: { rows: macRows }, arp: { rows: arpRows } },
});

const KNOWS_ROUTER: TableRow = { cells: [IP.router, M.router] };

const works: Step[] = [
  {
    id: 'empty',
    title: 'The switch starts out knowing nothing',
    caption: `The laptop wants to reach the internet through the router at \`${IP.router}\`. It knows the IP address. A frame needs a MAC address, and it does not have that yet.`,
    focus: { actors: ['laptop'] },
    set: { actors: { laptop: { note: `Needs the MAC of ${IP.router}` } } },
  },
  {
    id: 'ask',
    title: 'The laptop asks everyone',
    caption: `This is an ARP request: "who has \`${IP.router}\`?" It goes to the broadcast address, all ones, because the laptop does not know whom to ask.`,
    focus: { actors: ['laptop', 'switch'], packet: 'f' },
    set: { packets: { f: frame('ARP request', 'ARP', request, 'laptop', 'p1') } },
  },
  {
    id: 'learn',
    title: 'The switch learns from the sender',
    caption: 'The frame came in on port 1, and its source address is the laptop’s. So the laptop must be behind port 1. A switch learns only from source addresses.',
    focus: { actors: ['switch'], packet: 'f' },
    set: { actors: { switch: { note: 'New address on port 1' } }, ...tables({ laptop: learned('laptop') }) },
  },
  {
    id: 'flood',
    title: 'A broadcast goes out of every other port',
    caption: 'Printer, guest and router all receive it. The printer and the guest see that the question is not for them and ignore it.',
    focus: { actors: ['switch', 'printer', 'guest', 'router'], packet: 'f4' },
    set: {
      actors: { switch: { note: 'Broadcast: send to all' } },
      packets: {
        f: null,
        f2: frame('ARP request (copy)', 'ARP', request, 'p2', 'printer'),
        f3: frame('ARP request (copy)', 'ARP', request, 'p3', 'guest'),
        f4: frame('ARP request (copy)', 'ARP', request, 'p4', 'router'),
      },
    },
  },
  {
    id: 'reply',
    title: 'The router answers, to the laptop only',
    caption: 'The reply is a normal frame with one destination. The switch sees the router’s address arrive on port 4 and writes that down too.',
    focus: { actors: ['router', 'switch'], packet: 'r' },
    set: {
      actors: { switch: { note: 'New address on port 4' }, router: { note: 'That is me' } },
      packets: { f2: null, f3: null, f4: null, r: frame('ARP reply', 'ARP', reply, 'router', 'p4') },
      ...tables({ router: learned('router') }),
    },
  },
  {
    id: 'forward',
    title: 'Now one port is enough',
    caption: 'The switch looks up the destination, finds port 1 and sends the frame there and nowhere else. The laptop keeps the answer in its own ARP table.',
    focus: { actors: ['switch', 'laptop'], packet: 'r1' },
    set: {
      actors: { switch: { note: 'Known address: port 1' }, laptop: { note: 'Has the MAC address' } },
      packets: { r: null, r1: frame('ARP reply', 'ARP', reply, 'p1', 'laptop') },
      ...tables({ laptop: { tone: 'hit' } }, { router: KNOWS_ROUTER }),
    },
  },
  {
    id: 'data',
    title: 'The real traffic flows',
    caption: 'The packet is for a far-away IP address, but the frame is for the router next door. The other devices do not see it. That is a side effect of saving bandwidth, not a security feature.',
    focus: { actors: ['switch', 'router'], packet: 'd' },
    set: {
      actors: { switch: { note: 'Known address: port 4' }, router: { note: 'Routes it onward' }, laptop: { note: 'Sending to the router' } },
      packets: { r1: null, d: frame('Web request', 'IP', data('router'), 'p4', 'router') },
      ...tables({ laptop: { tone: null }, router: { tone: 'hit' } }),
    },
  },
  {
    id: 'unknown',
    title: 'A forgotten address is flooded again',
    caption:
      'Entries expire when a device stays silent, after 300 seconds on a Linux bridge. If the switch does not know a destination, it sends the frame to every port, as with a broadcast.',
    focus: { actors: ['switch', 'printer', 'guest', 'router'], packet: 'd4' },
    set: {
      clock: 400,
      actors: { switch: { note: 'Unknown address: send to all' }, router: { note: 'Takes it' } },
      packets: {
        d: null,
        d2: frame('Web request (copy)', 'IP', data('router'), 'p2', 'printer'),
        d3: frame('Web request (copy)', 'IP', data('router'), 'p3', 'guest'),
        d4: frame('Web request (copy)', 'IP', data('router'), 'p4', 'router'),
      },
      ...tables({ router: null }),
    },
  },
];

const allLearned = (bound: boolean): Record<string, TableRow> =>
  Object.fromEntries((['laptop', 'printer', 'guest', 'router'] as const).map((h) => [h, learned(h, bound ? IP[h] : '–')]));

const spoof: Step[] = [
  {
    id: 'before',
    title: 'Everything is learned and working',
    caption: 'The laptop sends its internet traffic to the router’s MAC address. ARP has no signatures and no passwords. Whoever answers is believed.',
    focus: { actors: ['laptop', 'router'] },
    set: { actors: { laptop: { note: 'Sending to the router' } }, ...tables(allLearned(false), { router: KNOWS_ROUTER }) },
  },
  {
    id: 'lie',
    title: 'The guest machine tells a lie',
    caption: `It sends an ARP reply that nobody asked for: "\`${IP.router}\` is at my MAC address". To the switch this is an ordinary frame.`,
    focus: { actors: ['guest', 'switch'], packet: 'lie' },
    set: { actors: { guest: { note: '“I am the router”', tone: 'bad' } }, packets: { lie: frame('Forged ARP reply', 'ARP', lie, 'guest', 'p3', 'forged') } },
  },
  {
    id: 'believed',
    title: 'The laptop believes it',
    caption: 'It replaces the correct entry with the false one. Nothing on the screen changes, and no error is logged.',
    focus: { actors: ['laptop'], packet: 'lie1' },
    set: {
      actors: { laptop: { note: 'Wrong MAC for the router', tone: 'bad' } },
      packets: { lie: null, lie1: frame('Forged ARP reply', 'ARP', lie, 'p1', 'laptop', 'forged') },
      ...tables({}, { router: { cells: [IP.router, M.guest], tone: 'bad' } }),
    },
  },
  {
    id: 'redirected',
    title: 'Traffic for the router goes to the guest',
    caption: 'The switch does its job correctly. The frame is addressed to the guest’s MAC, so port 3 gets it. The guest is now in the middle.',
    focus: { actors: ['switch', 'guest'], packet: 'd' },
    set: {
      actors: { guest: { note: 'Reads it first' } },
      packets: { lie1: null, d: frame('Web request', 'IP', data('guest'), 'p3', 'guest') },
      ...tables({ guest: { tone: 'hit' } }),
    },
  },
  {
    id: 'evidence',
    title: 'One MAC address, two IP addresses',
    caption:
      'That is the evidence. On the laptop, `ip neigh` shows the router and the guest with the same MAC. TLS still protects what is inside HTTPS, which is why it matters even on your own network.',
    focus: { actors: ['laptop', 'guest'], packet: 'd' },
    set: tables({}, { guest: { cells: [IP.guest, M.guest], tone: 'bad' } }),
  },
];

const dai: Step[] = [
  {
    id: 'bindings',
    title: 'The switch keeps a list of who has which address',
    caption:
      'It watches DHCP hand out addresses and notes port, MAC and IP together. This is called DHCP snooping. Dynamic ARP inspection (DAI) uses that list.',
    focus: { actors: ['switch'] },
    set: { actors: { laptop: { note: 'Sending to the router' }, switch: { note: 'ARP inspection is on' } }, ...tables(allLearned(true), { router: KNOWS_ROUTER }) },
  },
  {
    id: 'same-lie',
    title: 'The guest tries the same lie',
    caption: `The forged reply arrives on port 3 and claims to be \`${IP.router}\`.`,
    focus: { actors: ['guest', 'switch'], packet: 'lie' },
    set: { actors: { guest: { note: '“I am the router”', tone: 'bad' } }, packets: { lie: frame('Forged ARP reply', 'ARP', lie, 'guest', 'p3', 'forged') } },
  },
  {
    id: 'dropped',
    title: 'The claim does not match, so it is dropped',
    caption: `The list says that port 3 has \`${IP.guest}\`. The switch drops the frame and writes a log entry with the port number, so you know which socket to visit.`,
    focus: { actors: ['switch'], packet: 'lie' },
    set: { actors: { switch: { note: `Port 3 may only be ${IP.guest}` } }, packets: { lie: { status: 'dropped' } }, ...tables({ guest: { tone: 'bad' } }) },
  },
  {
    id: 'safe',
    title: 'The laptop never hears it',
    caption: 'Its ARP table still points to the real router, and traffic goes where it should.',
    focus: { actors: ['laptop', 'switch', 'router'], packet: 'd' },
    set: { packets: { lie: null, d: frame('Web request', 'IP', data('router'), 'p4', 'router') }, ...tables({ guest: { tone: null }, router: { tone: 'hit' } }) },
  },
  {
    id: 'confirm',
    title: 'Check that it is on, and for whom',
    caption:
      'On Cisco switches, `show ip arp inspection` shows the state per VLAN. Devices with fixed addresses are not in the DHCP list. Add them by hand, or you will block them.',
    focus: { actors: ['switch'], packet: 'd' },
  },
];

export const A2: Scene = {
  id: 'A2',
  title: 'Switch learning and ARP',
  question: 'How does a switch learn?',
  views: [
    {
      id: 'lan',
      label: 'One network',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 430 }, { w: 358, h: 606 }),
        actors: [
          { id: 'laptop', name: 'Laptop', icon: 'laptop', role: IP.laptop, box: both({ x: 0, y: 90, w: 272, h: 250 }, { x: 0, y: 0, w: 358, h: 164 }) },
          { id: 'switch', name: 'Switch', icon: 'switch', role: 'forwards by MAC address', box: both({ x: 366, y: 10, w: 330, h: 410 }, { x: 0, y: 220, w: 358, h: 216 }) },
          { id: 'printer', name: 'Printer', icon: 'server', role: IP.printer, knows: ['MAC …53:0b'], box: both({ x: 790, y: 10, w: 210, h: 120 }, { x: 0, y: 490, w: 112, h: 116 }) },
          { id: 'guest', name: 'Guest PC', icon: 'laptop', role: IP.guest, knows: ['MAC …53:0c'], box: both({ x: 790, y: 155, w: 210, h: 120 }, { x: 123, y: 490, w: 112, h: 116 }) },
          { id: 'router', name: 'Router', icon: 'router', role: IP.router, knows: ['MAC …53:01'], box: both({ x: 790, y: 300, w: 210, h: 120 }, { x: 246, y: 490, w: 112, h: 116 }) },
        ],
        places: {
          laptop: both({ x: 272, y: 215 }, { x: 179, y: 169 }),
          p1: both({ x: 366, y: 215 }, { x: 179, y: 215 }),
          p2: both({ x: 696, y: 70 }, { x: 56, y: 441 }),
          p3: both({ x: 696, y: 215 }, { x: 179, y: 441 }),
          p4: both({ x: 696, y: 360 }, { x: 302, y: 441 }),
          printer: both({ x: 790, y: 70 }, { x: 56, y: 485 }),
          guest: both({ x: 790, y: 215 }, { x: 179, y: 485 }),
          router: both({ x: 790, y: 360 }, { x: 302, y: 485 }),
        },
        links: [
          { id: 'l1', from: 'laptop', to: 'p1' },
          { id: 'l2', from: 'p2', to: 'printer' },
          { id: 'l3', from: 'p3', to: 'guest' },
          { id: 'l4', from: 'p4', to: 'router' },
        ],
        tables: [
          {
            id: 'mac',
            title: 'MAC table of the switch',
            columns: ['MAC address', 'Port', 'Allowed IP'],
            widths: both([0.49, 0.13, 0.38], [0.44, 0.13, 0.43]),
            box: both({ x: 378, y: 86, w: 306, h: 156 }, { x: 10, y: 272, w: 338, h: 134 }),
            capacity: 4,
            empty: 'No addresses learned yet',
          },
          {
            id: 'arp',
            title: 'ARP table of the laptop',
            columns: ['IP address', 'has MAC'],
            widths: both([0.4, 0.6], [0.4, 0.6]),
            box: both({ x: 8, y: 166, w: 256, h: 90 }, { x: 10, y: 52, w: 338, h: 80 }),
            capacity: 2,
            empty: 'ARP table is empty',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'arp-spoofing', label: 'ARP spoofing', steps: spoof },
        { id: 'arp-inspection', label: 'Spoofing, with ARP inspection', steps: dai },
      ],
    },
  ],
};
