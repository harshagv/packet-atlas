import type { Headers, HeaderState, PacketState, Patch, Scene, SceneState, Step } from '../engine/types';
import { both, ethernet, header, ipv4, mac } from './shared';

/*
  A23: how does a packet leave a network namespace?

  Both views were built and broken in labs/netns and labs/vlan on 2026-12-23. The sizes in
  the VXLAN view are those of RFC 7348: 14 + 8 + 8 + 20 = 50 bytes around the packet.
*/

const RED = '10.0.0.11';
const BLUE = '10.0.0.12';
const BRIDGE = '10.0.0.1';
const HOST = '198.51.100.10';
const OUTSIDE = '198.51.100.20';
const M = { red: mac('11'), blue: mac('12'), br: mac('01'), up: mac('10'), out: mac('20') };

const ping = (name: string, start: string, at: string, l2: [string, string], l3: [string, string], status?: 'dropped'): PacketState => ({
  name,
  tag: 'PING',
  layer: 'l3',
  from: start,
  at,
  headers: { l3: ipv4(l3[0], l3[1], { Protocol: '1 (ICMP)' }), l2: ethernet(l2[0], l2[1]) },
  ...(status ? { status } : {}),
});
const packets = (set: Record<string, Patch<PacketState> | null>): Patch<SceneState> => ({ packets: set });

const works: Step[] = [
  {
    id: 'room',
    title: 'A namespace is a room of its own',
    caption: 'It has its own interfaces, addresses, routes and firewall rules, and sees nobody else’s. A new one is empty: only a loopback interface, and that is switched off. A container gets one of these.',
    focus: { actors: ['red', 'blue'] },
  },
  {
    id: 'veth',
    title: 'A cable with two ends',
    caption: 'A veth pair is a virtual cable. What goes in at one end comes out at the other. One end is `eth0` in the red room. The other end is plugged into a bridge on the host.',
    focus: { actors: ['red', 'bridge'], packet: 'a' },
    set: packets({ a: ping('Ping to blue', 'red', 'br-red', [M.red, M.blue], [RED, BLUE]) }),
  },
  {
    id: 'bridge',
    title: 'The bridge is a switch made of software',
    caption: 'It reads the destination MAC address, looks up the port and passes the frame on. Red and blue are in one subnet, so no routing is needed.',
    focus: { actors: ['bridge', 'blue'], packet: 'b' },
    set: packets({ a: null, b: ping('Ping to blue', 'br-blue', 'blue', [M.red, M.blue], [RED, BLUE]) }),
  },
  {
    id: 'gateway',
    title: 'Another network? Ask the gateway',
    caption: 'Now red wants to reach 198.51.100.20. That is not in its subnet, so the frame goes to the MAC address of its gateway. The gateway is the address that the host has on the bridge itself.',
    focus: { actors: ['red', 'bridge'], packet: 'c' },
    set: packets({ b: null, c: ping('Ping to the outside', 'red', 'br-red', [M.red, M.br], [RED, OUTSIDE]) }),
  },
  {
    id: 'route',
    title: 'The host becomes a router',
    caption: 'The packet is not for the host. With `ip_forward` set to 1, the host looks at its own route table and passes the packet on. This is off by default. Docker and Kubernetes switch it on.',
    focus: { actors: ['host'], packet: 'd' },
    set: { ...packets({ c: null, d: ping('Ping to the outside', 'br-out', 'host-in', [M.red, M.br], [RED, OUTSIDE]) }), actors: { host: { note: 'ip_forward = 1' } } },
  },
  {
    id: 'nat',
    title: 'On the way out it gets another sender',
    caption: 'Nobody outside knows the way to 10.0.0.0/24, so an answer could not come back. A NAT rule replaces the source with the host’s own address. The host notes this down for the answer.',
    focus: { actors: ['host', 'outside'], packet: 'e' },
    set: packets({ d: null, e: ping('Ping to the outside, rewritten', 'host-out', 'outside', [M.up, M.out], [HOST, OUTSIDE]) }),
  },
];

