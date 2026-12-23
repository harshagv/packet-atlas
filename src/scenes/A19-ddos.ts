import type { LoadState, Scene, Step } from '../engine/types';

/*
  A19: how does a DDoS exhaust a service?

  The numbers are invented, but they keep their proportions: a flood of traffic is large in
  bytes, a SYN flood is small, and a flood of requests is smaller still.
*/

type Loads = Record<'link' | 'table' | 'workers', LoadState>;

const CALM: Loads = { link: { users: 2, attack: 0 }, table: { users: 8000, attack: 0 }, workers: { users: 90, attack: 0 } };
const calm: Step['set'] = { loads: CALM };

const works: Step[] = [
  {
    id: 'calm',
    title: 'Three things that can run out',
    caption: 'Every request needs a share of the internet link, an entry in a table of connections, and a worker in the app. On a normal day there is plenty of each.',
    focus: { actors: ['link', 'table', 'workers'] },
    set: calm,
  },
  {
    id: 'busy',
    title: 'A busy evening',
    caption: 'A sale begins and three times as many people come. All bars grow together. It looks a little like an attack, so know your normal numbers before you need them.',
    focus: { actors: ['link', 'table', 'workers'] },
    set: { loads: { link: { users: 6 }, table: { users: 24000 }, workers: { users: 270 } } },
  },
  {
    id: 'weakest',
    title: 'One full bar is enough',
    caption: 'An attacker does not need to fill all three. If one is full, real users are turned away, and the other two look idle. Each kind of attack goes for a different one. Choose one above.',
    focus: { actors: ['workers'] },
  },
];

const volumetric: Step[] = [
  { id: 'calm', title: 'Before the attack', caption: 'The link carries 2 of 10 Gbit/s. All defences are off, so that you can see what each one does.', focus: { actors: ['link'] }, set: calm },
  {
    id: 'flood',
    title: 'More traffic than the link can carry',
    caption: 'Attackers send small questions to open DNS or NTP servers, with your address as the sender. The servers send large answers to you. The link is full, and routers drop packets without looking at whose they are.',
    focus: { actors: ['link'] },
    set: { loads: { link: { attack: 58 } } },
  },
  {
    id: 'wrong-place',
    title: 'Your own firewall comes too late',
    caption: 'You switch on the rate limit in front of the app. Nothing changes. The packets have already used up the link before they reach your equipment. A filter must sit before the narrow place.',
    focus: { actors: ['workers'] },
    set: { loads: { workers: { shield: true } } },
  },
  {
    id: 'upstream',
    title: 'Somebody bigger has to absorb it',
    caption: 'A scrubbing service or a CDN announces your addresses from many places. With anycast, each location takes only its share. They throw the flood away and send you the rest.',
    focus: { actors: ['link'] },
    set: { loads: { link: { attack: 0.3, shield: true }, workers: { shield: false } } },
  },
  {
    id: 'confirm',
    title: 'Bits per second at the limit, mostly UDP',
    caption: 'The graph of your link is flat at the top. `tcpdump -nni eth0 -c 200 udp` shows large packets from ports such as 53, 123 or 11211 that nobody asked for. Call your provider: only they can stop it before your link.',
    focus: { actors: ['link'] },
  },
];

const protocol: Step[] = [
  { id: 'calm', title: 'Before the attack', caption: 'The table holds the connections that have begun but are not open yet. Real users leave it again after one round trip.', focus: { actors: ['table'] }, set: calm },
  {
    id: 'flood',
    title: 'Many first packets, no third one',
    caption: 'Attackers send SYNs with false sender addresses. The server answers each one, writes it down and waits. The answer never comes. The link is nearly empty, because a SYN is tiny.',
    focus: { actors: ['table'] },
    set: { loads: { link: { attack: 0.6 }, table: { attack: 900000 } } },
  },
  {
    id: 'cookies',
    title: 'Remember nothing until it is worth it',
    caption: 'With SYN cookies, the server hides what it needs to know in the number that it sends back. It writes nothing down. Only a client that really exists can return the number, and then gets its entry.',
    focus: { actors: ['table'] },
    set: { loads: { table: { attack: 0, shield: true } } },
  },
  {
    id: 'other-tables',
    title: 'You have more tables than one',
    caption: 'A stateful firewall, a NAT gateway and a load balancer each keep their own list of connections. If the server is protected and the firewall in front of it is not, the firewall fails first.',
    focus: { actors: ['table'] },
  },
  {
    id: 'confirm',
    title: 'Count the half-open connections',
    caption: '`ss -Htan state syn-recv | wc -l` is normally close to zero. `nstat -az TcpExtSyncookiesSent` grows when cookies are in use. On a firewall, compare `nf_conntrack_count` with `nf_conntrack_max`.',
    focus: { actors: ['table'] },
  },
];

const application: Step[] = [
  { id: 'calm', title: 'Before the attack', caption: 'Each worker handles one request at a time. A page takes a few milliseconds. A search over all products takes much longer.', focus: { actors: ['workers'] }, set: calm },
  {
    id: 'flood',
    title: 'Real requests, from false users',
    caption: 'Thousands of hijacked devices ask for the most expensive page. Every connection is complete and every request is valid. Little traffic, few connections, and still all workers are busy.',
    focus: { actors: ['workers'] },
    set: { loads: { link: { attack: 0.2 }, table: { attack: 3000 }, workers: { attack: 3500 } } },
  },
  {
    id: 'cookies-no-help',
    title: 'SYN cookies do not help here',
    caption: 'The attackers finish the handshake like everybody else. A defence for layer 4 sees nothing wrong. Only something that reads the requests can tell them apart.',
    focus: { actors: ['table'] },
    set: { loads: { table: { shield: true } } },
  },
  {
    id: 'limit',
    title: 'Limit, challenge, cache',
    caption: 'A rate limit gives each client a budget. A WAF or CDN can challenge clients that behave like programs, and answer from its cache. Make expensive pages cheaper too: that helps on every day of the year.',
    focus: { actors: ['workers'] },
    set: { loads: { table: { shield: false }, workers: { attack: 40, shield: true } } },
  },
  {
    id: 'confirm',
    title: 'Read the access log',
    caption: "`awk '{print $7}' access.log | sort | uniq -c | sort -rn | head` shows the most requested paths. One expensive path far above its normal place is the sign. Then group the same way by client address, `$1`.",
    focus: { actors: ['workers'] },
  },
];

export const A19: Scene = {
  id: 'A19',
  title: 'DDoS',
  question: 'How does a DDoS exhaust a service?',
  views: [
    {
      id: 'gauges',
      label: 'What runs out',
      stage: {
        kind: 'gauges',
        gauges: [
          { id: 'link', name: 'Bandwidth', counts: 'traffic on the internet link', unit: 'Gbit/s', limit: 10, layer: 'l3', shield: 'Scrubbing and anycast' },
          { id: 'table', name: 'Connection table', counts: 'half-open connections', unit: 'entries', limit: 100000, layer: 'l4', shield: 'SYN cookies' },
          { id: 'workers', name: 'App workers', counts: 'requests at the same time', unit: 'workers', limit: 400, layer: 'l7', shield: 'Rate limit and WAF' },
        ],
      },
      tracks: [
        { id: 'works', label: 'No attack', steps: works },
        { id: 'volumetric', label: 'Flood of traffic', steps: volumetric },
        { id: 'protocol', label: 'SYN flood', steps: protocol },
        { id: 'application', label: 'Flood of requests', steps: application },
      ],
    },
  ],
};
