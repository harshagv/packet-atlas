import type { Headers, PacketState, Patch, Scene, SceneState, Step } from '../engine/types';
import { BROADCAST, both, ethernet, ipv4, mac } from './shared';

/*
  A3: how do VLANs separate traffic?

  Tagging, untagging and the "wrong VLAN" case were checked in a private lab with two
  VLAN-aware Linux bridges on 2026-12-23. PCP is left at 0.
*/

const M = { a: mac('11'), b: mac('12'), d: mac('24'), router: mac('01') };
const IP = { a: '10.0.10.11', b: '10.0.10.12', d: '10.0.20.14' };

/** A frame inside a VLAN. With a tag it carries four extra bytes after the source address. */
const frame = (name: string, l2: [from: string, to: string], l3: [from: string, to: string] | 'arp', vlan: string | null, from: string, at: string): PacketState => {
  const inner = l3 === 'arp' ? { Type: 'ARP', Question: `who has ${IP.b}?` } : { Type: 'IPv4' };
  const headers: Headers = {
    l2: ethernet(l2[0], l2[1], vlan ? { 'Tag type': '0x8100 (802.1Q)', 'VLAN ID': vlan, ...inner } : { 'VLAN ID': 'none, no tag', ...inner }),
    ...(l3 === 'arp' ? {} : { l3: ipv4(l3[0], l3[1]) }),
  };
  return { name: vlan ? `${name}, tagged` : name, tag: vlan ?? (l3 === 'arp' ? 'ARP' : 'IP'), layer: 'l2', from, at, headers };
};

const PORTS: Patch<SceneState> = {
  tables: {
    ports: {
      rows: {
        a: { cells: ['PC A', 'access', '10'] },
        b: { cells: ['PC B', 'access', '10'] },
        d: { cells: ['PC D', 'access', '20'] },
        t: { cells: ['Trunks', 'tagged', '10, 20'] },
      },
    },
  },
};

const ab: [string, string] = [M.a, M.b];
const abIp: [string, string] = [IP.a, IP.b];

