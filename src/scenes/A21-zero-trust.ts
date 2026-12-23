import type { MapStage, PacketState, Scene, Step, TableRow } from '../engine/types';
import { both, header } from './shared';

/*
  A21: how is Zero Trust different from a VPN?

  Both views show the same company, the same employee and the same stolen password. The
  steps follow NIST SP 800-207: a decision for each session, from identity, device and rules.
*/

const say = (name: string, tag: string, from: string, at: string, fields: Record<string, string>, status?: 'dropped'): PacketState => ({
  name,
  tag,
  layer: 'l7',
  from,
  at,
  headers: { l7: header(name, 'HTTP', fields) },
  ...(status ? { status } : {}),
});

/* -------------------------------------------------------------------- VPN */

const vpnWorks: Step[] = [
  {
    id: 'login',
    title: 'One check at the door',
    caption: 'The employee starts the VPN client and logs in. The gateway asks who is there. After that, the laptop gets an address inside the company network.',
    focus: { actors: ['employee', 'gate'], packet: 'l' },
    set: { packets: { l: say('Login', 'KEY', 'employee', 'gate-in', { User: 'dana', Password: 'correct', 'Second factor': 'code from an app' }) }, actors: { gate: { note: 'dana is 10.9.0.5' } } },
  },
  {
    id: 'inside',
    title: 'Now the laptop is inside',
    caption: 'It opens the wiki. The network decides what can be reached, and in many companies that is everything. No server asks again who this is or which device it uses, unless the application does.',
    focus: { actors: ['gate', 'wiki'], packet: 'w' },
    set: { packets: { l: null, w: say('Request for the wiki', 'GET', 'gate-out', 'wiki', { Host: 'wiki.example.com', From: '10.9.0.5' }) }, actors: { wiki: { note: 'reached' } } },
  },
  {
    id: 'more-than-needed',
    title: 'More doors than anybody needs',
    caption: 'The employee needs only the wiki. The laptop can also send packets to payroll and to the database. Nobody notices, because it never tries.',
    focus: { actors: ['payroll', 'database'] },
    set: { packets: { w: null }, actors: { payroll: { note: 'could be reached' }, database: { note: 'could be reached' } } },
  },
];

const vpnStolen: Step[] = [
  {
    id: 'stolen',
    title: 'Somebody else has the password',
    caption: 'An attacker got it with a false login page, together with the code from the app. The VPN gateway sees the right password and the right code. For the gateway, this is dana.',
    focus: { actors: ['attacker', 'gate'], packet: 'l' },
    set: { packets: { l: say('Login with stolen data', 'KEY', 'attacker', 'gate-in-2', { User: 'dana', Password: 'correct', 'Second factor': 'passed on by the false page' }) }, actors: { gate: { note: 'dana is 10.9.0.9' }, attacker: { note: 'Logged in as dana', tone: 'bad' } } },
  },
  {
    id: 'look-around',
    title: 'The whole network is in reach',
    caption: 'The attacker tries address after address and finds every server. None of them is on the internet, so nobody was in a hurry to update them.',
    focus: { actors: ['wiki', 'payroll', 'database'], packet: 's1' },
    set: {
      packets: {
        l: null,
        s1: say('Search for servers', 'SCAN', 'gate-out', 'wiki', { From: '10.9.0.9', Ports: '22, 443, 3389, 5432' }),
        s2: say('Search for servers', 'SCAN', 'gate-out', 'payroll', { From: '10.9.0.9', Ports: '22, 443, 3389, 5432' }),
        s3: say('Search for servers', 'SCAN', 'gate-out', 'database', { From: '10.9.0.9', Ports: '22, 443, 3389, 5432' }),
      },
      actors: { wiki: { note: 'found', tone: 'bad' }, payroll: { note: 'found', tone: 'bad' }, database: { note: 'found', tone: 'bad' } },
    },
  },
  {
    id: 'spread',
    title: 'From one server to the next',
    caption: 'One old server with a known hole is enough. From there the attacker goes on, now as a trusted neighbour. This is called lateral movement. It is how one stolen password becomes a serious incident.',
    focus: { actors: ['payroll', 'database'] },
    set: { packets: { s1: null, s2: null, s3: null }, actors: { payroll: { note: 'taken over' }, database: { note: 'data copied' } } },
  },
  {
    id: 'confirm',
    title: 'See what one login can reach',
    caption: 'Log in to the VPN as an ordinary user and run `nc -zv -w 2 10.0.0.30 5432` against a database of your own company, with permission. If it connects, so could anybody with that user’s password.',
    focus: { actors: ['gate', 'database'] },
  },
];

