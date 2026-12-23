import type { HeaderState, Headers, LayerId, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header, ipv4 } from './shared';

/*
  A10: how is a DNS cache poisoned?

  Port and ID matching follow RFC 5452. Validation follows RFC 4035. The numbers in the
  scene are examples. No tool or packet recipe is shown.
*/

const IP = { laptop: '192.168.1.20', resolver: '192.0.2.53', real: '198.51.100.3' };
const NAME = 'www.example.com';
const GOOD = '203.0.113.10';
const BAD = '198.51.100.66';
const PORT = '54021';
const ID = '0x3a7c';

const dns = (name: string, tag: string, from: string, at: string, [src, dst]: [string, string], l4: Record<string, string>, l7: Record<string, string>, status?: 'dropped' | 'forged'): PacketState => ({
  name,
  tag,
  layer: 'l7',
  from,
  at,
  headers: { l7: header(name, 'DNS', l7), l4: header('UDP', 'UDP', l4), l3: ipv4(src, dst) },
  ...(status ? { status } : {}),
});

const question = dns('Question', 'A?', 'res-real', 'real', [IP.resolver, IP.real], { 'Source port': PORT, 'Destination port': '53' }, { ID, Question: `${NAME} A` });

const forged = (port: string, id: string, at: string, status: 'dropped' | 'forged' = 'forged'): PacketState =>
  dns('Forged answer', 'A', 'attacker', at, [`${IP.real} (false)`, IP.resolver], { 'Source port': '53', 'Destination port': port }, { ID: id, Answer: `${NAME} A ${BAD}`, Signature: 'none' }, status);

const honest = (status?: 'dropped'): PacketState =>
  dns('Real answer', 'A', 'real', 'res-real', [IP.real, IP.resolver], { 'Source port': '53', 'Destination port': PORT }, { ID, Answer: `${NAME} A ${GOOD}`, Signature: 'RRSIG by example.com' }, status);

const tables = (open: Patch<TableRow> | null | undefined, cached?: Patch<TableRow> | null): Patch<SceneState> => ({
  tables: {
    ...(open === undefined ? {} : { open: { rows: { q: open } } }),
    ...(cached === undefined ? {} : { cache: { rows: { www: cached } } }),
  },
});

const ASK: Step = {
  id: 'question',
  title: 'The resolver asks the real server',
  caption: `It chooses a random source port and a random ID, and notes both. Only a reply that arrives on that port with that ID will be accepted. Until then the question is open.`,
  focus: { actors: ['resolver', 'real'], packet: 'q' },
  set: { packets: { q: question }, actors: { resolver: { note: 'Waiting for one reply' } }, ...tables({ cells: [PORT, ID] }) },
};

const works: Step[] = [
  ASK,
  {
    id: 'guesses',
    title: 'The attacker tries to answer first',
    caption: 'It cannot see the question, so it has to guess. It sends many false replies in the hope that one has the right port and ID. Wrong guesses are ignored.',
    focus: { actors: ['attacker', 'resolver'], packet: 'f' },
    set: { packets: { q: null, f: forged('40112', '0x91d0', 'res-bad', 'dropped') }, actors: { attacker: { note: 'Guessing…', tone: 'bad' }, resolver: { note: 'Wrong port, wrong ID' } } },
  },
  {
    id: 'odds',
    title: 'Two secrets make guessing hard',
    caption: 'There are 65,536 IDs and about 64,000 usable ports. That makes more than four billion combinations, and the race lasts only until the real answer arrives.',
    focus: { actors: ['resolver'], packet: 'f' },
    set: { actors: { resolver: { note: '1 chance in 4 billion' } }, ...tables({ tone: 'hit' }) },
  },
  {
    id: 'lucky',
    title: 'Suppose one guess fits anyway',
    caption: 'Someone who can watch the network does not even need luck: the port and the ID are readable. The reply looks perfect. Without another check it would be accepted.',
    focus: { actors: ['attacker', 'resolver'], packet: 'l' },
    set: { packets: { f: null, l: forged(PORT, ID, 'res-bad') }, actors: { attacker: { note: 'One guess fits' }, resolver: { note: 'Port and ID fit' } } },
  },
  {
    id: 'rejected',
    title: 'DNSSEC asks for a signature',
    caption: 'The zone `example.com` is signed, and the resolver knows that from the zone above it. A reply without a valid signature is thrown away. The resolver asks again.',
    focus: { actors: ['resolver'], packet: 'l' },
    set: { packets: { l: { status: 'dropped' } }, actors: { resolver: { note: 'No valid signature: rejected' } } },
  },
  {
    id: 'genuine',
    title: 'The real answer passes',
    caption: 'It carries a signature that only the owner of the zone could make. The resolver checks it, stores the address and closes the question.',
    focus: { actors: ['real', 'resolver'], packet: 'r' },
    set: {
      packets: { l: null, r: honest() },
      actors: { resolver: { note: 'Signature is valid' }, attacker: { note: 'Too late', tone: null } },
      ...tables(null, { cells: [NAME, GOOD], tone: 'hit' }),
    },
  },
];

