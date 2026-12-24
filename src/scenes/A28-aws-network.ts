import type { ActorState, LayerId, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header, ipv4 } from './shared';

/*
  A28: what does a firewall in the middle see?

  The way through the transit gateway, the order of the checks, HOME_NET and the effect of a
  missing `flow` keyword follow the AWS Network Firewall developer guide and the AWS guide to
  best practices, read on 2026-12-25. The addresses, names and rules are examples.
*/

const SERVER = '10.2.0.10';
const GOOD = '203.0.113.10';
const EVIL = '203.0.113.66';
const UPDATES = 'updates.example.com';
const FILES = 'files.example.net';

type Fate = 'dropped' | undefined;
const packet = (name: string, tag: string, layer: LayerId, from: string, at: string, headers: PacketState['headers'], status?: Fate): PacketState => ({
  name,
  tag,
  layer,
  from,
  at,
  headers,
  ...(status ? { status } : {}),
});

const question = (name: string, type: string, status?: Fate): PacketState =>
  packet('DNS question', 'DNS', 'l7', 'dev-up', 'dns-in', { l7: header('DNS question', 'DNS', { Name: name, Type: type }), l3: ipv4(SERVER, '10.2.0.2') }, status);
const syn = (to: string, port = '443', status?: Fate): PacketState =>
  packet('First packet', 'SYN', 'l4', 'dev-out', 'fw-in', { l4: header('TCP', 'TCP', { 'Destination port': port, Flags: 'SYN' }), l3: ipv4(SERVER, to) }, status);
const hello = (name: string, to: string, from = 'dev-out', at = 'fw-in', status?: Fate): PacketState =>
  packet('TLS greeting', 'TLS', 'tls', from, at, { tls: header('TLS ClientHello', 'TLS', { 'Server name (SNI)': name }), l4: header('TCP', 'TCP', { 'Destination port': '443' }), l3: ipv4(SERVER, to) }, status);

/** What each line of the policy says about the connection at hand. */
type RuleId = 'known' | 'threats' | 'between' | 'names' | 'rest';
type Verdicts = Partial<Record<RuleId, string | [string, NonNullable<TableRow['tone']>]>>;

const RULES: Record<RuleId, string> = {
  known: 'Address known?',
  threats: 'Known threats',
  between: 'DEV to PROD',
  names: 'Allowed names',
  rest: 'Everything else',
};

const rules = (verdicts: Verdicts, names: Partial<Record<RuleId, string>> = {}): NonNullable<Patch<SceneState>['tables']> => ({
  rules: {
    rows: Object.fromEntries(
      (Object.keys(RULES) as RuleId[]).map((id) => {
        const verdict = verdicts[id] ?? '';
        const [text, tone] = typeof verdict === 'string' ? [verdict, null] : verdict;
        return [id, { cells: [names[id] ?? RULES[id], text], tone }];
      }),
    ),
  },
});

const got = (id: string, what: string, result: string, tone?: 'hit' | 'bad'): NonNullable<Patch<SceneState>['tables']> => ({
  log: { rows: { [id]: { cells: [what, result], ...(tone ? { tone } : {}) } } },
});
const note = (id: string, text: string | null, tone: ActorState['tone'] | null = null): NonNullable<Patch<SceneState>['actors']> => ({ [id]: { note: text, tone } });

