import type { Headers, MessageState, PacketState, Scene, Step } from '../engine/types';
import { ethernet, header, ipv4, mac } from './shared';

/*
  A18: what can each firewall see?

  The answers to DROP and REJECT, and the answer that a stateless filter blocked because
  nobody allowed the high ports, were seen in a private lab with nftables on 2026-12-23.
*/

const VISITOR = '198.51.100.20';
const SITE = '203.0.113.10';
const WAF = '10.0.0.5';
const APP = '10.0.0.11';

const l2 = ethernet(mac('02'), mac('10'));
const tcp = (from: string, to: string, more: Record<string, string> = {}) => ({ ...header('TCP', 'TCP', { 'Source port': from, 'Destination port': to, ...more }), line: `:${to}`, detail: `port ${to}` });
const ip = (from: string, to: string) => ({ ...ipv4(from, to, { Protocol: '6 (TCP)' }), line: `.${to.split('.')[3] ?? ''}`, detail: to });

const GOOD = '/products?id=42';
const BAD = "/products?id=42' OR '1'='1";

const http = (path: string, sealed: boolean) => ({
  ...header('HTTP', 'HTTP', { Method: 'GET', Path: path, Host: 'www.example.com' }),
  line: path === GOOD ? '?id=42' : "' OR 1",
  detail: path === GOOD ? 'GET ?id=42' : "id=42' OR '1'='1",
  sealed,
});
const tls = { ...header('TLS record', 'TLS', { Type: 'Application data', Version: 'TLS 1.3' }), line: 'closed', detail: 'record' };

const onTheWay = (path: string): Headers => ({ l7: http(path, true), tls, l4: tcp('51000', '443'), l3: ip(VISITOR, SITE), l2 });
const opened = (path: string): Headers => ({ l7: http(path, false), tls: { ...tls, line: 'opened', detail: 'opened here' }, l4: tcp('51000', '443'), l3: ip(VISITOR, SITE), l2 });
const closing = (path: string): Headers => ({ ...opened(path), tls: { ...tls, detail: 'encrypts it' } });
const inside = (path: string): Headers => ({ l7: http(path, false), l4: tcp('40100', '8080'), l3: ip(WAF, APP), l2: ethernet(mac('20'), mac('11')) });

const request = (path: string, at: string, headers: Headers, status?: 'dropped'): PacketState => ({ name: path === GOOD ? 'Request' : 'Attack', at, headers, ...(status ? { status } : {}) });

const works: Step[] = [
  {
    id: 'request',
    title: 'One request, three checkpoints',
    caption: 'A visitor opens a product page over HTTPS. On the way to the app, the request passes three kinds of firewall. A device is drawn as high as the highest layer it can read.',
    focus: { actors: ['visitor'], layers: ['l7', 'tls', 'l4', 'l3'] },
    set: { packets: { r: request(GOOD, 'visitor', closing(GOOD)) } },
  },
  {
    id: 'stateless',
    title: 'A stateless filter compares numbers',
    caption: 'It looks at each packet alone: the addresses, the protocol and the ports. Its rule says that anyone may reach port 443 of this server. The content is encrypted, and it would not look at it anyway.',
    focus: { actors: ['filter'], layers: ['l4', 'l3'], packet: 'r' },
    set: { packets: { r: { at: 'filter', headers: onTheWay(GOOD) } } },
  },
  {
    id: 'stateful',
    title: 'A stateful firewall remembers',
    caption: 'It reads the same headers, but it keeps a table of connections. It knows that this packet belongs to a connection that began with a proper handshake. A packet that fits no connection is thrown away.',
    focus: { actors: ['firewall'], layers: ['l4', 'l3'], packet: 'r' },
    set: { packets: { r: { at: 'firewall' } } },
  },
  {
    id: 'waf',
    title: 'The WAF opens the envelope',
    caption: 'A web application firewall is a reverse proxy. It holds the certificate, so it can decrypt. Only now can somebody see the method, the path and the parameters. They look normal.',
    focus: { actors: ['waf'], layers: ['l7', 'tls', 'l4', 'l3'], packet: 'r' },
    set: { packets: { r: { at: 'waf', headers: opened(GOOD) } } },
  },
  {
    id: 'app',
    title: 'The app gets a clean request',
    caption: 'The WAF makes its own connection to the app. The app sees the address of the WAF, so the visitor’s address has to travel in a header, as with every proxy.',
    focus: { actors: ['app'], layers: ['l7', 'l4', 'l3'], packet: 'r' },
    set: { packets: { r: { at: 'app', headers: { ...inside(GOOD), tls: null } } } },
  },
  {
    id: 'answer',
    title: 'The answer needs permission too',
    caption: 'It goes from port 443 to port 51000. The stateful firewall finds the connection in its table and lets it out. The stateless filter has no memory. It needs a second rule that allows answers to all high ports.',
    focus: { actors: ['firewall', 'filter'], layers: ['l4', 'l3'], packet: 'a' },
    set: {
      packets: {
        r: null,
        a: {
          name: 'Answer',
          at: 'filter',
          headers: {
            l7: { ...header('HTTP', 'HTTP', { Status: '200 OK' }), sealed: true },
            tls,
            l4: tcp('443', '51000'),
            l3: ip(SITE, VISITOR),
            l2: ethernet(mac('10'), mac('02')),
          },
        },
      },
    },
  },
];

