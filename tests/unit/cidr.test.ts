import { describe, expect, it } from 'vitest';
import { bitsOf, blockOf, contains, formatAddress, formatCidr, overlaps, parseAddress, parseCidr, rangeName, sharedBits, type Block } from '~/lib/cidr';

const block = (text: string): Block => {
  const cidr = parseCidr(text);
  if (!cidr) throw new Error(`"${text}" is not a CIDR block`);
  return blockOf(cidr);
};

/** The worked examples in lesson 4. Checked on 2026-12-23 against Python's ipaddress module too. */
const EXAMPLES: [text: string, network: string, last: string, total: number, usable: number][] = [
  ['192.168.10.77/26', '192.168.10.64', '192.168.10.127', 64, 62],
  ['10.20.77.5/20', '10.20.64.0', '10.20.79.255', 4096, 4094],
  ['172.16.5.10/23', '172.16.4.0', '172.16.5.255', 512, 510],
  ['192.168.1.200/28', '192.168.1.192', '192.168.1.207', 16, 14],
  ['10.0.0.6/31', '10.0.0.6', '10.0.0.7', 2, 2],
  ['10.0.0.7/32', '10.0.0.7', '10.0.0.7', 1, 1],
];

describe('blocks', () => {
  it.each(EXAMPLES)('%s', (text, network, last, total, usable) => {
    const b = block(text);
    expect(formatAddress(b.network)).toBe(network);
    expect(formatAddress(b.last)).toBe(last);
    expect(b.total).toBe(total);
    expect(b.usable).toBe(usable);
  });

  it('/0 is every address', () => {
    const b = block('203.0.113.9/0');
    expect(formatCidr(b)).toBe('0.0.0.0/0');
    expect(formatAddress(b.mask)).toBe('0.0.0.0');
    expect(formatAddress(b.last)).toBe('255.255.255.255');
    expect(b.total).toBe(4_294_967_296);
    expect(b.usable).toBe(4_294_967_294);
  });

  it('/1 does not turn negative', () => {
    expect(formatCidr(block('255.255.255.255/1'))).toBe('128.0.0.0/1');
    expect(formatAddress(block('255.255.255.255/1').mask)).toBe('128.0.0.0');
  });

  it('/31 has two usable addresses and no broadcast (RFC 3021)', () => {
    const b = block('192.0.2.0/31');
    expect(b.hasBroadcast).toBe(false);
    expect([b.firstHost, b.lastHost].map(formatAddress)).toEqual(['192.0.2.0', '192.0.2.1']);
  });

  it('/32 is a single address', () => {
    const b = block('192.0.2.9/32');
    expect(formatAddress(b.mask)).toBe('255.255.255.255');
    expect(b.firstHost).toBe(b.lastHost);
    expect(b.usable).toBe(1);
  });

  it('holds for every prefix', () => {
    for (let prefix = 0; prefix <= 32; prefix += 1) {
      const b = block(`198.51.100.77/${prefix}`);
      expect(b.last - b.network + 1, `/${prefix}`).toBe(2 ** (32 - prefix));
      expect(b.network % b.total, `/${prefix} starts at a multiple of its size`).toBe(0);
      expect(bitsOf(b.mask), `/${prefix}`).toBe('1'.repeat(prefix) + '0'.repeat(32 - prefix));
    }
  });

  it('a /23 is exactly two /24 networks', () => {
    const [whole, first, second] = [block('10.0.4.0/23'), block('10.0.4.0/24'), block('10.0.5.0/24')];
    expect(first.network).toBe(whole.network);
    expect(second.network).toBe(first.last + 1);
    expect(second.last).toBe(whole.last);
  });
});

describe('reading input', () => {
  it.each(['', '10.0.0', '10.0.0.0.0/8', '10.0.0.256/8', '10.0.0.0/33', '10.0.0.0/-1', '10.0.0.0/', '10.0.0.0/8/8', 'a.b.c.d/8', '10..0.0/8', '1e1.0.0.0/8', '10.0.0.0/8x'])('refuses "%s"', (text) => {
    expect(parseCidr(text)).toBeNull();
  });

  it('refuses leading zeros, which some programs read as octal', () => {
    expect(parseAddress('010.0.0.1')).toBeNull();
    expect(parseAddress('10.0.0.1')).toBe(167_772_161);
  });

  it('forgives spaces around it', () => {
    expect(parseCidr(' 10.0.0.0/8 ')).toEqual({ address: 167_772_160, prefix: 8 });
  });
});

describe('two blocks', () => {
  it.each([
    ['10.0.0.0/16', '10.0.128.0/20', true],
    ['10.0.0.0/16', '10.0.0.0/16', true],
    ['10.0.0.0/16', '10.1.0.0/16', false],
    ['192.168.10.0/25', '192.168.10.128/25', false],
    ['0.0.0.0/0', '203.0.113.10/32', true],
  ])('%s and %s', (a, b, expected) => {
    expect(overlaps(block(a), block(b))).toBe(expected);
    expect(overlaps(block(b), block(a))).toBe(expected);
  });

  it('knows which one is inside', () => {
    expect(contains(block('10.0.0.0/8'), block('10.1.2.0/24'))).toBe(true);
    expect(contains(block('10.1.2.0/24'), block('10.0.0.0/8'))).toBe(false);
  });

  it('counts shared leading bits', () => {
    const bits = (a: string, b: string): number => sharedBits(block(`${a}/32`).network, block(`${b}/32`).network);
    expect(bits('10.1.2.77', '10.1.2.0')).toBe(25);
    expect(bits('10.0.0.0', '192.168.0.0')).toBe(0);
    expect(bits('192.0.2.1', '192.0.2.1')).toBe(32);
  });
});

describe('ranges', () => {
  it.each([
    ['10.200.0.0/16', 'Private (RFC 1918)'],
    ['172.31.255.255/32', 'Private (RFC 1918)'],
    ['203.0.113.10/32', 'Documentation (RFC 5737)'],
    ['172.0.0.0/8', null],
    ['0.0.0.0/0', null],
  ])('%s is %s', (text, name) => {
    expect(rangeName(block(text))).toBe(name);
  });

  it('a block next to the private range is public', () => {
    expect(rangeName(block('172.32.0.0/16'))).toBe('Public');
  });
});
