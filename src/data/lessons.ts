import type { LayerId } from '../engine/types';

export type PathId = 'software' | 'security';

export interface Lesson {
  number: number;
  slug: string;
  title: string;
  summary: string;
  layers: LayerId[];
  /** Animations from the brief. A lesson may reuse one that lives elsewhere. */
  scenes: string[];
}

const L7: LayerId = 'l7';
const TLS: LayerId = 'tls';
const L4: LayerId = 'l4';
const L3: LayerId = 'l3';
const L2: LayerId = 'l2';

const list: [slug: string, title: string, summary: string, layers: LayerId[], scenes: string[]][] = [
  ['web-request', 'Journey of a web request', 'What happens between pressing Enter and seeing the page.', [L7, TLS, L4, L3, L2], ['A1']],
  ['layers', 'Models and encapsulation', 'Why networks are built in layers, and how to debug one layer at a time.', [L7, TLS, L4, L3, L2], ['A1']],
  ['layer-2', 'Layer 2: the local network', 'Frames, switches, ARP and VLANs.', [L2], ['A2', 'A3']],
  ['ip-addressing', 'IP addressing and CIDR', 'What an address says, and how to work with /26 without guessing.', [L3], ['A4']],
  ['routing', 'Routing', 'How each router picks the next hop, and why the way back can differ.', [L3], ['A5']],
  ['tcp', 'Ports, sockets and TCP', 'How two programs keep a reliable conversation over an unreliable network.', [L4], ['A6', 'A7']],
  ['udp-quic', 'UDP and QUIC', 'What you give up without TCP, and what QUIC builds back.', [L4, L7], ['A8']],
  ['dns', 'DNS', 'How a name becomes an address, and why changes take time to show.', [L7], ['A9', 'A10']],
  ['http', 'HTTP and web servers', 'Methods, status codes, headers, and three versions of one protocol.', [L7], ['A8']],
  ['certificates', 'Cryptography and certificates', 'Keys, signatures and the chain that lets a browser trust a stranger.', [TLS], ['A11']],
  ['tls', 'TLS and HTTPS', 'How two strangers agree on a secret while everyone listens.', [TLS], ['A12']],
  ['ssh', 'SSH', 'How a login is proved in both directions, and where the trust comes from.', [L7], ['A13']],
  ['load-balancing', 'Proxies, load balancers and CDNs', 'What stands between your users and your servers.', [L4, L7], ['A14', 'A15']],
  ['nat', 'NAT', 'How many machines share one address, and what breaks when they do.', [L3, L4], ['A16']],
  ['browser-security', 'Web security in the browser', 'What the same-origin policy, CORS and CSP do, and what they do not.', [L7], ['A17']],
  ['firewalls', 'Firewalls', 'What each kind of firewall can see, and what gets past it.', [L3, L4, L7], ['A18']],
  ['ddos', 'DDoS', 'How a service runs out of bandwidth, connections or workers.', [L3, L4, L7], ['A19']],
  ['vpn-wan', 'VPN and enterprise WAN', 'What a tunnel wraps, and how company networks are joined together.', [L3, TLS], ['A20']],
  ['zero-trust', 'Zero Trust access', 'Checking every request instead of trusting the network it came from.', [L7, TLS], ['A21']],
  ['email-security', 'Email security', 'How a receiver decides whether a message is really from you.', [L7], ['A22']],
  ['linux-networking', 'Linux networking and overlays', 'Namespaces, bridges and VXLAN: the parts that containers are made of.', [L2, L3], ['A23']],
  ['kubernetes', 'Kubernetes networking', 'How pods find and reach each other, and who decides if they may.', [L3, L4, L7], ['A24', 'A25']],
  ['aws-web-protection', 'Web protection on AWS', 'How CloudFront, AWS WAF and Shield guard an application, and what gets past them.', [L3, L4, L7], ['A27']],
  ['aws-network-defence', 'Network defence on AWS', 'How a network on AWS is built, how its firewalls read traffic, and a guide to the workshop by AWS.', [L3, L4, L7], ['A28']],
  ['practice', 'Performance, troubleshooting and practice', 'A method for broken networks, and real cases to try it on.', [L7, TLS, L4, L3, L2], ['A26']],
];

/** The whole course, in order. This is the only list of lessons. */
export const LESSONS: Lesson[] = list.map(([slug, title, summary, layers, scenes], i) => ({
  number: i + 1,
  slug,
  title,
  summary,
  layers,
  scenes,
}));

/** The contents page lists the lessons in these parts. */
export const PARTS: { title: string; about: string; from: number; to: number }[] = [
  { title: 'Foundations', about: 'What a packet is made of, and how it finds its way.', from: 1, to: 8 },
  { title: 'The web and trust', about: 'What browsers and servers say to each other, and how each knows who the other is.', from: 9, to: 15 },
  { title: 'Security and platforms', about: 'What guards a network, and what companies and containers build on top of it.', from: 16, to: 22 },
  { title: 'AWS networking and security', about: 'The same ideas at one large cloud: its networks, its firewalls, and a workshop to build them.', from: 23, to: 24 },
  { title: 'Practice', about: 'A method for finding faults, and faults to try it on.', from: 25, to: 25 },
];

/** Names short enough for a stop on a route map, in course order. */
export const STOP_NAMES = [
  'A web request', 'Layers', 'Layer 2', 'IP addresses', 'Routing', 'TCP', 'UDP and QUIC', 'DNS', 'HTTP', 'Certificates', 'TLS', 'SSH',
  'Load balancers', 'NAT', 'Browser security', 'Firewalls', 'DDoS', 'VPN', 'Zero Trust', 'Email', 'Linux', 'Kubernetes', 'AWS WAF', 'AWS network', 'Practice',
];

export const PATHS: Record<PathId, { name: string; lessons: number[] }> = {
  software: { name: 'Software engineer', lessons: [1, 2, 4, 6, 8, 9, 11, 13, 14, 22, 25] },
  security: { name: 'Security engineer', lessons: [1, 2, 3, 6, 8, 10, 11, 12, 15, 16, 17, 18, 19, 20, 23, 24, 25] },
};

export const PATH_IDS: PathId[] = ['software', 'security'];

export function lessonBySlug(slug: string): Lesson {
  const lesson = LESSONS.find((l) => l.slug === slug);
  if (!lesson) throw new Error(`No lesson "${slug}" in src/data/lessons.ts`);
  return lesson;
}