const attack: Step[] = [
  {
    id: 'sent',
    title: 'An attack that looks like a visit',
    caption: 'Someone adds a piece of SQL to a parameter and hopes that the app puts it into a database query. To the network it is an ordinary HTTPS request.',
    focus: { actors: ['visitor'], layers: ['l7'], packet: 'x' },
    set: { packets: { x: request(BAD, 'visitor', closing(BAD)) } },
  },
  {
    id: 'filter-passes',
    title: 'Port 443 is allowed',
    caption: 'The stateless filter sees a packet to an allowed port and lets it through. It did its job. The rule has nothing to say about what is inside.',
    focus: { actors: ['filter'], layers: ['l4', 'l3'], packet: 'x' },
    set: { packets: { x: { at: 'filter', headers: onTheWay(BAD) } } },
  },
  {
    id: 'firewall-passes',
    title: 'The connection is perfectly valid',
    caption: 'The stateful firewall finds a complete handshake and a packet in the right order. It lets it through as well. An open port is an open door for everything that fits through it.',
    focus: { actors: ['firewall'], layers: ['l4', 'l3'], packet: 'x' },
    set: { packets: { x: { at: 'firewall' } } },
  },
  {
    id: 'waf-blocks',
    title: 'The WAF reads it and says no',
    caption: 'After decryption, the parameter matches a pattern for SQL injection. The WAF answers `403 Forbidden` itself. The app never sees the request.',
    focus: { actors: ['waf'], layers: ['l7'], packet: 'x' },
    set: { packets: { x: { at: 'waf', status: 'dropped', headers: opened(BAD) } } },
  },
  {
    id: 'not-a-repair',
    title: 'A net, not a repair',
    caption: 'Patterns can be avoided, and a WAF that can be walked around protects nothing. Fix the app so that input never becomes SQL, and let the app accept connections from the WAF only.',
    focus: { actors: ['waf', 'app'], layers: ['l7'] },
  },
  {
    id: 'confirm',
    title: 'Test it on your own site',
    caption: "Run `curl -s -o /dev/null -w '%{http_code}' 'https://www.example.com/?id=1%27%20OR%20%271%27=%271'` with your own name. `403` and a line in the WAF’s log mean that it was seen. Then try the server’s own address.",
    focus: { actors: ['waf'], layers: ['l7'] },
  },
];

const CLIENT_PORT = '51000';
const segment = (flags: string, back: boolean): Headers => ({
  l4: header('TCP', 'TCP', { Flags: flags, 'Source port': back ? '443' : CLIENT_PORT, 'Destination port': back ? CLIENT_PORT : '443' }),
  l3: ipv4(back ? SITE : VISITOR, back ? VISITOR : SITE),
});
const msg = (from: 'client' | 'fw', at: number, label: string, headers: Headers, more: Partial<MessageState> = {}): MessageState => ({
  from,
  to: from === 'client' ? 'fw' : 'client',
  at,
  takes: 1,
  label,
  layer: 'l4',
  headers,
  ...more,
});

const allowed: Step[] = [
  {
    id: 'knock',
    title: 'The port is allowed',
    caption: 'The client sends a SYN to port 443. A rule allows it, so the packet reaches the server behind the firewall.',
    focus: { packet: 'syn' },
    set: { messages: { syn: msg('client', 0.8, 'SYN to port 443', segment('SYN', false)) }, marks: { ok: { lane: 'fw', at: 2, text: 'rule: accept', tone: 'ok' } } },
  },
  {
    id: 'open',
    title: 'The server answers',
    caption: 'A SYN-ACK comes back and the connection opens. This is what a port scan calls open.',
    focus: { packet: 'ack' },
    set: { messages: { ack: msg('fw', 2.4, 'SYN-ACK', segment('SYN, ACK', true)) }, marks: { up: { lane: 'client', at: 3.7, text: 'connected', tone: 'ok' } } },
  },
];