/* ------------------------------------------------------------- Zero Trust */

const row = (question: string, answer: string, tone?: 'hit' | 'bad'): TableRow => ({ cells: [question, answer], ...(tone ? { tone } : {}) });

const ztWorks: Step[] = [
  {
    id: 'ask',
    title: 'A request for one application',
    caption: 'There is no tunnel into the network. The employee opens wiki.example.com, and an access proxy answers. It treats every request the same, from a café or from the office.',
    focus: { actors: ['employee', 'proxy'], packet: 'r' },
    set: { packets: { r: say('Request for the wiki', 'GET', 'employee', 'proxy-in', { Host: 'wiki.example.com' }) } },
  },
  {
    id: 'decide',
    title: 'Who, with what, and for which app?',
    caption: 'The person proves who they are with a passkey, which works only on the real site. The laptop shows a certificate from the company and that its disk is encrypted. A rule allows this group to use the wiki.',
    focus: { actors: ['proxy'], packet: 'r' },
    set: { tables: { check: { rows: { who: row('Who?', 'dana, with a passkey'), device: row('Which device?', 'known, healthy'), app: row('Which app?', 'wiki: staff may'), result: row('Decision', 'allow', 'hit') } } } },
  },
  {
    id: 'one-door',
    title: 'One door opens, for one session',
    caption: 'The proxy makes the connection to the wiki. The laptop never gets an address inside, so there is nothing to look around in.',
    focus: { actors: ['proxy', 'wiki'], packet: 'w' },
    set: { packets: { r: null, w: say('Request for the wiki, passed on', 'GET', 'p-wiki', 'wiki', { Host: 'wiki.example.com', 'Signed statement': 'dana, checked by the proxy' }) }, actors: { wiki: { note: 'reached' } } },
  },
  {
    id: 'next-app',
    title: 'The next app, the next decision',
    caption: 'The same person now asks for payroll. Same passkey, same healthy laptop, but the rule for payroll names another group. The answer is no, and the attempt is written to the log.',
    focus: { actors: ['employee', 'proxy'], packet: 'p' },
    set: {
      packets: { w: null, p: say('Request for payroll', 'GET', 'employee', 'proxy-in', { Host: 'payroll.example.com' }, 'dropped') },
      tables: { check: { rows: { app: row('Which app?', 'payroll: HR only', 'bad'), result: row('Decision', 'deny', 'bad') } } },
      actors: { wiki: { note: null } },
    },
  },
];

const ztStolen: Step[] = [
  {
    id: 'stolen',
    title: 'The same stolen password',
    caption: 'The attacker opens the wiki’s public address and enters it. The first check already fails: a passkey cannot be typed into a false page, so there was nothing useful to steal.',
    focus: { actors: ['attacker', 'proxy'], packet: 'r' },
    set: {
      packets: { r: say('Login with a stolen password', 'KEY', 'attacker', 'proxy-in-2', { User: 'dana', Password: 'correct', Passkey: 'missing' }, 'dropped') },
      tables: { check: { rows: { who: row('Who?', 'password only', 'bad'), result: row('Decision', 'deny', 'bad') } } },
    },
  },
  {
    id: 'device',
    title: 'And if the login had worked?',
    caption: 'Suppose that the company still accepts a code from an app, and the attacker has it. Then the second question stops them: this device has no certificate from the company.',
    focus: { actors: ['proxy'], packet: 'r' },
    set: { tables: { check: { rows: { who: { ...row('Who?', 'dana, with a code'), tone: null }, result: null, device: row('Which device?', 'unknown', 'bad'), verdict: row('Decision', 'deny', 'bad') } } } },
  },
  {
    id: 'nothing-to-find',
    title: 'Nothing to look around in',
    caption: 'The attacker sees one login page. There is no network behind it to search, and payroll and the database do not answer the internet at all. The stolen password was worth very little.',
    focus: { actors: ['attacker'] },
    set: { packets: { r: null }, actors: { attacker: { note: 'Sees a login page' } } },
  },
  {
    id: 'limits',
    title: 'What it does not stop',
    caption: 'Malicious software on the employee’s own healthy laptop acts as the employee. A stolen session cookie can work until it expires. So sessions are short, and unusual behaviour asks for a new login.',
    focus: { actors: ['employee', 'proxy'] },
  },
  {
    id: 'confirm',
    title: 'Read the decisions',
    caption: 'From outside, `curl -sI https://wiki.example.com/` must lead to the login, never to the wiki. In the proxy’s log, look for denied requests of one user from an unknown device. That is a stolen password being tried.',
    focus: { actors: ['proxy'] },
  },
];

