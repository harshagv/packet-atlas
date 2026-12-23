/** IPv4 arithmetic. Addresses are unsigned 32-bit numbers. No DOM, no dependencies. */

export interface Cidr {
  address: number;
  prefix: number;
}

export interface Block {
  prefix: number;
  mask: number;
  network: number;
  /** The last address. It is a broadcast address only when `hasBroadcast`. */
  last: number;
  hasBroadcast: boolean;
  firstHost: number;
  lastHost: number;
  total: number;
  usable: number;
}

const OCTET = /^(?:0|[1-9]\d{0,2})$/;

export function parseAddress(text: string): number | null {
  const parts = text.trim().split('.');
  // "010" is refused: some tools read a leading zero as octal.
  if (parts.length !== 4 || !parts.every((p) => OCTET.test(p) && Number(p) <= 255)) return null;
  return parts.reduce((sum, part) => sum * 256 + Number(part), 0);
}

/** Reads "192.168.10.77/26". Without a prefix it means one address, /32. */
export function parseCidr(text: string): Cidr | null {
  const [left = '', right, ...rest] = text.trim().split('/');
  if (rest.length > 0) return null;
  const address = parseAddress(left);
  if (address === null) return null;
  if (right === undefined) return { address, prefix: 32 };
  if (!/^(?:\d|[12]\d|3[0-2])$/.test(right)) return null;
  return { address, prefix: Number(right) };
}

export const formatAddress = (n: number): string => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.');

export const formatCidr = ({ network, prefix }: Pick<Block, 'network' | 'prefix'>): string => `${formatAddress(network)}/${prefix}`;

/** `x << 32` is `x << 0` in JavaScript, so /0 needs its own branch. */
export const maskOf = (prefix: number): number => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);

export function blockOf({ address, prefix }: Cidr): Block {
  const mask = maskOf(prefix);
  const network = (address & mask) >>> 0;
  const total = 2 ** (32 - prefix);
  const last = network + total - 1;
  // RFC 3021: a /31 joins two routers and both addresses are usable. A /32 is one address.
  const hasBroadcast = prefix <= 30;
  return {
    prefix,
    mask,
    network,
    last,
    hasBroadcast,
    firstHost: hasBroadcast ? network + 1 : network,
    lastHost: hasBroadcast ? last - 1 : last,
    total,
    usable: hasBroadcast ? total - 2 : total,
  };
}

export const bitsOf = (n: number): string => n.toString(2).padStart(32, '0');

export const contains = (outer: Block, inner: Block): boolean => outer.network <= inner.network && inner.last <= outer.last;

/** Two CIDR blocks never overlap by half. One always holds the other. */
export const overlaps = (a: Block, b: Block): boolean => contains(a, b) || contains(b, a);

/** How many leading bits two addresses share. */
export const sharedBits = (a: number, b: number): number => Math.clz32((a ^ b) >>> 0);

const RANGES: [cidr: string, name: string][] = [
  ['0.0.0.0/8', '"This network", never a destination (RFC 791)'],
  ['10.0.0.0/8', 'Private (RFC 1918)'],
  ['100.64.0.0/10', 'Shared by providers for carrier NAT (RFC 6598)'],
  ['127.0.0.0/8', 'Loopback, this machine only (RFC 1122)'],
  ['169.254.0.0/16', 'Link-local, this link only (RFC 3927)'],
  ['172.16.0.0/12', 'Private (RFC 1918)'],
  ['192.0.2.0/24', 'Documentation (RFC 5737)'],
  ['192.168.0.0/16', 'Private (RFC 1918)'],
  ['198.18.0.0/15', 'Benchmark tests (RFC 2544)'],
  ['198.51.100.0/24', 'Documentation (RFC 5737)'],
  ['203.0.113.0/24', 'Documentation (RFC 5737)'],
  ['224.0.0.0/4', 'Multicast (RFC 5771)'],
  ['240.0.0.0/4', 'Reserved (RFC 1112)'],
];

/** What the block is for. Null when it spans several kinds. */
export function rangeName(block: Block): string | null {
  const found = RANGES.map(([cidr, name]) => ({ range: blockOf(parseCidr(cidr) as Cidr), name }));
  const home = found.find(({ range }) => contains(range, block));
  if (home) return home.name;
  return found.some(({ range }) => overlaps(range, block)) ? null : 'Public';
}