const works: Step[] = [
  {
    id: 'ask',
    title: 'First, a question about a name',
    caption: 'A server needs an update. It asks the resolver of its network for `updates.example.com`. DNS Firewall reads the name first and has no objection. Network Firewall never sees this question: DNS has a way out of its own.',
    focus: { actors: ['dev', 'dns'], packet: 'q' },
    set: { packets: { q: question(UPDATES, 'A') }, tables: rules({}), actors: note('dns', 'On the list: answered', 'ok') },
  },
  {
    id: 'route',
    title: 'The route table leads to the firewall',
    caption: 'The server connects to 203.0.113.10. Its route table says: everything outside goes to the transit gateway, and from there to Network Firewall. This first packet has only addresses and ports. One check is possible already: our own resolver handed out this address.',
    focus: { actors: ['dev', 'fw'], packet: 's' },
    set: { packets: { q: null, s: syn(GOOD) }, tables: rules({ known: 'yes' }), actors: note('dns', null) },
  },
  {
    id: 'name',
    title: 'Now the name can be read',
    caption: 'After the TCP handshake, the client says in its first TLS message which server it wants. “Allowed names” knows this one. A NAT gateway behind the firewall lends the connection a public address, and it leaves.',
    focus: { actors: ['fw', 'net'], packet: 'h' },
    set: { packets: { s: null, h: hello(UPDATES, GOOD, 'fw-net', 'net-in') }, tables: { ...rules({ known: 'yes', threats: 'no match', between: 'no match', names: ['match: pass', 'hit'] }), ...got('update', 'An update', 'arrived', 'hit') } },
  },
  {
    id: 'between',
    title: 'From one network to the other',
    caption: 'Development may talk to one program in production, and only to that one. The way leads through the same firewall, because the route tables of the transit gateway send it there. The firewall does not fetch traffic. It gets what the routes bring.',
    focus: { actors: ['fw', 'prod'], packet: 'p' },
    set: {
      packets: { h: null, p: hello('prices.example.com', '10.1.0.30', 'fw-prod', 'prod-in') },
      tables: { ...rules({ known: 'yes', threats: 'no match', between: ['the API: pass', 'hit'] }), ...got('api', 'Price list, PROD', 'arrived', 'hit') },
      actors: note('prod', 'API: 200', 'ok'),
    },
  },
  {
    id: 'database',
    title: 'Not to the customer database',
    caption: 'Somebody in development tries the database with the real customers. The rule says Reject, so the server hears “connection reset” at once. With Drop it would wait for a timeout. Between your own networks, Reject saves hours of searching.',
    focus: { actors: ['dev', 'fw'], packet: 'd' },
    set: {
      packets: { p: null, d: syn('10.1.0.20', '3306', 'dropped') },
      tables: { ...rules({ known: 'yes', threats: 'no match', between: ['3306: Reject', 'bad'] }), ...got('db', 'Customer data', 'reset') },
      actors: note('prod', 'Saw nothing of it'),
    },
  },
  {
    id: 'leak',
    title: 'A secret inside a question',
    caption: 'A hijacked server asks for `c2VjcmV0.example.net`. The strange beginning is stolen text. No security group filters this question, and it does not pass Network Firewall. Only DNS Firewall can stop it, and here it does.',
    focus: { actors: ['dev', 'dns'], packet: 'l' },
    set: {
      packets: { d: null, l: question('c2VjcmV0.example.net', 'TXT', 'dropped') },
      tables: { ...rules({}), ...got('leak', 'Secret in DNS', 'no answer') },
      actors: { ...note('dns', 'Looks like a tunnel: blocked'), ...note('prod', null) },
    },
  },
  {
    id: 'rest',
    title: 'Everything else ends here',
    caption: 'Last, a connection to a name that is on no list. Nothing matches, so the default action decides: drop, and write it down. Without this last line, a list of allowed names forbids nothing.',
    focus: { actors: ['dev', 'fw'], packet: 'r' },
    set: {
      packets: { l: null, r: hello(FILES, '203.0.113.90', 'dev-out', 'fw-in', 'dropped') },
      tables: { ...rules({ known: 'yes', threats: 'no match', between: 'no match', names: 'no match', rest: ['Drop, and log', 'bad'] }), ...got('other', 'Unknown site', 'timeout') },
      actors: note('dns', null),
    },
  },
];

const falseName: Step[] = [
  {
    id: 'claim',
    title: 'The client writes the name itself',
    caption: 'A hijacked server connects to 203.0.113.66, which belongs to the attacker. In the TLS greeting it claims to want `updates.example.com`. The firewall compares only the name, and the name is on the list.',
    focus: { actors: ['dev', 'fw'], packet: 'h' },
    set: { packets: { h: hello(UPDATES, EVIL) }, tables: rules({ known: 'not checked', threats: 'no match', between: 'no match', names: ['match: pass', 'bad'] }), actors: note('dev', 'Hijacked', 'bad') },
  },
  {
    id: 'out',
    title: 'It goes through',
    caption: 'The data leaves. The log shows an allowed connection to an allowed name, so nobody looks at it. Only the address does not fit, and no rule has compared it.',
    focus: { actors: ['fw', 'net'], packet: 'o' },
    set: { packets: { h: null, o: hello(UPDATES, EVIL, 'fw-net', 'net-in') }, tables: got('stolen', '“An update”', 'data gone', 'bad'), actors: note('net', 'Attacker has the data', 'bad') },
  },
  {
    id: 'check',
    title: 'Compare the address with the resolver',
    caption: 'Resolved IP validation asks: did our own resolver hand out this address? It never gave 203.0.113.66 to anybody. So the first packet is dropped, long before a name could be read. No traffic has to be decrypted for this.',
    focus: { actors: ['dns', 'fw'], packet: 's' },
    set: {
      packets: { o: null, s: syn(EVIL, '443', 'dropped') },
      tables: { ...rules({ known: ['no: Drop', 'bad'], threats: 'not read', between: 'not read', names: 'not read', rest: 'not read' }), ...got('again', 'The same, again', 'timeout') },
      actors: { ...note('net', null), ...note('dns', 'Never gave this address') },
    },
  },
  {
    id: 'warn',
    title: 'Let it warn for a day first',
    caption: 'Programs remember old DNS answers, and some use a fixed address. So begin with Alert, for about 24 hours. Nothing is stopped, and the flow log marks what would have been. Real exceptions go on a list. Then switch to Drop.',
    focus: { actors: ['fw'] },
    set: { packets: { s: null }, tables: rules({ known: ['no: Alert', 'hit'] }), actors: note('dns', null) },
  },
  {
    id: 'confirm',
    title: 'Lie to your own firewall',
    caption: 'From a server of yours, run `curl -m 5 --resolve updates.example.com:443:203.0.113.66 https://updates.example.com/` with an allowed name and an address nobody has looked up. It must end in a timeout. The flow log then says `"route53_resolved_ip": false`.',
    focus: { actors: ['dev', 'fw'] },
  },
];

