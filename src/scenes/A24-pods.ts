import type { Headers, MapStage, PacketState, Patch, Scene, SceneState, Step } from '../engine/types';
import { both, header, ipv4 } from './shared';

/*
  A24: how does one pod reach another?

  Addresses, routes and the blocked and allowed connections come from labs/kind, run with
  Kubernetes 1.37 on 2026-12-23. That cluster routes without a tunnel. The tunnel view
  shows the same pods with VXLAN, as in labs/vlan.
*/

const CLIENT = '10.244.1.4';
const SHOP = '10.244.1.3';
const WEB = '10.244.2.2';
const NODE1 = '172.18.0.2';
const NODE2 = '172.18.0.4';

const http = (from: string, to: string, port: string): Headers => ({
  l7: header('HTTP', 'HTTP', { Method: 'GET', Path: '/hostname' }),
  l4: header('TCP', 'TCP', { 'Source port': '51000', 'Destination port': port }),
  l3: ipv4(from, to),
});
const get = (name: string, start: string, at: string, headers: Headers, more: Partial<PacketState> = {}): PacketState => ({ name, tag: 'GET', layer: 'l7', from: start, at, headers, ...more });
const packets = (set: Record<string, Patch<PacketState> | null>): Patch<SceneState> => ({ packets: set });

const vxlan: Headers = {
  l7: header('VXLAN', 'VXLAN', { 'Network identifier (VNI)': '1' }),
  l4: header('UDP', 'UDP', { 'Destination port': '8472 (Flannel, Cilium) or 4789' }),
  l3: ipv4(NODE1, NODE2, { Protocol: '17 (UDP)' }),
};
const across = http(CLIENT, WEB, '8080');

const overlayWorks: Step[] = [
  {
    id: 'same-pod',
    title: 'Same pod: just localhost',
    caption: 'The containers of a pod share one network namespace, so they share one address too. One container reaches the other at `localhost:9000`. A tiny “pause” container keeps the namespace alive when the others restart.',
    focus: { actors: ['client'], packet: 'l' },
    set: { ...packets({ l: get('Request to localhost', 'lo-a', 'lo-b', http('127.0.0.1', '127.0.0.1', '9000')) }) },
  },
  {
    id: 'same-node',
    title: 'Same node: through the node',
    caption: 'Each pod has a veth cable to its node. The node knows which cable leads to 10.244.1.3 and passes the packet on. There is no NAT: shop sees the client’s own address.',
    focus: { actors: ['node1', 'shop'], packet: 's' },
    set: packets({ l: null, s: get('Request to shop', 'n1-shop', 'shop', http(CLIENT, SHOP, '8080')) }),
  },
  {
    id: 'other-node',
    title: 'Another node: which one has this address?',
    caption: 'Every node gets its own block of pod addresses. 10.244.2.0/24 belongs to node 2. The network plugin (CNI) told node 1 so. The company network between the nodes knows nothing about pods.',
    focus: { actors: ['client', 'node1'], packet: 'c' },
    set: packets({ s: null, c: get('Request to web', 'client', 'n1-client', across) }),
  },
  {
    id: 'tunnel',
    title: 'So node 1 wraps it',
    caption: 'It puts the packet into a UDP packet to node 2. The token has a second frame now. Open it to see both sets of addresses. For the network in between, only the nodes are talking.',
    focus: { actors: ['node1', 'node2'], packet: 't' },
    set: packets({ c: null, t: get('Request in the tunnel', 'n1-out', 'n2-in', across, { outer: vxlan }) }),
  },
  {
    id: 'arrive',
    title: 'Node 2 unwraps and delivers',
    caption: 'web sees a request from 10.244.1.4, the real address of the client pod. This is the promise of Kubernetes: every pod can reach every other pod directly, without NAT.',
    focus: { actors: ['node2', 'web'], packet: 'w' },
    set: packets({ t: null, w: get('Request to web', 'n2-web', 'web', across) }),
  },
];