const ztUnhealthy: Step[] = [
  {
    id: 'ask',
    title: 'The right person, a neglected laptop',
    caption: 'It is really dana, with the right passkey, on a company laptop. But the disk encryption was switched off and the last update is three months old.',
    focus: { actors: ['employee', 'proxy'], packet: 'r' },
    set: { packets: { r: say('Request for the wiki', 'GET', 'employee', 'proxy-in', { Host: 'wiki.example.com', 'Device report': 'disk not encrypted, updates missing' }) }, actors: { employee: { note: 'Disk not encrypted', tone: 'bad' } } },
  },
  {
    id: 'deny',
    title: 'The person is trusted, the device is not',
    caption: 'If this laptop is lost, everything on it can be read. The rule asks for a healthy device, so the answer is no. A VPN that only checks the person would have let it in.',
    focus: { actors: ['proxy'], packet: 'r' },
    set: {
      packets: { r: { status: 'dropped' } },
      tables: { check: { rows: { who: row('Who?', 'dana, with a passkey'), device: row('Which device?', 'known, not healthy', 'bad'), result: row('Decision', 'deny', 'bad') } } },
    },
  },
  {
    id: 'repair',
    title: 'Say what is wrong and how to fix it',
    caption: 'The page tells dana to switch on disk encryption and to install the update. A plain “access denied” would only produce calls to the help desk, and ideas about how to get around it.',
    focus: { actors: ['employee'] },
    set: { packets: { r: null }, actors: { employee: { note: 'Repaired', tone: 'ok' } } },
  },
  {
    id: 'again',
    title: 'The next request is decided afresh',
    caption: 'The device reports that it is healthy again, and the same request is allowed. It also works the other way round: a device that becomes unhealthy during the day loses its access.',
    focus: { actors: ['proxy', 'wiki'], packet: 'w' },
    set: {
      packets: { w: say('Request for the wiki, passed on', 'GET', 'p-wiki', 'wiki', { Host: 'wiki.example.com' }) },
      tables: { check: { rows: { device: { ...row('Which device?', 'known, healthy'), tone: null }, result: row('Decision', 'allow', 'hit') } } },
      actors: { wiki: { note: 'reached' } },
    },
  },
  {
    id: 'confirm',
    title: 'Person or device? The log tells you',
    caption: 'Look up the denied request in the access log. It should name the check that failed. On the laptop, `fdesetup status` (macOS) or `manage-bde -status` (Windows, as administrator) shows the state of the disk.',
    focus: { actors: ['employee', 'proxy'] },
  },
];

const apps = [
  { id: 'wiki', name: 'Wiki', icon: 'server' as const, role: '10.0.0.10', box: both({ x: 778, y: 32, w: 208, h: 86 }, { x: 10, y: 368, w: 106, h: 96 }) },
  { id: 'payroll', name: 'Payroll', icon: 'server' as const, role: '10.0.0.20', box: both({ x: 778, y: 130, w: 208, h: 86 }, { x: 126, y: 368, w: 106, h: 96 }) },
  { id: 'database', name: 'Database', icon: 'server' as const, role: '10.0.0.30', box: both({ x: 778, y: 228, w: 208, h: 86 }, { x: 242, y: 368, w: 106, h: 96 }) },
];
const people = [
  { id: 'employee', name: 'Employee', icon: 'laptop' as const, role: 'dana, company laptop', box: both({ x: 0, y: 32, w: 224, h: 126 }, { x: 0, y: 0, w: 172, h: 90 }) },
  { id: 'attacker', name: 'Attacker', icon: 'laptop' as const, role: 'somewhere else', box: both({ x: 0, y: 188, w: 224, h: 126 }, { x: 186, y: 0, w: 172, h: 90 }) },
];
const appPlaces = {
  wiki: both({ x: 778, y: 75 }, { x: 63, y: 368 }),
  payroll: both({ x: 778, y: 173 }, { x: 179, y: 368 }),
  database: both({ x: 778, y: 271 }, { x: 295, y: 368 }),
};
const size = both({ w: 1000, h: 328 }, { w: 358, h: 474 });

