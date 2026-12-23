import type { Headers, PacketState, Patch, Scene, SceneState, Step, TableRow } from '../engine/types';

/*
  A9: how is a name resolved?

  Server addresses come from the documentation ranges (RFC 5737). The NS lifetime of
  172800 s (two days) is what the published root zone file uses for com (internic.net,
  checked on 2026-12-23). The other values are illustrative.
*/

const HOSTS = {
  os: '192.168.1.20',
  resolver: '192.0.2.53',
  root: '198.51.100.1',
  tld: '198.51.100.2',
  auth: '198.51.100.3',
};
type Host = keyof typeof HOSTS;

const NAME = 'www.example.com';

/** Builds one DNS message with the headers it travels in. */
function dns(
  name: string,
  tag: string,
  [source, target]: [Host, Host],
  [from, at]: [string, string],
  fields: Record<string, string>,
): PacketState {
  const reply = tag !== 'A?';
  const headers: Headers = {
    l7: { name, short: 'DNS', fields },
    l4: {
      name: 'UDP',
      short: 'UDP',
      fields: reply
        ? { 'Source port': '53', 'Destination port': 'random, high' }
        : { 'Source port': 'random, high', 'Destination port': '53' },
    },
    l3: {
      name: 'IPv4',
      short: 'IP',
      fields: { Source: HOSTS[source], Destination: HOSTS[target], Protocol: '17 (UDP)' },
    },
  };
  return { name, tag, layer: 'l7', from, at, headers };
}

const ask = (question: string, recursive: boolean): Record<string, string> => ({
  Question: `${question} A`,
  'Recursion desired': recursive ? 'yes (RD=1)' : 'no (RD=0)',
});

const NS_COM = { cells: ['com', 'NS', '.com servers'], expires: 172800 };
const NS_EXAMPLE = { cells: ['example.com', 'NS', 'ns1.example.com'], expires: 172800 };
const A_WWW = { cells: [NAME, 'A', '203.0.113.10'], expires: 300 };

const cache = (rows: Record<string, Patch<TableRow> | null>): Patch<SceneState> => ({ tables: { cache: { rows } } });

const stubQuery = dns('Recursive query', 'A?', ['os', 'resolver'], ['os', 'res-os'], ask(NAME, true));