const PORT = { between: 'Block one name', names: 'Allow port 443' };
const early: Step[] = [
  {
    id: 'order',
    title: 'Two rules in the right order',
    caption: 'One rule blocks `files.example.net`. Below it, another allows port 443 for all the rest. The list is read from the top, so the block should win. And yet the site can be reached.',
    focus: { actors: ['fw'] },
    set: { tables: rules({}, PORT) },
  },
  {
    id: 'first',
    title: 'The first packet has no name',
    caption: 'It says only: to port 443. The blocking rule needs a name, so it cannot match yet. The allowing rule needs nothing more. It matches now, and it decides for the whole connection.',
    focus: { actors: ['dev', 'fw'], packet: 's' },
    set: { packets: { s: syn('203.0.113.90') }, tables: rules({ known: 'yes', threats: 'no match', between: 'no name yet', names: ['match: pass', 'bad'] }, PORT) },
  },
  {
    id: 'late',
    title: 'The name comes too late',
    caption: 'Now the greeting arrives, with the forbidden name in it. Nobody reads it. The connection is already allowed, and the firewall has stopped looking at it. Attacks inside it would pass unseen too.',
    focus: { actors: ['fw', 'net'], packet: 'h' },
    set: { packets: { s: null, h: hello(FILES, '203.0.113.90', 'fw-net', 'net-in') }, tables: { ...rules({ between: 'not asked', names: ['already passed', 'bad'] }, PORT), ...got('file', 'Forbidden site', 'opened', 'bad') } },
  },
  {
    id: 'flow',
    title: 'One keyword repairs it',
    caption: 'Write `flow:to_server` into the allowing rule. It is then judged packet by packet, and the block gets its turn as soon as the name appears. Every rule for `tcp`, `udp` or `ip` needs this. Better still: allow names, and not ports.',
    focus: { actors: ['dev', 'fw'], packet: 'f' },
    set: { packets: { h: null, f: hello(FILES, '203.0.113.90', 'dev-out', 'fw-in', 'dropped') }, tables: { ...rules({ known: 'yes', threats: 'no match', between: ['match: Drop', 'hit'], names: 'not read', rest: 'not read' }, PORT), ...got('fixed', 'Forbidden, again', 'timeout') } },
  },
  {
    id: 'confirm',
    title: 'A block that never counts is suspicious',
    caption: 'Run `curl -m 5 https://files.example.net/` from a server behind the firewall. Then look at the rule hit counts in the console. If the blocking rule still has none, something decides before it does.',
    focus: { actors: ['fw'] },
    set: { packets: { f: null } },
  },
];

const home: Step[] = [
  {
    id: 'quiet',
    title: 'Thousands of rules, and silence',
    caption: 'The rule groups against known threats are switched on, and AWS keeps them up to date. In half a year they have not reported anything. That sounds like good news.',
    focus: { actors: ['fw'] },
    set: { tables: rules({}), actors: note('fw', '0 alerts in 6 months') },
  },
  {
    id: 'missed',
    title: 'A known threat goes through',
    caption: 'A server in development calls an address that is known for malware. A rule for exactly this exists. It begins with: from `$HOME_NET`. For this firewall, development is not home. So the rule does not match.',
    focus: { actors: ['dev', 'fw'], packet: 'm' },
    set: { packets: { m: hello('c2.example.net', EVIL) }, tables: rules({ threats: ['no match', 'bad'], between: 'no match', names: 'no match', rest: 'only a log entry' }), actors: { ...note('dev', 'Infected', 'bad') } },
  },
  {
    id: 'why',
    title: 'Whose home is it?',
    caption: 'If nobody sets it, `HOME_NET` is the network in which the firewall itself stands. In a central design, no server lives there. Every rule with this variable then watches an empty house.',
    focus: { actors: ['fw', 'net'], packet: 'o' },
    set: { packets: { m: null, o: hello('c2.example.net', EVIL, 'fw-net', 'net-in') }, tables: got('call', 'Malware’s home', 'reached', 'bad'), actors: { ...note('fw', 'HOME_NET: its own VPC', 'bad'), ...note('net', 'Gives orders', 'bad') } },
  },
  {
    id: 'set',
    title: 'Say what home is',
    caption: 'Set `HOME_NET` in the firewall policy to all private ranges: 10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16. The opposite, `EXTERNAL_NET`, follows by itself. The same call now ends at the rule that was there all along.',
    focus: { actors: ['dev', 'fw'], packet: 'n' },
    set: {
      packets: { o: null, n: hello('c2.example.net', EVIL, 'dev-out', 'fw-in', 'dropped') },
      tables: { ...rules({ threats: ['match: Drop', 'hit'], between: 'not read', names: 'not read', rest: 'not read' }), ...got('later', 'The same, again', 'timeout') },
      actors: { ...note('fw', 'HOME_NET: all private', 'ok'), ...note('net', null) },
    },
  },
  {
    id: 'confirm',
    title: 'Do not trust silence',
    caption: 'Read the setting: `aws network-firewall describe-firewall-policy --firewall-policy-name my-policy` shows it under `PolicyVariables`. Then add a harmless rule that must match, from `$HOME_NET`, and see it appear in the log.',
    focus: { actors: ['fw'] },
    set: { packets: { n: null } },
  },
];