const works: Step[] = [
  {
    id: 'ports',
    title: 'Two switches, two separate networks',
    caption:
      'A VLAN splits one switch into several. PC A and B are in VLAN 10, PC C and D in VLAN 20. Each access port belongs to one VLAN. The computers know nothing about it.',
    focus: { actors: ['sw1', 'sw2'] },
    set: PORTS,
  },
  {
    id: 'access',
    title: 'PC A sends an ordinary frame',
    caption: 'It is for PC B, on the other switch. There is no tag. Switch 1 knows that this port belongs to VLAN 10, so from now on the frame does too.',
    focus: { actors: ['a', 'sw1'], packet: 'f' },
    set: { packets: { f: frame('Frame', ab, abIp, null, 'a', 's1a') }, actors: { sw1: { note: 'This port is VLAN 10' } } },
  },
  {
    id: 'tag',
    title: 'The trunk adds a tag',
    caption:
      'A trunk carries many VLANs over one cable. To keep them apart, the switch adds a four-byte 802.1Q tag with the VLAN number. The token now shows 10.',
    focus: { actors: ['sw1', 'sw2'], packet: 't' },
    set: { packets: { f: null, t: frame('Frame', ab, abIp, '10', 's1t', 's2t') }, actors: { sw1: { note: 'Tag added' }, sw2: { note: 'Tag says VLAN 10' } } },
  },
  {
    id: 'untag',
    title: 'The last switch removes it',
    caption: 'Switch 2 reads the tag, looks for PC B only among the ports of VLAN 10, removes the tag and delivers a normal frame. PC D is on the same switch and sees nothing.',
    focus: { actors: ['sw2', 'b'], packet: 'u' },
    set: { packets: { t: null, u: frame('Frame', ab, abIp, null, 's2b', 'b') }, actors: { sw1: { note: null }, sw2: { note: 'Tag removed' } } },
  },
  {
    id: 'broadcast',
    title: 'A broadcast stays in its VLAN',
    caption: 'PC A asks "who has this address?". Every port in VLAN 10 gets the question, on both switches. VLAN 20 never hears it. One VLAN is one broadcast domain.',
    focus: { actors: ['sw1', 'sw2', 'b'], packet: 'q' },
    set: { packets: { u: null, q: frame('ARP request', [M.a, BROADCAST], 'arp', null, 's2b', 'b') }, actors: { sw2: { note: 'Only to VLAN 10' } } },
  },
  {
    id: 'to-router',
    title: 'To leave the VLAN, ask a router',
    caption: `PC A now wants PC D, \`${IP.d}\`. That is another subnet, so the frame goes to the router. The link to the router is a trunk as well, and the tag is 10.`,
    focus: { actors: ['sw1', 'router'], packet: 'up' },
    set: {
      packets: { q: null, up: frame('Frame to the router', [M.a, M.router], [IP.a, IP.d], '10', 's1r', 'router') },
      actors: { sw2: { note: null }, router: { note: 'In: VLAN 10' } },
    },
  },
  {
    id: 'routed',
    title: 'The router moves it to VLAN 20',
    caption: 'It checks its routes, and any firewall rules, then sends the packet back down the same cable with tag 20. This is the one place where you can control traffic between VLANs.',
    focus: { actors: ['router', 'sw1'], packet: 'down' },
    set: {
      packets: { up: null, down: frame('Frame from the router', [M.router, M.d], [IP.a, IP.d], '20', 'router', 's1r') },
      actors: { router: { note: 'Out: VLAN 20' } },
    },
  },
  {
    id: 'delivered',
    title: 'PC D gets it',
    caption: 'Across the trunk with tag 20, then out of an access port without it. Same switches, same cables, but the only path between the two VLANs goes through the router.',
    focus: { actors: ['sw2', 'd'], packet: 'end' },
    set: { packets: { down: null, end: frame('Frame', [M.router, M.d], [IP.a, IP.d], null, 's2d', 'd') }, actors: { sw2: { note: 'Only to VLAN 20' } } },
  },
];