const works: Step[] = [
  {
    id: 'browser-cache',
    title: 'The browser checks its own cache',
    caption: `The browser needs an address for \`${NAME}\`. If it looked this name up a moment ago, it already knows and nothing is sent.`,
    focus: { actors: ['browser'] },
    set: { actors: { browser: { note: 'Cache: nothing' } } },
  },
  {
    id: 'os-cache',
    title: 'Then the operating system looks',
    caption:
      'The stub resolver is a small DNS client inside the operating system. It checks the hosts file and its own cache. It cannot search the internet by itself.',
    focus: { actors: ['os'] },
    set: { actors: { os: { note: 'Cache: nothing' } } },
  },
  {
    id: 'ask-resolver',
    title: 'It asks a recursive resolver',
    caption:
      'This query is recursive. It means "find the full answer and bring it back to me". The resolver usually belongs to your provider, your company or a public service.',
    focus: { actors: ['os', 'resolver'], packet: 'stub' },
    set: { packets: { stub: stubQuery } },
  },
  {
    id: 'resolver-cache',
    title: 'The resolver checks its cache first',
    caption:
      'Always the cache first, before asking anyone. Most queries end here. This resolver has just started, so its cache is empty and it has to do the full search.',
    focus: { actors: ['resolver'], packet: 'stub' },
    set: { actors: { resolver: { note: 'Cache miss: start at the root' } } },
  },
  {
    id: 'ask-root',
    title: 'It asks a root server',
    caption:
      'From here on the queries are iterative. Each server gives its best answer and never searches on the resolver’s behalf. Resolvers know the root addresses in advance.',
    focus: { actors: ['resolver', 'root'], packet: 'q1' },
    set: { packets: { stub: null, q1: dns('Query to root', 'A?', ['resolver', 'root'], ['res-root', 'root'], ask(NAME, false)) } },
  },
  {
    id: 'root-refers',
    title: 'The root points to .com',
    caption:
      'The root does not know the address. It sends a referral: here are the servers for `com`. The resolver keeps that for two days, so it rarely needs the root again.',
    focus: { actors: ['root', 'resolver'], packet: 'r1' },
    set: {
      actors: { root: { note: 'Ask .com' }, resolver: { note: 'Learned who runs com' } },
      packets: {
        q1: null,
        r1: dns('Referral from root', 'NS', ['root', 'resolver'], ['root', 'res-root'], {
          Answer: 'none',
          Authority: 'com NS, TTL 172800',
          Additional: 'addresses of the .com servers (glue)',
        }),
      },
      ...cache({ com: NS_COM }),
    },
  },
  {
    id: 'ask-tld',
    title: 'It asks a .com server',
    caption: 'Same question, one level down. The servers for `com` know which name servers each `.com` domain uses, and nothing about what is inside.',
    focus: { actors: ['resolver', 'tld'], packet: 'q2' },
    set: { packets: { r1: null, q2: dns('Query to .com', 'A?', ['resolver', 'tld'], ['res-tld', 'tld'], ask(NAME, false)) } },
  },
  {
    id: 'tld-refers',
    title: 'The .com server points to example.com',
    caption:
      'Another referral. It names `ns1.example.com` and includes its address. Without that address, called glue, the resolver would need to look up the very domain it is searching for.',
    focus: { actors: ['tld', 'resolver'], packet: 'r2' },
    set: {
      actors: { tld: { note: 'Ask example.com' }, resolver: { note: 'Learned who runs example.com' } },
      packets: {
        q2: null,
        r2: dns('Referral from .com', 'NS', ['tld', 'resolver'], ['tld', 'res-tld'], {
          Answer: 'none',
          Authority: 'example.com NS ns1.example.com',
          Additional: `ns1.example.com A ${HOSTS.auth} (glue)`,
        }),
      },
      ...cache({ example: NS_EXAMPLE }),
    },
  },
  {
    id: 'ask-authoritative',
    title: 'It asks the authoritative server',
    caption: 'This server holds the real records for `example.com`. The domain’s owner controls it, so its word is final.',
    focus: { actors: ['resolver', 'auth'], packet: 'q3' },
    set: { packets: { r2: null, q3: dns('Query to example.com', 'A?', ['resolver', 'auth'], ['res-auth', 'auth'], ask(NAME, false)) } },
  },
  {
    id: 'answer',
    title: 'The real answer, with a time limit',
    caption:
      'The answer is `203.0.113.10`, with a time to live (TTL) of 300 seconds. The owner sets the TTL. It tells every cache how long this answer may be reused.',
    focus: { actors: ['auth', 'resolver'], packet: 'r3' },
    set: {
      actors: { auth: { note: '203.0.113.10' }, resolver: { note: 'Found it' } },
      packets: {
        q3: null,
        r3: dns('Answer', 'A', ['auth', 'resolver'], ['auth', 'res-auth'], {
          Answer: `${NAME} A 203.0.113.10`,
          TTL: '300',
          Authoritative: 'yes (AA=1)',
        }),
      },
      ...cache({ www: A_WWW }),
    },
  },
  {
    id: 'deliver',
    title: 'The laptop gets its answer',
    caption:
      'The resolver passes the answer back. The operating system and the browser may cache it too. Four questions went out, and the web server has not heard a thing yet.',
    focus: { actors: ['resolver', 'os', 'browser'], packet: 'done' },
    set: {
      actors: { os: { note: '203.0.113.10' }, browser: { note: '203.0.113.10' } },
      packets: {
        r3: null,
        done: dns('Answer to the laptop', 'A', ['resolver', 'os'], ['res-os', 'os'], {
          Answer: `${NAME} A 203.0.113.10`,
          TTL: '300',
          Authoritative: 'no, from cache or search',
          'Recursion available': 'yes (RA=1)',
        }),
      },
    },
  },
  {
    id: 'cache-hit',
    title: 'A minute later, one question is enough',
    caption:
      'Someone else asks for the same name. The resolver answers from its cache in one step and hands over the time that is left: 240 seconds, not 300.',
    focus: { actors: ['resolver', 'os'], packet: 'hit' },
    set: {
      clock: 60,
      actors: { resolver: { note: 'Cache hit' } },
      packets: {
        done: null,
        hit: dns('Answer from cache', 'A', ['resolver', 'os'], ['res-os', 'os'], {
          Answer: `${NAME} A 203.0.113.10`,
          TTL: '240',
          Authoritative: 'no (AA=0)',
        }),
      },
      ...cache({ www: { ...A_WWW, tone: 'hit' } }),
    },
  },
  {
    id: 'expired',
    title: 'When the TTL reaches zero, the entry goes',
    caption:
      'The next query needs a fresh answer. The resolver still knows who runs `example.com`, so it goes straight there and skips the root and `.com`.',
    focus: { actors: ['resolver', 'auth'], packet: 'q4' },
    set: {
      clock: 300,
      actors: { resolver: { note: 'Only the address expired' } },
      packets: { hit: null, q4: dns('Query to example.com', 'A?', ['resolver', 'auth'], ['res-auth', 'auth'], ask(NAME, false)) },
      ...cache({ www: null }),
    },
  },
];

const warm = { com: NS_COM, example: NS_EXAMPLE };