export const A28: Scene = {
  id: 'A28',
  title: 'A firewall between networks on AWS',
  question: 'What does it get to see?',
  views: [
    {
      id: 'hub',
      label: 'The firewall in the middle',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 430 }, { w: 358, h: 840 }),
        actors: [
          { id: 'dns', name: 'Resolver with DNS Firewall', icon: 'resolver', role: 'answers questions about names', box: both({ x: 0, y: 0, w: 280, h: 104 }, { x: 0, y: 0, w: 358, h: 92 }) },
          { id: 'dev', name: 'Development', icon: 'server', role: `a server, ${SERVER}`, box: both({ x: 0, y: 164, w: 280, h: 266 }, { x: 0, y: 146, w: 306, h: 244 }) },
          { id: 'fw', name: 'Network Firewall', icon: 'router', role: 'at the transit gateway', box: both({ x: 370, y: 150, w: 340, h: 280 }, { x: 0, y: 444, w: 306, h: 262 }) },
          { id: 'net', name: 'The internet', icon: 'internet', role: 'behind a NAT gateway', box: both({ x: 806, y: 0, w: 194, h: 210 }, { x: 188, y: 760, w: 170, h: 80 }) },
          { id: 'prod', name: 'Production', icon: 'server', role: '10.1.0.0/16', box: both({ x: 806, y: 262, w: 194, h: 168 }, { x: 0, y: 760, w: 170, h: 80 }) },
        ],
        places: {
          'dev-up': both({ x: 60, y: 164 }, { x: 60, y: 146 }),
          'dns-in': both({ x: 60, y: 104 }, { x: 60, y: 92 }),
          'dns-out': both({ x: 280, y: 52 }, { x: 334, y: 92 }),
          'net-dns': both({ x: 806, y: 52 }, { x: 334, y: 760 }),
          'dev-out': both({ x: 280, y: 206 }, { x: 60, y: 390 }),
          'fw-in': both({ x: 370, y: 206 }, { x: 60, y: 444 }),
          'fw-net': both({ x: 710, y: 180 }, { x: 247, y: 706 }),
          'net-in': both({ x: 806, y: 180 }, { x: 247, y: 760 }),
          'fw-prod': both({ x: 710, y: 346 }, { x: 60, y: 706 }),
          'prod-in': both({ x: 806, y: 346 }, { x: 60, y: 760 }),
        },
        links: [
          { id: 'ask', from: 'dev-up', to: 'dns-in' },
          { id: 'dns-exit', from: 'dns-out', to: 'net-dns' },
          { id: 'spoke', from: 'dev-out', to: 'fw-in' },
          { id: 'exit', from: 'fw-net', to: 'net-in' },
          { id: 'inside', from: 'fw-prod', to: 'prod-in' },
        ],
        tables: [
          { id: 'log', title: 'What the server got', columns: ['Wanted', 'Result'], widths: both([0.58, 0.42], [0.58, 0.42]), box: both({ x: 10, y: 226, w: 260, h: 184 }, { x: 10, y: 212, w: 286, h: 160 }), capacity: 5, empty: 'Nothing yet' },
          { id: 'rules', title: 'The rules, from the top', columns: ['Rule', 'This connection'], widths: both([0.5, 0.5], [0.5, 0.5]), box: both({ x: 382, y: 220, w: 316, h: 190 }, { x: 10, y: 510, w: 286, h: 160 }), capacity: 5, empty: 'No rules' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'false-name', label: 'A false name', steps: falseName },
        { id: 'too-early', label: 'Decided too early', steps: early },
        { id: 'home-net', label: 'Rules that never match', steps: home },
      ],
    },
  ],
};