const POISONED: TableRow = { cells: [NAME, BAD], tone: 'bad' };

const off: Step[] = [
  ASK,
  {
    id: 'fits',
    title: 'One forged reply fits',
    caption: 'The odds are poor, but the attacker can try all day, or can watch the network and copy the numbers. This resolver does not check signatures.',
    focus: { actors: ['attacker', 'resolver'], packet: 'l' },
    set: { packets: { q: null, l: forged(PORT, ID, 'res-bad') }, actors: { attacker: { note: 'Port and ID fit', tone: 'bad' }, resolver: { note: 'Looks right: accepted' } } },
  },
  {
    id: 'poisoned',
    title: 'The false address goes into the cache',
    caption: 'The first reply that fits wins. The attacker also chose the TTL, so the lie can stay for a day. The question is closed.',
    focus: { actors: ['resolver'], packet: 'l' },
    set: { actors: { resolver: { note: 'Cache poisoned', tone: 'bad' } }, ...tables(null, POISONED) },
  },
  {
    id: 'late',
    title: 'The real answer comes too late',
    caption: 'No question is open any more, so the honest reply is ignored. It arrived a few milliseconds after the false one.',
    focus: { actors: ['real', 'resolver'], packet: 'r' },
    set: { packets: { l: null, r: honest('dropped') } },
  },
  {
    id: 'victims',
    title: 'Everyone who asks is misled',
    caption: 'One success hits every user of this resolver, and they did nothing wrong. For HTTPS sites the browser still shows a certificate error, because the attacker has no valid certificate.',
    focus: { actors: ['resolver', 'laptop'], packet: 'v' },
    set: {
      packets: { r: null, v: dns('Answer from cache', 'A', 'res-lap', 'laptop', [IP.resolver, IP.laptop], { 'Source port': '53' }, { Answer: `${NAME} A ${BAD}` }, 'forged') },
      actors: { laptop: { note: `Goes to ${BAD}`, tone: 'bad' } },
    },
  },
  {
    id: 'confirm',
    title: 'Compare the cache with the source',
    caption: `Run \`dig ${NAME}\` and \`dig @ns1.example.com ${NAME}\`. Different addresses need an explanation. To see whether your resolver validates, look for the \`ad\` flag in the reply for a signed name.`,
    focus: { actors: ['resolver', 'real'] },
    set: { packets: { v: null } },
  },
];