const stale: Step[] = [
  {
    id: 'before',
    title: 'The old address is in the cache',
    caption: 'The resolver looked the name up a moment ago. It may reuse that answer for another 300 seconds without asking again.',
    focus: { actors: ['resolver'] },
    set: {
      actors: { auth: { note: '203.0.113.10' }, resolver: { note: 'Answer cached' } },
      ...cache({ ...warm, www: A_WWW }),
    },
  },
  {
    id: 'change',
    title: 'The owner moves the website',
    caption:
      'The record now says `203.0.113.80`. Nothing tells the resolvers. DNS has no way to push a change or recall an answer that is already out there.',
    focus: { actors: ['auth'] },
    set: { clock: 60, actors: { auth: { note: '203.0.113.80' } } },
  },
  {
    id: 'stale-answer',
    title: 'Users still get the old address',
    caption:
      'The resolver is doing its job correctly: the entry has 200 seconds left. People who use another resolver may already see the new site, which makes this confusing to debug.',
    focus: { actors: ['resolver', 'os'], packet: 'old' },
    set: {
      clock: 100,
      actors: { resolver: { note: 'Cache hit, but out of date' }, browser: { note: 'Old address', tone: 'bad' }, os: { note: '203.0.113.10', tone: 'bad' } },
      packets: {
        old: dns('Answer from cache', 'A', ['resolver', 'os'], ['res-os', 'os'], {
          Answer: `${NAME} A 203.0.113.10`,
          TTL: '200',
          Authoritative: 'no (AA=0)',
        }),
      },
      ...cache({ www: { ...A_WWW, tone: 'bad' } }),
    },
  },
  {
    id: 'refresh',
    title: 'The TTL runs out and the truth arrives',
    caption: 'The old entry expires. The next lookup goes to the authoritative server and brings back `203.0.113.80`.',
    focus: { actors: ['auth', 'resolver'], packet: 'new' },
    set: {
      clock: 300,
      actors: { resolver: { note: 'Fresh answer' }, os: { note: 'Asks again', tone: null }, browser: { note: 'Asks again', tone: null } },
      packets: {
        old: null,
        new: dns('Answer', 'A', ['auth', 'resolver'], ['auth', 'res-auth'], {
          Answer: `${NAME} A 203.0.113.80`,
          TTL: '300',
          Authoritative: 'yes (AA=1)',
        }),
      },
      ...cache({ www: { cells: [NAME, 'A', '203.0.113.80'], expires: 600, tone: null } }),
    },
  },
  {
    id: 'plan',
    title: 'Plan the move, then prove it',
    caption:
      'Lower the TTL at least one old TTL before the move, and keep the old server running until it has passed. Compare `dig www.example.com` with `dig @ns1.example.com www.example.com`.',
    focus: { actors: ['resolver', 'auth'], packet: 'new' },
  },
];

const TYPO = 'wwww.example.com';

const nxdomain: Step[] = [
  {
    id: 'typo',
    title: 'Someone asks for a name with a typo',
    caption: `The query is for \`${TYPO}\`, with one w too many. The resolver has no entry for it, but it knows who runs \`example.com\`.`,
    focus: { actors: ['os', 'resolver'], packet: 'stub' },
    set: {
      actors: { resolver: { note: 'Cache miss' } },
      packets: { stub: dns('Recursive query', 'A?', ['os', 'resolver'], ['os', 'res-os'], ask(TYPO, true)) },
      ...cache(warm),
    },
  },
  {
    id: 'ask',
    title: 'The resolver asks the owner',
    caption: 'It skips the root and `.com`, because those answers are still in its cache.',
    focus: { actors: ['resolver', 'auth'], packet: 'q' },
    set: { packets: { stub: null, q: dns('Query to example.com', 'A?', ['resolver', 'auth'], ['res-auth', 'auth'], ask(TYPO, false)) } },
  },
  {
    id: 'no-such-name',
    title: 'The answer is: no such name',
    caption:
      'The status is NXDOMAIN. This is a real answer, not a failure. The SOA record that comes with it says how long the "no" may be remembered.',
    focus: { actors: ['auth', 'resolver'], packet: 'no' },
    set: {
      actors: { auth: { note: 'No such name' }, resolver: { note: 'Remembers the "no"' } },
      packets: {
        q: null,
        no: dns('NXDOMAIN', 'NX', ['auth', 'resolver'], ['auth', 'res-auth'], {
          Status: 'NXDOMAIN (3)',
          Answer: 'none',
          Authority: 'example.com SOA, keep for 300 s',
        }),
      },
      ...cache({ no: { cells: [TYPO, 'A', 'no such name'], expires: 300 } }),
    },
  },
  {
    id: 'record-added',
    title: 'The owner creates the name a minute later',
    caption: 'The record exists now, at `203.0.113.10`. The resolver has no reason to look, because it is still sure the answer is no.',
    focus: { actors: ['auth'] },
    set: { clock: 60, actors: { auth: { note: '203.0.113.10' } }, packets: { no: null } },
  },
  {
    id: 'still-no',
    title: 'The new name still fails',
    caption:
      'This is negative caching. It catches people who test a name before they create it. The early test is what plants the "no".',
    focus: { actors: ['resolver', 'os'], packet: 'again' },
    set: {
      clock: 90,
      actors: { os: { note: 'No such name', tone: 'bad' }, browser: { note: 'Name not found', tone: 'bad' } },
      packets: {
        again: dns('NXDOMAIN from cache', 'NX', ['resolver', 'os'], ['res-os', 'os'], {
          Status: 'NXDOMAIN (3)',
          Authority: 'example.com SOA, 210 s left',
          Authoritative: 'no (AA=0)',
        }),
      },
      ...cache({ no: { tone: 'bad' } }),
    },
  },
  {
    id: 'confirm',
    title: 'Prove it with two commands',
    caption: `If \`dig ${TYPO}\` says NXDOMAIN but \`dig @ns1.example.com ${TYPO}\` gives an address, you are looking at a cached "no". Wait for it to expire.`,
    focus: { actors: ['resolver', 'auth'], packet: 'again' },
  },
];

