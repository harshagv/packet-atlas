import type { Headers, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header, ipv4 } from './shared';

/*
  A25: how does a Service pick a pod?

  The Service address, the rule on the node, the two pods behind it and the refused
  connection without ready pods were seen in labs/kind with Kubernetes 1.37 on 2026-12-23.
*/

const CLIENT = '10.244.1.4';
const SERVICE = '10.96.215.60';
const POD1 = '10.244.1.2';
const POD2 = '10.244.2.2';
const DNS = '10.96.0.10';

const web = (from: string, to: string, back = false): Headers => ({
  l7: back ? header('HTTP', 'HTTP', { Status: '200 OK' }) : header('HTTP', 'HTTP', { Method: 'GET', Path: '/hostname', Host: 'web' }),
  l4: header('TCP', 'TCP', back ? { 'Source port': from === SERVICE ? '80' : '8080', 'Destination port': '51000' } : { 'Source port': '51000', 'Destination port': to === SERVICE ? '80' : '8080' }),
  l3: ipv4(from, to),
});
const token = (name: string, tag: string, start: string, at: string, headers: Headers, status?: 'dropped'): PacketState => ({ name, tag, layer: 'l7', from: start, at, headers, ...(status ? { status } : {}) });
const packets = (set: Record<string, Patch<PacketState> | null>): Patch<SceneState> => ({ packets: set });
const rules = (rows: Record<string, Patch<TableRow> | null>): Patch<SceneState> => ({ tables: { rules: { rows } } });

const READY: Record<string, TableRow> = { p1: { cells: ['web-1', `${POD1}:8080`, 'yes'] }, p2: { cells: ['web-2', `${POD2}:8080`, 'yes'] } };

const works: Step[] = [
  {
    id: 'name',
    title: 'First a name',
    caption: 'Pods come and go, and their addresses change. So the client asks the cluster’s DNS for `web`. The search list in the pod turns this into web.atlas.svc.cluster.local.',
    focus: { actors: ['client', 'dns'], packet: 'q' },
    set: { ...packets({ q: token('DNS query', 'DNS', 'c-dns', 'dns', { l7: header('DNS', 'DNS', { Question: 'web.atlas.svc.cluster.local A' }), l4: header('UDP', 'UDP', { 'Destination port': '53' }), l3: ipv4(CLIENT, DNS) }) }), ...rules(READY) },
  },
  {
    id: 'cluster-ip',
    title: 'An address that no machine has',
    caption: 'The answer is 10.96.215.60, the ClusterIP. It stays the same as long as the Service exists. No interface anywhere has this address. It lives only in rules on every node.',
    focus: { actors: ['client'], packet: 'r' },
    set: { ...packets({ q: null, r: token('DNS answer', 'DNS', 'dns', 'c-dns', { l7: header('DNS', 'DNS', { Answer: `web.atlas.svc.cluster.local A ${SERVICE}` }), l3: ipv4(DNS, CLIENT) }) }), actors: { client: { note: `web = ${SERVICE}` } } },
  },
  {
    id: 'send',
    title: 'The first packet reaches the node',
    caption: 'The client connects to 10.96.215.60, port 80. On its own node, the kernel finds a rule for this address. The program kube-proxy wrote it there. Some plugins do this job themselves, with eBPF.',
    focus: { actors: ['client', 'rules'], packet: 's' },
    set: packets({ r: null, s: token('Request to the Service', 'GET', 'c', 'rules-in', web(CLIENT, SERVICE)) }),
  },
  {
    id: 'dnat',
    title: 'The rule picks a pod',
    caption: 'It chooses one of the ready pods at random and writes its address and port over the destination (DNAT). Compare the headers with the step before. From here on, it is ordinary pod traffic.',
    focus: { actors: ['rules', 'web2'], packet: 'd' },
    set: { ...packets({ s: null, d: token('Request, rewritten', 'GET', 'to-2', 'web2', web(CLIENT, POD2)) }), ...rules({ p2: { tone: 'hit' } }) },
  },
  {
    id: 'answer',
    title: 'The answer is translated back',
    caption: 'The pod answers the client directly. The client’s node remembers the connection and puts the Service address back as the sender. The client never learns which pod it was.',
    focus: { actors: ['rules', 'client'], packet: 'b' },
    set: packets({ d: null, b: token('Answer, translated back', '200', 'rules-in', 'c', web(SERVICE, CLIENT, true)) }),
  },
  {
    id: 'per-connection',
    title: 'One choice for each connection',
    caption: 'A new connection may go to web-1. But all requests inside one connection stay with one pod. That is why gRPC, which keeps one connection open, sends everything to a single pod.',
    focus: { actors: ['rules', 'web1'], packet: 'n' },
    set: { ...packets({ b: null, n: token('Another connection', 'GET', 'to-1', 'web1', web(CLIENT, POD1)) }), ...rules({ p1: { tone: 'hit' }, p2: { tone: null } }) },
  },
];

