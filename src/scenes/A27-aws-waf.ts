import type { ActorState, HeaderState, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';
import { both, header } from './shared';

/*
  A27: which rule decides?

  Rule actions, their status codes, the order of the rules and the 8 KB rule follow the
  AWS WAF developer guide, read on 2026-12-25. The limit of 1,000 requests and the sizes
  of the requests are examples.
*/

const HOST = 'www.example.com';
const PAGE = '/products?id=42';
const BAD = "/products?id=42' OR '1'='1";

const http = (name: string, tag: string, from: string, at: string, fields: Record<string, string>, status?: 'dropped'): PacketState => ({
  name,
  tag,
  layer: 'l7',
  from,
  at,
  headers: { l7: header(name, 'HTTP', fields) satisfies HeaderState },
  ...(status ? { status } : {}),
});

const ask = (path = PAGE, more: Record<string, string> = {}): PacketState => http('Request', 'GET', 'client', 'edge-in', { Method: 'GET', Path: path, Host: HOST, ...more });
const attack = (): PacketState => ({ ...ask(BAD), name: 'Attack', status: 'dropped' });
const passOn = (name: string, path: string): PacketState => http(name, 'GET', 'edge-out', 'app', { Method: 'GET', Path: path, Host: HOST });
const upload = (from: string, at: string, status?: 'dropped'): PacketState =>
  http('Upload', 'POST', from, at, { Method: 'POST', Path: '/upload', Host: HOST, 'Content-Length': '3145728 (3 MB)' }, status);
const refuse = (tag: string, fields: Record<string, string> = {}): PacketState => http('Answer from the edge', tag, 'edge-in', 'client', { Status: tag, ...fields });

/** What each rule says about the request at hand. Names a rule only if its verdict changes. */
type Verdicts = Partial<Record<RuleId, string | [string, NonNullable<TableRow['tone']>]>>;
type RuleId = 'lists' | 'ddos' | 'rate' | 'managed' | 'last' | 'default';

const RULES: Record<RuleId, string> = {
  lists: 'Address lists',
  ddos: 'Anti-DDoS',
  rate: 'Rate limit',
  managed: 'Managed rules',
  last: 'Bot Control',
  default: 'Default action',
};

const acl = (verdicts: Verdicts, names: Partial<Record<RuleId, string>> = {}): NonNullable<Patch<SceneState>['tables']> => ({
  acl: {
    rows: Object.fromEntries(
      (Object.keys(RULES) as RuleId[]).map((id) => {
        const verdict = verdicts[id] ?? '';
        const [text, tone] = typeof verdict === 'string' ? [verdict, null] : verdict;
        return [id, { cells: [names[id] ?? RULES[id], text], tone }];
      }),
    ),
  },
});

const PASSES: Verdicts = { lists: 'not listed', ddos: 'no attack', rate: '12 of 1,000', managed: 'no match', last: 'no match' };
const UNREAD = 'not read';

const saw = (id: string, request: string, answer: string, tone?: 'hit' | 'bad'): NonNullable<Patch<SceneState>['tables']> => ({
  log: { rows: { [id]: { cells: [request, answer], ...(tone ? { tone } : {}) } } },
});
const app = (note: string, tone: ActorState['tone'] | null = null): Patch<SceneState>['actors'] => ({ app: { note, tone } });

const works: Step[] = [
  {
    id: 'request',
    title: 'The edge opens the request',
    caption: 'The name of the site leads to CloudFront, the CDN of AWS. TLS ends there. So the web application firewall attached to it, AWS WAF, can read the whole request and not only addresses and ports.',
    focus: { actors: ['client', 'edge'], packet: 'q' },
    set: { packets: { q: ask() }, tables: acl({}), links: { side: { blocked: true } }, actors: { ...app('Quiet') } },
  },
  {
    id: 'rules',
    title: 'The rules are read from the top',
    caption: 'This list is a web ACL. The rule with the lowest number comes first. Nothing here matches an ordinary visitor, so the default action at the end decides: Allow.',
    focus: { actors: ['edge'] },
    set: { tables: acl({ ...PASSES, default: ['Allow', 'hit'] }) },
  },
  {
    id: 'served',
    title: 'Only allowed requests go on',
    caption: 'CloudFront passes the request to the load balancer, and the application answers. If CloudFront has a fresh copy of the page, it answers by itself, and the application is not even asked.',
    focus: { actors: ['edge', 'app'], packet: 'f' },
    set: { packets: { q: null, f: passOn('Request', PAGE) }, tables: saw('ok', 'GET /products', '200', 'hit'), actors: app('Answers: 200', 'ok') },
  },
  {
    id: 'attack',
    title: 'Managed rules know the usual attacks',
    caption: 'This request carries a piece of database language. AWS writes and updates a group of rules that know such patterns. The action is Block: the client gets 403, and the application never hears of it.',
    focus: { actors: ['client', 'edge'], packet: 'a' },
    set: {
      packets: { f: null, a: attack() },
      tables: { ...acl({ ...PASSES, managed: ['match: Block', 'bad'], last: UNREAD, default: UNREAD }), ...saw('bad', 'An attack', '403') },
      actors: app('Saw nothing of it'),
    },
  },
  {
    id: 'flood',
    title: 'One address asks far too often',
    caption: 'The rate limit counts per address, here 1,000 requests in five minutes. Above that, it blocks. The rules below are not read any more, so the expensive ones belong at the end of the list.',
    focus: { actors: ['edge'], packet: 'm' },
    set: {
      packets: { a: null, m: { ...ask(), status: 'dropped' } },
      tables: { ...acl({ lists: 'not listed', ddos: 'no attack', rate: ['1,001: Block', 'bad'], managed: UNREAD, last: UNREAD, default: UNREAD }), ...saw('many', 'One too many', '403') },
    },
  },
  {
    id: 'challenge',
    title: 'Prove that you are a browser',
    caption: 'A script copies page after page, slowly enough for the rate limit. The action Challenge answers 202 with a small task in JavaScript. A browser solves it unseen and gets a token. This script cannot.',
    focus: { actors: ['client', 'edge'], packet: 'c' },
    set: {
      packets: { m: null, c: refuse('202', { 'x-amzn-waf-action': 'challenge' }) },
      tables: { ...acl({ ...PASSES, last: ['Challenge', 'bad'], default: UNREAD }), ...saw('bot', 'A script', '202, no page') },
    },
  },
  {
    id: 'side',
    title: 'The side door is closed too',
    caption: 'The load balancer has an address of its own. It accepts connections from CloudFront only, so this one is dropped. Without that, everybody could walk around the list of rules.',
    focus: { actors: ['client', 'app'], packet: 's' },
    set: {
      packets: { c: null, s: http('Attack', 'GET', 'side-out', 'side-in', { Method: 'GET', Path: BAD, Host: HOST }, 'dropped') },
      tables: acl({}),
      actors: app('Knock was dropped', 'ok'),
    },
  },
];

const open: Step[] = [
  {
    id: 'search',
    title: 'The attacker gets a 403, and looks further',
    caption: 'The web ACL does its job. But the load balancer behind it also has a public address. Old DNS records, forgotten names in certificates and scans of the whole internet often give it away.',
    focus: { actors: ['client', 'edge'], packet: 'a' },
    set: {
      packets: { a: attack() },
      tables: { ...acl({ ...PASSES, managed: ['match: Block', 'bad'], last: UNREAD, default: UNREAD }), ...saw('bad', 'An attack', '403') },
      actors: app('Quiet'),
    },
  },
  {
    id: 'around',
    title: 'Straight to the load balancer',
    caption: 'The same attack, sent to the other address. No web ACL is attached there, so no rule reads it. The application answers 200, as if this were a customer.',
    focus: { actors: ['client', 'app'], packet: 's' },
    set: {
      packets: { a: null, s: http('Attack', 'GET', 'side-out', 'side-in', { Method: 'GET', Path: BAD, Host: HOST }) },
      tables: { ...acl({}), ...saw('side', 'Same, side door', '200', 'bad') },
      actors: app('Attack arrived', 'bad'),
    },
  },
  {
    id: 'silent',
    title: 'The firewall reports a calm day',
    caption: 'Its log shows one blocked request and nothing else. Nobody asked it about the second. You find this only by comparing: the application answered a request that CloudFront never passed on.',
    focus: { actors: ['edge', 'app'] },
    set: { packets: { s: null }, actors: { edge: { note: 'Knows of 1 attack' }, ...app('Knows of another', 'bad') } },
  },
  {
    id: 'close',
    title: 'Close the side door',
    caption: 'Best: a load balancer without a public address, reached by a CloudFront VPC origin. Otherwise its security group accepts only the address list of CloudFront, and it checks a secret header. You need both, because anybody can create a CloudFront distribution.',
    focus: { actors: ['app'] },
    set: { links: { side: { blocked: true } }, actors: { edge: { note: null }, ...app('CloudFront only', 'ok') } },
  },
  {
    id: 'confirm',
    title: 'Knock on it yourself',
    caption: 'Run `curl -m 5 --resolve www.example.com:443:203.0.113.10 https://www.example.com/` with the address of your load balancer. It must end in a timeout, and not in your home page.',
    focus: { actors: ['app'] },
  },
];

const count: Step[] = [
  {
    id: 'begin',
    title: 'New rules begin with Count',
    caption: 'Nobody knows yet which honest requests a new group of rules would stop. So its action is changed to Count: a match is written down, and the request goes on. This is the right way to begin.',
    focus: { actors: ['edge'], packet: 'q' },
    set: { packets: { q: ask() }, tables: acl({ ...PASSES, default: ['Allow', 'hit'] }), links: { side: { blocked: true } }, actors: { edge: { note: 'Managed rules: Count' }, ...app('Quiet') } },
  },
  {
    id: 'through',
    title: 'An attack matches, and goes on',
    caption: 'Count does not end the reading. The next rules are asked, none matches, and the default action says Allow. The attack reaches the application, with a note in the log.',
    focus: { actors: ['edge', 'app'], packet: 'f' },
    set: {
      packets: { q: null, f: passOn('Attack', BAD) },
      tables: { ...acl({ ...PASSES, managed: ['match: Count', 'bad'], default: ['Allow', 'hit'] }), ...saw('bad', 'An attack', '200', 'bad') },
      actors: app('Attack arrived', 'bad'),
    },
  },
  {
    id: 'forgotten',
    title: 'Half a year later',
    caption: 'Nobody has changed it. The dashboard shows thousands of matches every day, and that looks like protection. Every one of them went through.',
    focus: { actors: ['edge', 'app'] },
    set: { packets: { f: null }, actors: { edge: { note: 'Still counting', tone: 'bad' } } },
  },
  {
    id: 'block',
    title: 'Set a date: read, then block',
    caption: 'After one or two weeks, read what was counted. Only attacks? Remove the override, and the rules block. Honest requests among them? Make an exception for exactly those, and block the rest.',
    focus: { actors: ['edge', 'client'], packet: 'a' },
    set: {
      packets: { a: attack() },
      tables: { ...acl({ ...PASSES, managed: ['match: Block', 'bad'], last: UNREAD, default: UNREAD }), ...saw('later', 'After the switch', '403') },
      actors: { edge: { note: 'Managed rules: Block', tone: null }, ...app('Saw nothing of it') },
    },
  },
  {
    id: 'confirm',
    title: 'Ask the log who was only counted',
    caption: 'Look for requests with `"action": "ALLOW"` that also have an entry in `nonTerminatingMatchingRules`. “Try it” has the command. If that list is long and old, somebody forgot to finish.',
    focus: { actors: ['edge'] },
    set: { packets: { a: null } },
  },
];

const OWN = { last: 'Own rule' };
const photo: Step[] = [
  {
    id: 'photo',
    title: 'A customer sends a photo',
    caption: 'It has 3 MB. The core rule set of AWS blocks every body larger than 8 KB. For a login form that is wise. For a page that takes photos, it is a fault.',
    focus: { actors: ['client', 'edge'], packet: 'u' },
    set: {
      packets: { u: upload('client', 'edge-in') },
      tables: acl({ lists: 'not listed', ddos: 'no attack', rate: '3 of 1,000' }, OWN),
      links: { side: { blocked: true } },
      actors: app('Quiet'),
    },
  },
  {
    id: 'blocked',
    title: '403, and the developers find nothing',
    caption: 'The log of the application is empty, because the request never arrived. On the test system it works, because the test picture is tiny. A 403 without a trace in your own log points to something in front of you.',
    focus: { actors: ['client', 'edge'], packet: 'n' },
    set: {
      packets: { u: null, n: refuse('403') },
      tables: { ...acl({ lists: 'not listed', ddos: 'no attack', rate: '3 of 1,000', managed: ['too big: Block', 'bad'], last: UNREAD, default: UNREAD }, OWN), ...saw('no', 'A photo', '403', 'bad') },
      actors: app('No trace in the log', 'bad'),
    },
  },
  {
    id: 'label',
    title: 'Change one rule, not the group',
    caption: 'Set only this rule, `SizeRestrictions_BODY`, to Count. The rest of the group goes on blocking. A rule that counts still puts a label on the request: a note that later rules can read.',
    focus: { actors: ['edge'] },
    set: { packets: { n: null }, tables: acl({ lists: 'not listed', ddos: 'no attack', rate: '4 of 1,000', managed: ['Count, and label', 'hit'] }, OWN) },
  },
  {
    id: 'own',
    title: 'Your own rule reads the label',
    caption: 'It says: block everything with this label, except on `/upload`. So photos pass, and the rest of the site is as strict as before. The application now has to check the size and the kind of file itself.',
    focus: { actors: ['edge', 'app'], packet: 'f' },
    set: {
      packets: { f: upload('edge-out', 'app') },
      tables: { ...acl({ lists: 'not listed', ddos: 'no attack', rate: '4 of 1,000', managed: ['Count, and label', 'hit'], last: '/upload: goes on', default: ['Allow', 'hit'] }, OWN), ...saw('yes', 'A photo, again', '200', 'hit') },
      actors: app('Photo stored', 'ok'),
    },
  },
  {
    id: 'confirm',
    title: 'The log names the rule',
    caption: 'In the entry of a blocked request, `terminatingRuleId` names the group and `ruleGroupList` the rule inside it. Search by the time and the address of the customer. “Try it” shows how.',
    focus: { actors: ['edge'] },
    set: { packets: { f: null } },
  },
];

export const A27: Scene = {
  id: 'A27',
  title: 'AWS WAF in front of an application',
  question: 'Which rule decides?',
  views: [
    {
      id: 'acl',
      label: 'The web ACL',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 400 }, { w: 358, h: 668 }),
        actors: [
          { id: 'client', name: 'Clients', icon: 'browser', role: 'visitors, scripts, attackers', box: both({ x: 0, y: 0, w: 290, h: 400 }, { x: 0, y: 0, w: 358, h: 204 }) },
          { id: 'edge', name: 'CloudFront with AWS WAF', icon: 'balancer', role: 'reads the whole request', box: both({ x: 376, y: 0, w: 364, h: 312 }, { x: 58, y: 258, w: 300, h: 282 }) },
          { id: 'app', name: 'Application', icon: 'server', role: 'load balancer, app', box: both({ x: 826, y: 0, w: 174, h: 400 }, { x: 0, y: 594, w: 358, h: 74 }) },
        ],
        places: {
          client: both({ x: 290, y: 150 }, { x: 290, y: 204 }),
          'edge-in': both({ x: 376, y: 150 }, { x: 290, y: 258 }),
          'edge-out': both({ x: 740, y: 150 }, { x: 290, y: 540 }),
          app: both({ x: 826, y: 150 }, { x: 290, y: 594 }),
          'side-out': both({ x: 290, y: 356 }, { x: 28, y: 204 }),
          'side-in': both({ x: 826, y: 356 }, { x: 28, y: 594 }),
        },
        links: [
          { id: 'front', from: 'client', to: 'edge-in' },
          { id: 'inner', from: 'edge-out', to: 'app' },
          { id: 'side', from: 'side-out', to: 'side-in' },
        ],
        tables: [
          { id: 'log', title: 'What clients got', columns: ['Request', 'Answer'], widths: both([0.56, 0.44], [0.6, 0.4]), box: both({ x: 12, y: 62, w: 266, h: 152 }, { x: 10, y: 60, w: 338, h: 132 }), capacity: 4, empty: 'Nothing yet' },
          { id: 'acl', title: 'The web ACL', columns: ['Rule', 'This request'], widths: both([0.52, 0.48], [0.5, 0.5]), box: both({ x: 402, y: 58, w: 326, h: 216 }, { x: 68, y: 314, w: 280, h: 186 }), capacity: 6, empty: 'No rules' },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'side-door', label: 'Side door open', steps: open },
        { id: 'only-count', label: 'Only counting', steps: count },
        { id: 'photo', label: 'Honest upload blocked', steps: photo },
      ],
    },
  ],
};