const policy: Step[] = [
  {
    id: 'open',
    title: 'By default, everybody may talk to everybody',
    caption: 'The pod shop has no business with web, and still it can connect. In a cluster without policies, one hacked pod can try every other one.',
    focus: { actors: ['shop', 'web'], packet: 'a' },
    set: { ...packets({ a: get('Request from shop', 'n2-web', 'web', http(SHOP, WEB, '8080')) }), actors: { web: { note: 'accepts everybody' } } },
  },
  {
    id: 'policy',
    title: 'A policy names who may come in',
    caption: 'A NetworkPolicy selects web and allows only pods with the label `app: client`, on port 8080. As soon as one policy selects a pod, everything that no policy allows is refused.',
    focus: { actors: ['web'] },
    set: { ...packets({ a: null }), actors: { web: { note: 'only app: client', tone: 'ok' } } },
  },
  {
    id: 'denied',
    title: 'Shop is stopped before the pod',
    caption: 'The CNI plugin enforces the rule on the node of web, before the packet reaches the pod. It drops it in silence, so shop sees a timeout. Some plugins, such as plain Flannel, ignore policies altogether.',
    focus: { actors: ['node2', 'shop'], packet: 'd' },
    set: { ...packets({ d: get('Request from shop', 'n1-out', 'n2-in', http(SHOP, WEB, '8080'), { status: 'dropped', outer: vxlan }) }), actors: { shop: { note: 'timed out', tone: 'bad' } } },
  },
  {
    id: 'allowed',
    title: 'The client still gets through',
    caption: 'It carries the right label. Policies look at labels and not at addresses, because the address of a pod changes each time it is replaced.',
    focus: { actors: ['client', 'web'], packet: 'w' },
    set: packets({ d: null, w: get('Request from the client', 'n2-web', 'web', across) }),
  },
  {
    id: 'dns',
    title: 'The usual trap: DNS',
    caption: 'Now somebody also limits what the client may send, and allows only web on 8080. The name `web` can no longer be looked up, so everything fails. A policy for outgoing traffic must allow port 53 to the cluster’s DNS.',
    focus: { actors: ['client'] },
    set: { ...packets({ w: null }), actors: { client: { note: 'cannot look up web', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Compare the name with the address',
    caption: 'In the client, `curl --max-time 3 http://web` says “Resolving timed out”, while `curl http://10.244.2.2:8080` works: DNS is blocked. `kubectl get networkpolicy -A` lists the rules, `kubectl describe` shows whom they select.',
    focus: { actors: ['client', 'web'] },
  },
];

const routedWorks: Step[] = [
  {
    id: 'send',
    title: 'The same request, another plugin',
    caption: 'Here the nodes have ordinary routes to each other’s pods. On node 1, `ip route` shows `10.244.2.0/24 via 172.18.0.4`. That is node 2.',
    focus: { actors: ['client', 'node1'], packet: 'c' },
    set: { ...packets({ c: get('Request to web', 'client', 'n1-client', across) }), actors: { node1: { note: '10.244.2.0/24 → node 2' } } },
  },
  {
    id: 'route',
    title: 'The packet travels as it is',
    caption: 'No wrapper, no lost 50 bytes, and a capture on the wire shows the pods’ own addresses. The price: the network between the nodes must be able to deliver packets for pod addresses.',
    focus: { actors: ['node1', 'node2'], packet: 't' },
    set: packets({ c: null, t: get('Request to web', 'n1-out', 'n2-in', across) }),
  },
  {
    id: 'arrive',
    title: 'And arrives the same way',
    caption: 'For the pods nothing is different. If all nodes share one subnet, simple routes are enough. In larger networks, the nodes tell the routers about their pods with BGP, as Calico and Cilium can.',
    focus: { actors: ['node2', 'web'], packet: 'w' },
    set: { ...packets({ t: null, w: get('Request to web', 'n2-web', 'web', across) }), actors: { node2: { note: '10.244.1.0/24 → node 1' } } },
  },
];

const noRoute: Step[] = [
  {
    id: 'send',
    title: 'A router between the nodes',
    caption: 'Now the nodes are in different subnets, or in a cloud that checks addresses. Node 1 sends the packet for 10.244.2.2 as it is.',
    focus: { actors: ['node1'], packet: 'c' },
    set: { ...packets({ c: get('Request to web', 'client', 'n1-client', across) }), actors: { node1: { note: '10.244.2.0/24 → node 2' } } },
  },
  {
    id: 'lost',
    title: 'The network does not know pod addresses',
    caption: 'The router in between has no route for 10.244.2.0/24. A cloud network also drops packets whose source is not the address of the machine. The request never arrives.',
    focus: { actors: ['node1', 'node2'], packet: 't' },
    set: packets({ c: null, t: get('Request to web', 'n1-out', 'n2-in', across, { status: 'lost' }) }),
  },
  {
    id: 'choices',
    title: 'Teach the network, or wrap the packet',
    caption: 'Either the network learns the routes, by BGP or from the cloud’s own plugin. Or you use an overlay. This is the whole choice between “routed” and “overlay”. Some plugins wrap only what has to cross a router.',
    focus: { actors: ['node1', 'node2'] },
    set: packets({ t: null }),
  },
  {
    id: 'confirm',
    title: 'Same node works, other node does not',
    caption: '`kubectl get pods -o wide` shows which node each pod is on. If only requests between nodes fail, run `tcpdump -ni eth0 host 10.244.2.2` on both nodes. Leaves node 1, never reaches node 2: it is the network in between.',
    focus: { actors: ['node1', 'node2'] },
  },
];

const stage = (node: string): MapStage => ({
  kind: 'map',
  size: both({ w: 1000, h: 330 }, { w: 358, h: 594 }),
  groups: [
    { id: 'g1', name: `Node 1, ${NODE1}`, box: both({ x: 0, y: 0, w: 466, h: 330 }, { x: 0, y: 0, w: 358, h: 306 }) },
    { id: 'g2', name: `Node 2, ${NODE2}`, box: both({ x: 534, y: 0, w: 466, h: 330 }, { x: 0, y: 344, w: 358, h: 250 }) },
  ],
  actors: [
    { id: 'client', name: 'Pod client', icon: 'chip', role: CLIENT, box: both({ x: 14, y: 36, w: 200, h: 136 }, { x: 10, y: 34, w: 164, h: 116 }) },
    { id: 'shop', name: 'Pod shop', icon: 'server', role: SHOP, box: both({ x: 14, y: 192, w: 200, h: 124 }, { x: 184, y: 34, w: 164, h: 116 }) },
    { id: 'node1', name: 'Node network', icon: 'router', role: node, box: both({ x: 286, y: 36, w: 166, h: 280 }, { x: 10, y: 204, w: 338, h: 88 }) },
    { id: 'node2', name: 'Node network', icon: 'router', role: node, box: both({ x: 548, y: 36, w: 166, h: 280 }, { x: 10, y: 378, w: 338, h: 76 }) },
    { id: 'web', name: 'Pod web', icon: 'server', role: WEB, box: both({ x: 786, y: 108, w: 200, h: 136 }, { x: 10, y: 508, w: 338, h: 76 }) },
  ],
  places: {
    'lo-a': both({ x: 56, y: 128 }, { x: 46, y: 118 }),
    'lo-b': both({ x: 172, y: 128 }, { x: 140, y: 118 }),
    client: both({ x: 214, y: 104 }, { x: 92, y: 150 }),
    shop: both({ x: 214, y: 254 }, { x: 266, y: 150 }),
    'n1-client': both({ x: 286, y: 104 }, { x: 92, y: 204 }),
    'n1-shop': both({ x: 286, y: 254 }, { x: 266, y: 204 }),
    'n1-out': both({ x: 452, y: 176 }, { x: 290, y: 292 }),
    'n2-in': both({ x: 548, y: 176 }, { x: 290, y: 378 }),
    'n2-web': both({ x: 714, y: 176 }, { x: 290, y: 454 }),
    web: both({ x: 786, y: 176 }, { x: 290, y: 508 }),
  },
  links: [
    { id: 'c', from: 'client', to: 'n1-client' },
    { id: 'w', from: 'n1-shop', to: 'shop' },
    { id: 'n', from: 'n1-out', to: 'n2-in' },
    { id: 'v', from: 'n2-web', to: 'web' },
  ],
});

export const A24: Scene = {
  id: 'A24',
  title: 'Pod to pod',
  question: 'How does one pod reach another?',
  views: [
    {
      id: 'overlay',
      label: 'With a tunnel',
      stage: stage('wraps in VXLAN'),
      tracks: [
        { id: 'works', label: 'All working', steps: overlayWorks },
        { id: 'policy', label: 'A policy says no', steps: policy },
      ],
    },
    {
      id: 'routed',
      label: 'With routes',
      stage: stage('plain routes'),
      tracks: [
        { id: 'works', label: 'All working', steps: routedWorks },
        { id: 'no-route', label: 'Network without the routes', steps: noRoute },
      ],
    },
  ],
};