const reject: Step[] = [
  {
    id: 'knock',
    title: 'The port is not allowed',
    caption: 'The client sends a SYN. The first rule that fits says `reject`.',
    focus: { packet: 'syn' },
    set: { messages: { syn: msg('client', 0.8, 'SYN', segment('SYN', false)) }, marks: { no: { lane: 'fw', at: 2, text: 'rule: reject', tone: 'bad' } } },
  },
  {
    id: 'told',
    title: 'The firewall says no, at once',
    caption: 'By default, Linux sends an ICMP message, “port unreachable”. With `reject with tcp reset` it sends a RST, which looks the same as a port where nothing listens.',
    focus: { packet: 'icmp' },
    set: {
      messages: { icmp: msg('fw', 2.4, 'ICMP: port unreachable', { l3: ipv4(SITE, VISITOR, { Protocol: '1 (ICMP)', 'ICMP type': '3, code 3 (port unreachable)' }) }, { layer: 'l3' }) },
      marks: { err: { lane: 'client', at: 3.7, text: 'failed after 0 ms', tone: 'bad' } },
    },
  },
  {
    id: 'confirm',
    title: 'Fast failure means that something answered',
    caption: 'Run `curl -v https://www.example.com/`. If it fails within milliseconds with “Could not connect”, somebody sent an answer: the server or a firewall. This is kind to your own users, so use it inside your network.',
    focus: { actors: ['client'] },
  },
];

const drop: Step[] = [
  {
    id: 'knock',
    title: 'The same knock, another rule',
    caption: 'This firewall says `drop`. The packet disappears and nobody is told.',
    focus: { packet: 'syn' },
    set: { messages: { syn: msg('client', 0.8, 'SYN', segment('SYN', false)) }, marks: { no: { lane: 'fw', at: 2, text: 'rule: drop', tone: 'bad' } } },
  },
  {
    id: 'again',
    title: 'The client can only wait and try again',
    caption: 'For the client, silence could also mean a lost packet or a dead server. It sends the SYN again, several times, with pauses.',
    focus: { packet: 's3' },
    set: {
      messages: { s2: msg('client', 2.8, 'SYN again', segment('SYN', false), { tick: '+1 s' }), s3: msg('client', 4.4, 'SYN again', segment('SYN', false), { tick: '+1 s' }) },
    },
  },
  {
    id: 'timeout',
    title: 'Much later: a timeout',
    caption: 'The program gives up after its own limit, or after about two minutes on Linux. A scanner must wait too, and calls the port filtered. So DROP slows down scans, but it also slows down your own search for faults.',
    focus: { actors: ['client'] },
    set: { marks: { err: { lane: 'client', at: 6.2, text: 'timed out', tone: 'bad' } } },
  },
  {
    id: 'confirm',
    title: 'Look on the server, not on the client',
    caption: 'Run `tcpdump -nn port 443` on the server. SYNs arrive but nothing goes out: a rule on this machine drops them. `nft list ruleset` shows the counter that grows. No SYN at all: it is dropped before.',
    focus: { actors: ['fw'] },
  },
];

export const A18: Scene = {
  id: 'A18',
  title: 'Firewalls',
  question: 'What can each firewall see?',
  views: [
    {
      id: 'layers',
      label: 'Who can read what',
      stage: {
        kind: 'layers',
        actors: [
          { id: 'visitor', name: 'Visitor', detail: VISITOR, icon: 'browser', reads: ['l7', 'tls', 'l4', 'l3', 'l2'] },
          { id: 'filter', name: 'Stateless filter', detail: 'rules only', icon: 'router', reads: ['l4', 'l3', 'l2'] },
          { id: 'firewall', name: 'Stateful firewall', detail: 'rules, memory', icon: 'chip', reads: ['l4', 'l3', 'l2'] },
          { id: 'waf', name: 'WAF', detail: SITE, icon: 'balancer', reads: ['l7', 'tls', 'l4', 'l3', 'l2'] },
          { id: 'app', name: 'App', detail: APP, icon: 'server', reads: ['l7', 'tls', 'l4', 'l3', 'l2'] },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'allowed-port', label: 'Attack on an open port', steps: attack },
      ],
    },
    {
      id: 'refusal',
      label: 'Two ways to say no',
      stage: {
        kind: 'sequence',
        rows: 7,
        lanes: [
          { id: 'client', name: 'Client', detail: VISITOR, icon: 'laptop' },
          { id: 'fw', name: 'Server', detail: `firewall on port 443`, icon: 'server' },
        ],
      },
      tracks: [
        { id: 'accept', label: 'Allowed', steps: allowed, rows: 4.4 },
        { id: 'reject', label: 'REJECT', steps: reject, rows: 4.4 },
        { id: 'drop', label: 'DROP', steps: drop },
      ],
    },
  ],
};