const vpnStage: MapStage = {
  kind: 'map',
  size,
  groups: [{ id: 'inside', name: 'Company network, 10.0.0.0/8', box: both({ x: 640, y: 0, w: 360, h: 328 }, { x: 0, y: 236, w: 358, h: 238 }) }],
  actors: [
    ...people,
    { id: 'gate', name: 'VPN gateway', icon: 'router', role: 'checks once, at login', box: both({ x: 326, y: 107, w: 250, h: 132 }, { x: 0, y: 142, w: 358, h: 82 }) },
    ...apps,
  ],
  places: {
    employee: both({ x: 224, y: 95 }, { x: 86, y: 90 }),
    attacker: both({ x: 224, y: 251 }, { x: 272, y: 90 }),
    'gate-in': both({ x: 326, y: 140 }, { x: 86, y: 142 }),
    'gate-in-2': both({ x: 326, y: 206 }, { x: 272, y: 142 }),
    'gate-out': both({ x: 576, y: 173 }, { x: 179, y: 224 }),
    ...appPlaces,
  },
  links: [
    { id: 'e', from: 'employee', to: 'gate-in' },
    { id: 'x', from: 'attacker', to: 'gate-in-2' },
    { id: 'w', from: 'gate-out', to: 'wiki' },
    { id: 'p', from: 'gate-out', to: 'payroll' },
    { id: 'd', from: 'gate-out', to: 'database' },
  ],
};

const ztStage: MapStage = {
  kind: 'map',
  size: both({ w: 1000, h: 328 }, { w: 358, h: 592 }),
  groups: [{ id: 'inside', name: 'Not reachable from outside', box: both({ x: 764, y: 0, w: 236, h: 328 }, { x: 0, y: 414, w: 358, h: 178 }) }],
  actors: [
    ...people,
    { id: 'proxy', name: 'Access proxy', icon: 'balancer', role: 'checks every request', box: both({ x: 326, y: 32, w: 338, h: 282 }, { x: 0, y: 142, w: 358, h: 214 }) },
    ...apps.map((app) => ({ ...app, box: both(app.box.wide, { ...app.box.narrow, y: 486 }) })),
  ],
  places: {
    employee: both({ x: 224, y: 95 }, { x: 86, y: 90 }),
    attacker: both({ x: 224, y: 251 }, { x: 272, y: 90 }),
    'proxy-in': both({ x: 326, y: 95 }, { x: 86, y: 142 }),
    'proxy-in-2': both({ x: 326, y: 251 }, { x: 272, y: 142 }),
    'p-wiki': both({ x: 664, y: 75 }, { x: 63, y: 356 }),
    'p-payroll': both({ x: 664, y: 173 }, { x: 179, y: 356 }),
    wiki: both(appPlaces.wiki.wide, { x: 63, y: 486 }),
    payroll: both(appPlaces.payroll.wide, { x: 179, y: 486 }),
  },
  links: [
    { id: 'e', from: 'employee', to: 'proxy-in' },
    { id: 'x', from: 'attacker', to: 'proxy-in-2' },
    { id: 'w', from: 'p-wiki', to: 'wiki' },
    { id: 'p', from: 'p-payroll', to: 'payroll' },
  ],
  tables: [
    { id: 'check', title: 'The decision', columns: ['Question', 'Answer'], widths: both([0.42, 0.58], [0.4, 0.6]), box: both({ x: 354, y: 100, w: 298, h: 152 }, { x: 10, y: 204, w: 338, h: 132 }), capacity: 4, empty: 'Waiting for a request' },
  ],
};

export const A21: Scene = {
  id: 'A21',
  title: 'Zero Trust and VPN',
  question: 'How is Zero Trust different from a VPN?',
  views: [
    {
      id: 'vpn',
      label: 'With a VPN',
      stage: vpnStage,
      tracks: [
        { id: 'works', label: 'All working', steps: vpnWorks },
        { id: 'stolen', label: 'Stolen password, VPN', steps: vpnStolen },
      ],
    },
    {
      id: 'zero-trust',
      label: 'With Zero Trust access',
      stage: ztStage,
      tracks: [
        { id: 'works', label: 'All working', steps: ztWorks },
        { id: 'stolen', label: 'Stolen password, Zero Trust', steps: ztStolen },
        { id: 'unhealthy', label: 'Unhealthy device', steps: ztUnhealthy },
      ],
    },
  ],
};