const noForwarding: Step[] = [
  {
    id: 'neighbours',
    title: 'Neighbours still reach each other',
    caption: 'Forwarding is off on this host. A ping from red to blue works as before, because a bridge does not route. This often sends people in the wrong direction.',
    focus: { actors: ['red', 'bridge', 'blue'], packet: 'b' },
    set: { ...packets({ b: ping('Ping to blue', 'br-blue', 'blue', [M.red, M.blue], [RED, BLUE]) }), actors: { host: { note: 'ip_forward = 0', tone: 'bad' } } },
  },
  {
    id: 'dropped',
    title: 'Everything else ends at the host',
    caption: 'The packet for the outside reaches the gateway. The host sees that it is not the destination, and it may not forward. It drops the packet and tells nobody.',
    focus: { actors: ['host'], packet: 'd' },
    set: packets({ b: null, d: ping('Ping to the outside', 'br-out', 'host-in', [M.red, M.br], [RED, OUTSIDE], 'dropped') }),
  },
  {
    id: 'symptom',
    title: 'The container has “no internet”',
    caption: 'From inside, everything looks right: the address, the route, the gateway answers a ping. A firewall that forbids forwarding looks exactly the same. Check both.',
    focus: { actors: ['red'] },
    set: { ...packets({ d: null }), actors: { red: { note: 'no answer', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Ask the kernel, then look on both sides',
    caption: '`sysctl net.ipv4.ip_forward` must say 1. If it does, run `tcpdump -ni br0 icmp` and the same on the uplink. A packet that comes in and does not go out was stopped here: look at the `forward` chain in `nft list ruleset`.',
    focus: { actors: ['host'] },
  },
];

/* ------------------------------------------------------------ the overlay */

const NODE1 = '192.168.1.10';
const NODE2 = '192.168.2.10';
const sized = (state: HeaderState, bytes: number, detail: string): HeaderState => ({ ...state, bytes, detail });

const inside: Headers = {
  l2: sized(ethernet(M.red, M.blue), 14, 'to container B'),
  l3: sized(ipv4(RED, BLUE), 20, `to ${BLUE}`),
  l4: sized(header('TCP', 'TCP', { 'Source port': '51000', 'Destination port': '8080' }), 20, 'to 8080'),
  l7: sized(header('Data', 'Data', { Content: 'part of a file' }), 1410, 'part of a file'),
};
const vxlan: Headers = {
  l3: sized(ipv4(NODE1, NODE2, { Protocol: '17 (UDP)' }), 20, `to ${NODE2}`),
  l4: sized(header('UDP', 'UDP', { 'Source port': '35695 (from a hash of the flow)', 'Destination port': '4789' }), 8, 'to 4789'),
  l7: sized(header('VXLAN', 'VXLAN', { 'Network identifier (VNI)': '100' }), 8, 'network 100'),
};
const parcel = (at: string, outer?: Headers, status?: 'dropped'): PacketState => ({ name: outer ? 'Frame in a VXLAN tunnel' : 'Frame', at, headers: inside, ...(outer ? { outer } : {}), ...(status ? { status } : {}) });

const overlay: Step[] = [
  {
    id: 'frame',
    title: 'Two containers that think they are neighbours',
    caption: 'Both have addresses in 10.0.0.0/24, so container A sends an ordinary frame straight to container B. It does not know that B runs on another host, in another subnet.',
    focus: { actors: ['a'], packet: 'v' },
    set: packets({ v: parcel('a') }),
  },
  {
    id: 'wrap',
    title: 'Host 1 puts the whole frame into a UDP packet',
    caption: 'One port of its bridge is a VXLAN interface. A table there says that B’s MAC address is behind 192.168.2.10. The wrapper adds 50 bytes, so containers get an MTU of 1,450 and not 1,500.',
    focus: { actors: ['host1'], packet: 'v' },
    set: packets({ v: { ...parcel('host1', vxlan) } }),
  },
  {
    id: 'network',
    title: 'The real network sees two hosts',
    caption: 'For the router this is UDP from host to host. It needs no route to 10.0.0.0/24. The network 100 lies on top of the real one. That is why it is called an overlay. Nothing here is encrypted.',
    focus: { actors: ['router'], packet: 'v' },
    set: packets({ v: { at: 'router' } }),
  },
  {
    id: 'unwrap',
    title: 'Host 2 takes the frame out',
    caption: 'The number 100 tells it which network the frame belongs to. It passes the frame to the bridge of that network. A second customer could use the same addresses with another number.',
    focus: { actors: ['host2'], packet: 'v' },
    set: packets({ v: { name: 'Frame', at: 'host2', outer: null } }),
  },
  {
    id: 'arrive',
    title: 'It arrives as it was sent',
    caption: 'Container B gets the same frame, with the MAC address and the IP address of A. For the two of them, there is only one cable in between.',
    focus: { actors: ['b'], packet: 'v' },
    set: packets({ v: { at: 'b' } }),
  },
];

const blocked: Step[] = [
  {
    id: 'wrap',
    title: 'Everything starts as before',
    caption: 'Container A sends, and host 1 wraps the frame. Containers on the same host still reach each other. The hosts can ping each other as well.',
    focus: { actors: ['host1'], packet: 'v' },
    set: packets({ v: parcel('host1', vxlan) }),
  },
  {
    id: 'dropped',
    title: 'A firewall does not know this port',
    caption: 'Somebody allowed SSH and HTTPS between the hosts and forgot UDP 4789. All traffic between containers on different hosts is lost. Some products use another port: Flannel and Cilium use 8472.',
    focus: { actors: ['router'], packet: 'v' },
    set: packets({ v: { at: 'router', status: 'dropped' } }),
  },
  {
    id: 'confirm',
    title: 'Look for the tunnel on both hosts',
    caption: 'Run `tcpdump -ni eth0 udp port 4789` on both hosts while a container sends. If packets leave host 1 and never reach host 2, look between them. Security groups in a cloud are the usual place.',
    focus: { actors: ['host1', 'host2'] },
  },
];

export const A23: Scene = {
  id: 'A23',
  title: 'Network namespaces and VXLAN',
  question: 'How does a packet leave a network namespace?',
  views: [
    {
      id: 'host',
      label: 'On one host',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 318 }, { w: 358, h: 566 }),
        groups: [{ id: 'host', name: 'One Linux host', box: both({ x: 0, y: 0, w: 738, h: 318 }, { x: 0, y: 0, w: 358, h: 426 }) }],
        actors: [
          { id: 'red', name: 'Red namespace', icon: 'chip', role: `eth0 ${RED}`, box: both({ x: 14, y: 36, w: 206, h: 124 }, { x: 10, y: 34, w: 164, h: 90 }) },
          { id: 'blue', name: 'Blue namespace', icon: 'chip', role: `eth0 ${BLUE}`, box: both({ x: 14, y: 180, w: 206, h: 124 }, { x: 184, y: 34, w: 164, h: 90 }) },
          { id: 'bridge', name: 'Bridge', icon: 'switch', role: `br0 ${BRIDGE}`, box: both({ x: 292, y: 36, w: 172, h: 268 }, { x: 10, y: 180, w: 338, h: 78 }) },
          { id: 'host', name: 'Host kernel', icon: 'router', role: 'routes and NAT', box: both({ x: 536, y: 36, w: 188, h: 268 }, { x: 10, y: 314, w: 338, h: 98 }) },
          { id: 'outside', name: 'Outside', icon: 'server', role: OUTSIDE, box: both({ x: 818, y: 108, w: 182, h: 124 }, { x: 0, y: 482, w: 358, h: 84 }) },
        ],
        places: {
          red: both({ x: 220, y: 98 }, { x: 92, y: 124 }),
          blue: both({ x: 220, y: 242 }, { x: 266, y: 124 }),
          'br-red': both({ x: 292, y: 98 }, { x: 92, y: 180 }),
          'br-blue': both({ x: 292, y: 242 }, { x: 266, y: 180 }),
          'br-out': both({ x: 464, y: 170 }, { x: 290, y: 258 }),
          'host-in': both({ x: 536, y: 170 }, { x: 290, y: 314 }),
          'host-out': both({ x: 724, y: 170 }, { x: 290, y: 412 }),
          outside: both({ x: 818, y: 170 }, { x: 290, y: 482 }),
        },
        links: [
          { id: 'r', from: 'red', to: 'br-red' },
          { id: 'b', from: 'blue', to: 'br-blue' },
          { id: 'h', from: 'br-out', to: 'host-in' },
          { id: 'o', from: 'host-out', to: 'outside' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'forwarding-off', label: 'Forwarding is off', steps: noForwarding },
      ],
    },
    {
      id: 'vxlan',
      label: 'Between hosts, VXLAN',
      stage: {
        kind: 'wrap',
        mtu: 1500,
        stops: [
          { id: 'a', name: 'Container A', detail: RED, icon: 'chip' },
          { id: 'host1', name: 'Host 1', detail: NODE1, icon: 'server' },
          { id: 'router', name: 'Router', detail: 'the real network', icon: 'router' },
          { id: 'host2', name: 'Host 2', detail: NODE2, icon: 'server' },
          { id: 'b', name: 'Container B', detail: BLUE, icon: 'chip' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: overlay },
        { id: 'port-blocked', label: 'UDP port blocked', steps: blocked },
      ],
    },
  ],
};