const fixed: Step[] = [
  {
    id: 'question',
    title: 'This resolver always uses port 53',
    caption: 'It may be old, or a NAT device in front of it may replace random ports with predictable ones. Half of the secret is now public.',
    focus: { actors: ['resolver', 'real'], packet: 'q' },
    set: {
      packets: { q: { ...question, headers: { ...question.headers, l4: header('UDP', 'UDP', { 'Source port': '53', 'Destination port': '53' }) } } },
      actors: { resolver: { note: 'Port never changes', tone: 'bad' } },
      ...tables({ cells: ['53', ID], tone: 'bad' }),
    },
  },
  {
    id: 'cheap',
    title: 'Only the ID is left to guess',
    caption: 'There are 65,536 possibilities, not four billion. A few thousand packets per try give a fair chance, and each new question is a new try. This was the problem that made headlines in 2008.',
    focus: { actors: ['attacker', 'resolver'], packet: 'f' },
    set: { packets: { q: null, f: forged('53', '0x3a7b', 'res-bad', 'dropped') }, actors: { attacker: { note: 'Trying every ID', tone: 'bad' } } },
  },
  {
    id: 'hit',
    title: 'Before long, one fits',
    caption: 'If the resolver does not validate signatures, the cache is poisoned. Random ports alone would have made this about 64,000 times harder.',
    focus: { actors: ['attacker', 'resolver'], packet: 'l' },
    set: { packets: { f: null, l: forged('53', ID, 'res-bad') }, actors: { resolver: { note: 'Cache poisoned' } }, ...tables(null, POISONED) },
  },
  {
    id: 'confirm',
    title: 'Watch your resolver’s own questions',
    caption: 'On the resolver, or outside its NAT device, run `sudo tcpdump -ni any dst port 53`. The source port of each query should look random. If it repeats or counts upwards, fix that first.',
    focus: { actors: ['resolver'] },
    set: { packets: { l: null } },
  },
];

/* --------------------------------------------- view 2: what others on the path see */

const l3: HeaderState = { ...ipv4(IP.laptop, IP.resolver), line: '.53', detail: `to ${IP.resolver}` };
const l2: HeaderState = { name: 'Ethernet', short: 'ETH', line: 'next', detail: 'to the next hop', fields: { Destination: 'next hop', Source: 'previous hop' } };
const QUERY: HeaderState = { name: 'DNS query', short: 'DNS', line: 'www…', detail: NAME, fields: { Question: `${NAME} A` } };
const SEALED: Patch<HeaderState> = { sealed: true, fields: { Question: null, Content: 'encrypted' } };
const transport = (name: 'UDP' | 'TCP', port: string): HeaderState => ({ name, short: name, line: `to ${port}`, detail: `to port ${port}`, fields: { 'Destination port': port } });
const TLS: HeaderState = { name: 'TLS', short: 'TLS', line: '1.3', detail: 'record', fields: { Content: 'encrypted application data' } };

const see = (at: string, headers: Patch<Headers>, name: string): Patch<SceneState> => ({ packets: { q: { name, at, headers } } });
const ALL: LayerId[] = ['l7', 'tls', 'l4', 'l3', 'l2'];

const observer: Step[] = [
  {
    id: 'plain',
    title: 'Plain DNS leaves the laptop',
    caption: 'One UDP packet to port 53, with no encryption. The question is inside, in readable form.',
    focus: { actors: ['laptop'], packet: 'q', layers: ALL },
    set: see('laptop', { l7: QUERY, l4: transport('UDP', '53'), l3, l2 }, 'Plain DNS query'),
  },
  {
    id: 'plain-seen',
    title: 'Anyone on the path can read it',
    caption: 'The Wi-Fi owner, the provider and everyone in between can see which name you look up. They could also change the answer. DNSSEC would reveal a change. It would not hide the question.',
    focus: { actors: ['path'], packet: 'q', layers: ALL },
    set: see('path', {}, 'Plain DNS query'),
  },
  {
    id: 'dot',
    title: 'DNS over TLS hides the question',
    caption: 'The same question travels inside TLS on port 853. The observer can no longer read or change it. The port number still says "this is DNS", so a network can allow it or block it.',
    focus: { actors: ['path'], packet: 'q', layers: ['tls', 'l4', 'l3', 'l2'] },
    set: see('path', { l7: SEALED, tls: TLS, l4: transport('TCP', '853') }, 'DNS over TLS'),
  },
  {
    id: 'doh',
    title: 'DNS over HTTPS hides even that',
    caption: 'Now it is a web request on port 443, and it looks like all other web traffic. That helps on a hostile network. It also makes life harder for a company that filters DNS for safety.',
    focus: { actors: ['path'], packet: 'q', layers: ['tls', 'l4', 'l3', 'l2'] },
    set: see('path', { l7: { name: 'HTTPS request with a DNS query', short: 'DoH' }, l4: transport('TCP', '443') }, 'DNS over HTTPS'),
  },
  {
    id: 'resolver-sees',
    title: 'The resolver still sees everything',
    caption: 'It has to, because it must answer. DoT and DoH protect the path to the resolver. They move your trust to whoever runs it. They do not say whether its answers are true. That is DNSSEC’s job.',
    focus: { actors: ['resolver'], packet: 'q', layers: ALL },
    set: see('resolver', { l7: { sealed: null, fields: { ...QUERY.fields, Content: null } } }, 'DNS over HTTPS, opened'),
  },
];