const empty: Step[] = [
  {
    id: 'not-ready',
    title: 'The pods run, but they are not ready',
    caption: 'After a bad release, the readiness probe fails in both pods. `kubectl get pods` says Running, with `0/1` beside it. Kubernetes marks both as not ready, and every node removes them from its rule.',
    focus: { actors: ['web1', 'web2', 'rules'] },
    set: { ...rules({ p1: { cells: ['web-1', `${POD1}:8080`, 'no'], tone: 'bad' }, p2: { cells: ['web-2', `${POD2}:8080`, 'no'], tone: 'bad' } }), actors: { web1: { note: 'not ready', tone: 'bad' }, web2: { note: 'not ready', tone: 'bad' }, client: { note: `web = ${SERVICE}` } } },
  },
  {
    id: 'refused',
    title: 'The Service refuses at once',
    caption: 'The name still resolves and the Service still exists. But there is no pod to send to, so the node answers “refused”. It looks as if the program were not running, and in a way that is true.',
    focus: { actors: ['client', 'rules'], packet: 's' },
    set: { ...packets({ s: token('Request to the Service', 'GET', 'c', 'rules-in', web(CLIENT, SERVICE), 'dropped') }), actors: { client: { note: 'Could not connect', tone: 'bad' } } },
  },
  {
    id: 'selector',
    title: 'Or the label does not match',
    caption: 'The same happens with healthy pods if the Service looks for `app: wbe` and the pods say `app: web`. Kubernetes reports no error: a Service without pods is allowed. The list is simply empty.',
    focus: { actors: ['rules'] },
    set: { ...packets({ s: null }), ...rules({ p1: null, p2: null }), actors: { web1: { note: 'app: web', tone: null }, web2: { note: 'app: web', tone: null }, rules: { note: 'looks for app: wbe', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Look at the list of pods behind the Service',
    caption: '`kubectl get endpointslices -l kubernetes.io/service-name=web` shows `<unset>` or no ready address. Then compare `kubectl describe service web` (Selector) with `kubectl get pods --show-labels`.',
    focus: { actors: ['rules'] },
  },
];

/* ----------------------------------------------------------- from outside */

const VISITOR = '198.51.100.20';
const PUBLIC = '203.0.113.10';
const GATE = '10.244.1.7';

const shop = (from: string, to: string, port: string, more: Record<string, string> = {}): Headers => ({
  l7: header('HTTP', 'HTTP', { Method: 'GET', Path: '/cart', Host: 'shop.example.com', ...more }),
  l4: header('TCP', 'TCP', { 'Destination port': port }),
  l3: ipv4(from, to),
});
const ROUTES: Record<string, TableRow> = { api: { cells: ['/api', 'Service api'] }, web: { cells: ['/', 'Service web'] } };
const routes = (rows: Record<string, Patch<TableRow> | null>): Patch<SceneState> => ({ tables: { routes: { rows } } });

const outside: Step[] = [
  {
    id: 'public',
    title: 'From outside, a ClusterIP is useless',
    caption: 'It exists only inside the cluster. A visitor needs a public address. A Service of type LoadBalancer asks the cloud for one, or MetalLB in your own data centre. It leads to a gateway inside the cluster.',
    focus: { actors: ['visitor', 'lb'], packet: 'a' },
    set: { ...packets({ a: token('Request', 'GET', 'visitor', 'lb-in', shop(VISITOR, PUBLIC, '443')) }), ...routes(ROUTES) },
  },
  {
    id: 'gateway',
    title: 'The gateway is a proxy in a pod',
    caption: 'It holds the certificate, decrypts the request and reads the host name and the path. So it works on layer 7, while the Service before it only knew addresses and ports.',
    focus: { actors: ['lb', 'gateway'], packet: 'b' },
    set: packets({ a: null, b: token('Request', 'GET', 'lb-out', 'gw-in', shop(VISITOR, GATE, '8443')) }),
  },
  {
    id: 'route',
    title: 'A route picks the Service',
    caption: 'An HTTPRoute says which host and path belong to which Service. `/cart` fits the line for `/`. The platform team owns the Gateway, and each app team owns its own routes.',
    focus: { actors: ['gateway'], packet: 'b' },
    set: routes({ web: { tone: 'hit' } }),
  },
  {
    id: 'pod',
    title: 'And the gateway picks a ready pod',
    caption: 'Many gateways read the list of pods themselves and connect straight to one of them. So they can spread single requests, not only connections. The visitor’s address travels in a header.',
    focus: { actors: ['gateway', 'pod'], packet: 'c' },
    set: packets({ b: null, c: token('Request, passed on', 'GET', 'gw-out', 'pod', shop(GATE, POD2, '8080', { 'X-Forwarded-For': VISITOR })) }),
  },
];

const outsideEmpty: Step[] = [
  {
    id: 'arrives',
    title: 'The request reaches the gateway',
    caption: 'The address answers, the certificate is right, and the route fits. Everything in front works.',
    focus: { actors: ['gateway'], packet: 'b' },
    set: { ...packets({ b: token('Request', 'GET', 'lb-out', 'gw-in', shop(VISITOR, GATE, '8443')) }), ...routes({ ...ROUTES, web: { cells: ['/', 'Service web'], tone: 'hit' } }) },
  },
  {
    id: 'nobody',
    title: 'But no pod is ready',
    caption: 'Inside the cluster a client would see “refused”. Here the gateway answers for the missing pods: usually `503 Service Unavailable`. The visitor gets a proper error page, from the gateway and not from your app.',
    focus: { actors: ['gateway', 'pod'], packet: 'e' },
    set: { ...packets({ b: null, e: token('Error from the gateway', '503', 'gw-in', 'lb-out', { l7: header('HTTP', 'HTTP', { Status: '503 Service Unavailable', 'Sent by': 'the gateway' }), l3: ipv4(GATE, VISITOR) }) }), actors: { pod: { note: 'not ready', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Whose 503 is it?',
    caption: 'If your app’s log has no line for the request, the gateway sent the error. `kubectl get endpointslices` shows no ready pod. `kubectl describe httproute` tells you whether the route was accepted at all.',
    focus: { actors: ['gateway'] },
  },
];

export const A25: Scene = {
  id: 'A25',
  title: 'Kubernetes Services',
  question: 'How does a Service pick a pod?',
  views: [
    {
      id: 'inside',
      label: 'Inside the cluster',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 336 }, { w: 358, h: 492 }),
        actors: [
          { id: 'client', name: 'Pod client', icon: 'chip', role: CLIENT, box: both({ x: 0, y: 44, w: 216, h: 230 }, { x: 0, y: 0, w: 172, h: 104 }) },
          { id: 'dns', name: 'Cluster DNS', icon: 'nameserver', role: `CoreDNS, ${DNS}`, box: both({ x: 306, y: 0, w: 386, h: 80 }, { x: 234, y: 0, w: 124, h: 104 }) },
          { id: 'rules', name: 'Rules on the client’s node', icon: 'router', role: `for ${SERVICE}:80`, box: both({ x: 306, y: 126, w: 386, h: 210 }, { x: 0, y: 158, w: 358, h: 186 }) },
          { id: 'web1', name: 'Pod web-1', icon: 'server', role: POD1, box: both({ x: 790, y: 108, w: 210, h: 102 }, { x: 0, y: 400, w: 172, h: 92 }) },
          { id: 'web2', name: 'Pod web-2', icon: 'server', role: POD2, box: both({ x: 790, y: 234, w: 210, h: 102 }, { x: 186, y: 400, w: 172, h: 92 }) },
        ],
        places: {
          'c-dns': both({ x: 216, y: 62 }, { x: 172, y: 52 }),
          dns: both({ x: 306, y: 40 }, { x: 234, y: 52 }),
          c: both({ x: 216, y: 206 }, { x: 86, y: 104 }),
          'rules-in': both({ x: 306, y: 206 }, { x: 86, y: 158 }),
          'to-1': both({ x: 692, y: 159 }, { x: 86, y: 344 }),
          'to-2': both({ x: 692, y: 285 }, { x: 272, y: 344 }),
          web1: both({ x: 790, y: 159 }, { x: 86, y: 400 }),
          web2: both({ x: 790, y: 285 }, { x: 272, y: 400 }),
        },
        links: [
          { id: 'd', from: 'c-dns', to: 'dns' },
          { id: 'r', from: 'c', to: 'rules-in' },
          { id: 'a', from: 'to-1', to: 'web1' },
          { id: 'b', from: 'to-2', to: 'web2' },
        ],
        tables: [
          {
            id: 'rules',
            title: 'Pods behind the Service',
            columns: ['Pod', 'Address', 'Ready'],
            widths: both([0.24, 0.56, 0.2], [0.24, 0.56, 0.2]),
            box: both({ x: 336, y: 194, w: 344, h: 92 }, { x: 10, y: 216, w: 338, h: 82 }),
            capacity: 2,
            empty: 'No pod fits',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'no-endpoints', label: 'No ready pods', steps: empty },
      ],
    },
    {
      id: 'outside',
      label: 'From outside, with a Gateway',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 262 }, { w: 358, h: 634 }),
        groups: [{ id: 'cluster', name: 'The cluster', box: both({ x: 484, y: 0, w: 516, h: 262 }, { x: 0, y: 276, w: 358, h: 358 }) }],
        actors: [
          { id: 'visitor', name: 'Visitor', icon: 'browser', role: VISITOR, box: both({ x: 0, y: 70, w: 164, h: 122 }, { x: 0, y: 0, w: 358, h: 80 }) },
          { id: 'lb', name: 'Load balancer', icon: 'balancer', role: PUBLIC, box: both({ x: 236, y: 70, w: 178, h: 122 }, { x: 0, y: 138, w: 358, h: 80 }) },
          { id: 'gateway', name: 'Gateway', icon: 'balancer', role: 'shop.example.com', box: both({ x: 498, y: 36, w: 244, h: 212 }, { x: 10, y: 310, w: 338, h: 172 }) },
          { id: 'pod', name: 'Pod web-2', icon: 'server', role: POD2, box: both({ x: 816, y: 70, w: 170, h: 122 }, { x: 10, y: 540, w: 338, h: 80 }) },
        ],
        places: {
          visitor: both({ x: 164, y: 131 }, { x: 290, y: 80 }),
          'lb-in': both({ x: 236, y: 131 }, { x: 290, y: 138 }),
          'lb-out': both({ x: 414, y: 131 }, { x: 290, y: 218 }),
          'gw-in': both({ x: 498, y: 131 }, { x: 290, y: 310 }),
          'gw-out': both({ x: 742, y: 131 }, { x: 290, y: 482 }),
          pod: both({ x: 816, y: 131 }, { x: 290, y: 540 }),
        },
        links: [
          { id: 'v', from: 'visitor', to: 'lb-in' },
          { id: 'l', from: 'lb-out', to: 'gw-in' },
          { id: 'g', from: 'gw-out', to: 'pod' },
        ],
        tables: [
          { id: 'routes', title: 'HTTPRoutes', columns: ['Path', 'Goes to'], widths: both([0.36, 0.64], [0.4, 0.6]), box: both({ x: 526, y: 108, w: 206, h: 92 }, { x: 20, y: 368, w: 318, h: 82 }), capacity: 2, empty: 'No routes' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: outside },
        { id: 'no-endpoints', label: 'No ready pods, from outside', steps: outsideEmpty },
      ],
    },
  ],
};