const both = <T>(wide: T, narrow: T): { wide: T; narrow: T } => ({ wide, narrow });

export const A9: Scene = {
  id: 'A9',
  title: 'DNS resolution',
  question: 'How is a name resolved?',
  views: [
    {
      id: 'lookup',
      label: 'One lookup',
      stage: {
        kind: 'map',
        size: both({ w: 1000, h: 440 }, { w: 358, h: 624 }),
        groups: [{ id: 'laptop', name: 'Your laptop', box: both({ x: 0, y: 10, w: 212, h: 420 }, { x: 0, y: 0, w: 358, h: 132 }) }],
        actors: [
          { id: 'browser', name: 'Browser', icon: 'browser', role: 'wants an address', box: both({ x: 13, y: 46, w: 186, h: 150 }, { x: 8, y: 32, w: 167, h: 90 }) },
          { id: 'os', name: 'System', icon: 'chip', role: 'stub resolver', box: both({ x: 13, y: 250, w: 186, h: 160 }, { x: 183, y: 32, w: 167, h: 90 }) },
          { id: 'resolver', name: 'Recursive resolver', icon: 'resolver', role: 'does the searching', box: both({ x: 306, y: 10, w: 394, h: 420 }, { x: 0, y: 196, w: 358, h: 256 }) },
          { id: 'root', name: 'Root', icon: 'nameserver', role: 'root server', box: both({ x: 812, y: 10, w: 188, h: 120 }, { x: 0, y: 532, w: 112, h: 92 }) },
          { id: 'tld', name: '.com', icon: 'nameserver', role: 'TLD server', box: both({ x: 812, y: 160, w: 188, h: 120 }, { x: 123, y: 532, w: 112, h: 92 }) },
          { id: 'auth', name: 'example.com', icon: 'nameserver', role: 'authoritative', box: both({ x: 812, y: 310, w: 188, h: 120 }, { x: 246, y: 532, w: 112, h: 92 }) },
        ],
        places: {
          os: both({ x: 199, y: 345 }, { x: 266, y: 136 }),
          'res-os': both({ x: 306, y: 345 }, { x: 266, y: 183 }),
          'res-root': both({ x: 700, y: 70 }, { x: 56, y: 467 }),
          'res-tld': both({ x: 700, y: 220 }, { x: 179, y: 467 }),
          'res-auth': both({ x: 700, y: 370 }, { x: 302, y: 467 }),
          root: both({ x: 812, y: 70 }, { x: 56, y: 517 }),
          tld: both({ x: 812, y: 220 }, { x: 179, y: 517 }),
          auth: both({ x: 812, y: 370 }, { x: 302, y: 517 }),
        },
        links: [
          { id: 'os', from: 'os', to: 'res-os' },
          { id: 'root', from: 'res-root', to: 'root' },
          { id: 'tld', from: 'res-tld', to: 'tld' },
          { id: 'auth', from: 'res-auth', to: 'auth' },
        ],
        tables: [
          {
            id: 'cache',
            title: 'Resolver cache',
            columns: ['Name', 'Type', 'Answer', 'Time left'],
            widths: both([0.36, 0.095, 0.335, 0.21], [0.33, 0.1, 0.34, 0.23]),
            box: both({ x: 320, y: 84, w: 366, h: 184 }, { x: 12, y: 252, w: 334, h: 159 }),
            capacity: 4,
            empty: 'The cache is empty',
          },
        ],
      },
      tracks: [
        { id: 'works', label: 'All working', steps: works },
        { id: 'stale-cache', label: 'Stale cache', steps: stale },
        { id: 'nxdomain', label: 'Name does not exist', steps: nxdomain },
      ],
    },
  ],
};