export const A10: Scene = {
  id: 'A10',
  title: 'DNS cache poisoning',
  question: 'How is a DNS cache poisoned?',
  views: [
    {
      id: 'race',
      label: 'The race',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 400 }, { w: 358, h: 556 }),
        actors: [
          { id: 'laptop', name: 'Laptop', icon: 'laptop', role: 'uses this resolver', box: both({ x: 0, y: 10, w: 230, h: 130 }, { x: 0, y: 0, w: 170, h: 100 }) },
          { id: 'attacker', name: 'Attacker', icon: 'laptop', role: 'poses as the real server', box: both({ x: 0, y: 250, w: 230, h: 140 }, { x: 188, y: 0, w: 170, h: 100 }) },
          { id: 'resolver', name: 'Recursive resolver', icon: 'resolver', role: IP.resolver, box: both({ x: 340, y: 10, w: 350, h: 380 }, { x: 0, y: 160, w: 358, h: 242 }) },
          { id: 'real', name: 'Real server', icon: 'nameserver', role: 'for example.com', knows: [`www is ${GOOD}`], box: both({ x: 792, y: 130, w: 208, h: 140 }, { x: 79, y: 458, w: 200, h: 98 }) },
        ],
        places: {
          laptop: both({ x: 230, y: 75 }, { x: 85, y: 105 }),
          'res-lap': both({ x: 340, y: 75 }, { x: 85, y: 155 }),
          attacker: both({ x: 230, y: 320 }, { x: 273, y: 105 }),
          'res-bad': both({ x: 340, y: 320 }, { x: 273, y: 155 }),
          'res-real': both({ x: 690, y: 200 }, { x: 179, y: 407 }),
          real: both({ x: 792, y: 200 }, { x: 179, y: 453 }),
        },
        links: [
          { id: 'l', from: 'laptop', to: 'res-lap' },
          { id: 'a', from: 'attacker', to: 'res-bad' },
          { id: 'r', from: 'res-real', to: 'real' },
        ],
        tables: [
          {
            id: 'open',
            title: 'Open question',
            columns: ['Reply must reach port', 'with ID'],
            widths: both([0.6, 0.4], [0.6, 0.4]),
            box: both({ x: 356, y: 84, w: 318, h: 60 }, { x: 12, y: 214, w: 334, h: 54 }),
            capacity: 1,
            empty: 'No open question',
          },
          {
            id: 'cache',
            title: 'Cache',
            columns: ['Cached name', 'Address'],
            widths: both([0.55, 0.45], [0.55, 0.45]),
            box: both({ x: 356, y: 186, w: 318, h: 60 }, { x: 12, y: 290, w: 334, h: 54 }),
            capacity: 1,
            empty: 'Name is not cached',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'DNSSEC on', steps: works },
        { id: 'dnssec-off', label: 'DNSSEC off', steps: off },
        { id: 'fixed-port', label: 'Fixed source port', steps: fixed },
      ],
    },
    {
      id: 'observer',
      label: 'What others can see',
      stage: {
        kind: 'layers',
        actors: [
          { id: 'laptop', name: 'Laptop', detail: IP.laptop, icon: 'laptop', reads: ALL },
          { id: 'path', name: 'Someone on the path', detail: 'can read and change', icon: 'internet', reads: ALL },
          { id: 'resolver', name: 'Resolver', detail: IP.resolver, icon: 'resolver', reads: ALL },
        ],
      },
      tracks: [{ id: 'works', label: 'Plain, DoT, DoH', steps: observer }],
    },
  ],
};