const wrong: Step[] = [
  {
    id: 'mistake',
    title: 'Someone puts PC B in the wrong VLAN',
    caption: `The port of PC B is now in VLAN 20. PC B still has its old address, \`${IP.b}\`. The link light is on and the speed is right.`,
    focus: { actors: ['sw2', 'b'] },
    set: { ...PORTS, tables: { ports: { rows: { ...PORTS.tables?.['ports']?.rows, b: { cells: ['PC B', 'access', '20'], tone: 'bad' } } } } },
  },
  {
    id: 'ask',
    title: 'PC A looks for PC B',
    caption: 'It believes that PC B is on its own network, so it asks with ARP. The question crosses the trunk with tag 10.',
    focus: { actors: ['sw1', 'sw2'], packet: 'q' },
    set: { packets: { q: frame('ARP request', [M.a, BROADCAST], 'arp', '10', 's1t', 's2t') }, actors: { a: { note: 'Asking…' }, sw2: { note: 'Tag says VLAN 10' } } },
  },
  {
    id: 'nobody',
    title: 'Switch 2 has nobody in VLAN 10',
    caption: 'PC B is one metre of cable away, but its port is in VLAN 20. The switch keeps the frame out, exactly as designed. No error is logged anywhere.',
    focus: { actors: ['sw2'], packet: 'q' },
    set: { packets: { q: { status: 'dropped' } }, actors: { sw2: { note: 'No port in VLAN 10', tone: 'bad' } } },
  },
  {
    id: 'no-answer',
    title: 'PC A gives up',
    caption: 'It reports "host unreachable". It looks like PC B is switched off. PC B cannot reach its gateway either, which is the clue that the port is at fault, not PC A.',
    focus: { actors: ['a', 'b'] },
    set: { packets: { q: null }, actors: { a: { note: 'No answer', tone: 'bad' }, b: { note: 'No gateway', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Ask the switch, not the computer',
    caption: 'On a Linux bridge, `bridge vlan show` lists the VLAN of each port. On a Cisco switch it is `show vlan brief`. Compare it with the plan. Nothing on PC B can tell you this.',
    focus: { actors: ['sw2'] },
  },
];

export const A3: Scene = {
  id: 'A3',
  title: 'VLANs and trunks',
  question: 'How do VLANs separate traffic?',
  views: [
    {
      id: 'vlan',
      label: 'Two switches',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 440 }, { w: 358, h: 676 }),
        actors: [
          { id: 'a', name: 'PC A', icon: 'laptop', role: 'VLAN 10', box: both({ x: 0, y: 176, w: 184, h: 118 }, { x: 0, y: 0, w: 112, h: 98 }) },
          { id: 'c', name: 'PC C', icon: 'laptop', role: 'VLAN 20', box: both({ x: 0, y: 322, w: 184, h: 118 }, { x: 246, y: 0, w: 112, h: 98 }) },
          { id: 'router', name: 'Router', icon: 'router', role: 'joins the VLANs', box: both({ x: 276, y: 0, w: 192, h: 100 }, { x: 123, y: 0, w: 112, h: 98 }) },
          { id: 'sw1', name: 'Switch 1', icon: 'switch', box: both({ x: 276, y: 176, w: 192, h: 264 }, { x: 0, y: 152, w: 358, h: 84 }) },
          { id: 'sw2', name: 'Switch 2', icon: 'switch', box: both({ x: 564, y: 176, w: 192, h: 264 }, { x: 0, y: 290, w: 358, h: 84 }) },
          { id: 'b', name: 'PC B', icon: 'laptop', role: 'VLAN 10', box: both({ x: 846, y: 176, w: 154, h: 118 }, { x: 0, y: 428, w: 112, h: 98 }) },
          { id: 'd', name: 'PC D', icon: 'laptop', role: 'VLAN 20', box: both({ x: 846, y: 322, w: 154, h: 118 }, { x: 246, y: 428, w: 112, h: 98 }) },
        ],
        places: {
          a: both({ x: 184, y: 235 }, { x: 56, y: 103 }),
          c: both({ x: 184, y: 381 }, { x: 302, y: 103 }),
          router: both({ x: 372, y: 105 }, { x: 179, y: 103 }),
          s1r: both({ x: 372, y: 171 }, { x: 179, y: 147 }),
          s1a: both({ x: 276, y: 235 }, { x: 56, y: 147 }),
          s1c: both({ x: 276, y: 381 }, { x: 302, y: 147 }),
          s1t: both({ x: 468, y: 308 }, { x: 179, y: 241 }),
          s2t: both({ x: 564, y: 308 }, { x: 179, y: 285 }),
          s2b: both({ x: 756, y: 235 }, { x: 56, y: 379 }),
          s2d: both({ x: 756, y: 381 }, { x: 302, y: 379 }),
          b: both({ x: 846, y: 235 }, { x: 56, y: 423 }),
          d: both({ x: 846, y: 381 }, { x: 302, y: 423 }),
        },
        links: [
          { id: 'a', from: 'a', to: 's1a' },
          { id: 'c', from: 'c', to: 's1c' },
          { id: 'r', from: 's1r', to: 'router' },
          { id: 't', from: 's1t', to: 's2t' },
          { id: 'b', from: 's2b', to: 'b' },
          { id: 'd', from: 's2d', to: 'd' },
        ],
        tables: [
          {
            id: 'ports',
            title: 'Port settings',
            columns: ['Port to', 'Mode', 'VLAN'],
            widths: both([0.36, 0.34, 0.3], [0.36, 0.34, 0.3]),
            box: both({ x: 564, y: 0, w: 436, h: 156 }, { x: 0, y: 542, w: 358, h: 134 }),
            capacity: 4,
            empty: '',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'wrong-vlan', label: 'Port in the wrong VLAN', steps: wrong },
      ],
    },
  ],
};
