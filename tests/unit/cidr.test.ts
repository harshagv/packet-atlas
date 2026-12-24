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

/** The worked examples in the source notes, section 4. Python's ipaddress module gives the same numbers. */
describe('the worked examples in the notes', () => {
  it.each([
    ['10.50.37.200/21', '255.255.248.0', '10.50.32.0', '10.50.39.255', 2048, 2046],
    ['172.20.100.33/19', '255.255.224.0', '172.20.96.0', '172.20.127.255', 8192, 8190],
    ['192.168.55.130/25', '255.255.255.128', '192.168.55.128', '192.168.55.255', 128, 126],
    ['10.9.8.7/30', '255.255.255.252', '10.9.8.4', '10.9.8.7', 4, 2],
    ['172.31.250.1/22', '255.255.252.0', '172.31.248.0', '172.31.251.255', 1024, 1022],
    ['192.168.200.99/27', '255.255.255.224', '192.168.200.96', '192.168.200.127', 32, 30],
    ['10.128.0.1/9', '255.128.0.0', '10.128.0.0', '10.255.255.255', 8_388_608, 8_388_606],
    ['192.0.2.8/31', '255.255.255.254', '192.0.2.8', '192.0.2.9', 2, 2],
    ['198.51.100.44/32', '255.255.255.255', '198.51.100.44', '198.51.100.44', 1, 1],
  ])('finds the block of %s', (text, mask, network, last, total, usable) => {
    const b = block(text);
    expect([b.mask, b.network, b.last].map(formatAddress)).toEqual([mask, network, last]);
    expect([b.total, b.usable]).toEqual([total, usable]);
  });

  /** Blocks that stand next to each other, with no gap, from the first address of `whole`. */
  const inARow = (whole: string, parts: string[]): Block[] => {
    const blocks = parts.map(block);
    let next = block(whole).network;
    for (const b of blocks) {
      expect(b.network).toBe(next);
      expect(contains(block(whole), b)).toBe(true);
      next = b.last + 1;
    }
    return blocks;
  };

  it('cuts a /24 into four equal parts', () => {
    const parts = inARow('192.168.20.0/24', ['192.168.20.0/26', '192.168.20.64/26', '192.168.20.128/26', '192.168.20.192/26']);
    expect(parts.map((b) => b.usable)).toEqual([62, 62, 62, 62]);
    expect(parts.at(-1)?.last).toBe(block('192.168.20.0/24').last);
  });

  it('plans a /22 for networks of different sizes', () => {
    const plan = inARow('10.40.0.0/22', ['10.40.0.0/23', '10.40.2.0/24', '10.40.3.0/25', '10.40.3.128/26', '10.40.3.192/31']);
    [400, 200, 100, 50, 2].forEach((needed, i) => expect(plan[i]?.usable).toBeGreaterThanOrEqual(needed));
    expect(block('10.40.0.0/22').last - (plan.at(-1)?.last ?? 0)).toBe(62);
  });

  it('joins four /24 networks, but not two that begin at an odd number', () => {
    inARow('10.1.4.0/22', ['10.1.4.0/24', '10.1.5.0/24', '10.1.6.0/24', '10.1.7.0/24']);
    expect(contains(block('10.1.5.0/23'), block('10.1.6.0/24'))).toBe(false);
    expect(contains(block('10.1.5.0/22'), block('10.1.6.0/24'))).toBe(true);
  });

  it.each([
    ['10.0.0.0/16', '10.0.200.0/21', true],
    ['172.16.0.0/12', '172.31.4.0/22', true],
    ['172.16.0.0/12', '172.32.0.0/16', false],
    ['192.168.8.0/22', '192.168.12.0/22', false],
  ])('knows whether %s and %s overlap', (a, b, expected) => {
    expect(overlaps(block(a), block(b))).toBe(expected);
  });

  it.each([
    [24, 251, 252],
    [26, 59, 60],
    [28, 11, 12],
    [29, 3, 4],
  ])('counts what a cloud leaves of a /%i', (prefix, five, four) => {
    const { total } = block(`10.0.0.0/${prefix}`);
    expect([total - 5, total - 4]).toEqual([five, four]);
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
