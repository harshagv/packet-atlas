import { clamp, ease, lerp, round } from '../engine/motion';
import { LAYER_IDS, type LayerId } from '../engine/types';

/*
  The drawing on the home page: five maps of one journey, one for each layer, held
  above each other. A packet sinks through them and gains a header on every map, so
  it lands on the lowest one as a stack of five.

  Everything here is a pure function, so the page can draw one moment without
  JavaScript, the script can draw any other, and the tests can check both.

  A place on a map is (u, v): u runs along the journey, v away from the reader.
  A level is a height: 0 is the map of layer 7, 4 is the map of layer 2.
*/

export interface Projection {
  name: 'wide' | 'narrow';
  width: number;
  height: number;
  /** Where the near left corner of the lowest map is on the screen. */
  x0: number;
  y0: number;
  /** One step along u and along v, in screen units. */
  ux: number;
  uy: number;
  vx: number;
  vy: number;
  /** Distance between two maps. */
  gap: number;
  /** Thickness of one header. */
  slab: number;
}

export const PLANE = { w: 640, d: 240 };
/** The journey runs along the middle of every map. */
export const PATH_V = 96;
export const LOWEST = LAYER_IDS.length - 1;

export const WIDE: Projection = { name: 'wide', width: 920, height: 690, x0: 180, y0: 556, ux: 0.95, uy: 0.13, vx: 0.5, vy: -0.42, gap: 104, slab: 7.5 };
export const NARROW: Projection = { name: 'narrow', width: 358, height: 392, x0: 3, y0: 334, ux: 0.445, uy: 0.05, vx: 0.27, vy: -0.235, gap: 68, slab: 4.4 };

/** `reads` is the highest map the device looks at. */
export const STOPS = [
  { id: 'laptop', name: 'Laptop', u: 46, reads: 0 },
  { id: 'switch', name: 'Switch', u: 142, reads: 4 },
  { id: 'router', name: 'Router', u: 236, reads: 3 },
  { id: 'net1', name: '', u: 326, reads: 3 },
  { id: 'net2', name: '', u: 412, reads: 3 },
  { id: 'balancer', name: 'Balancer', u: 502, reads: 0 },
  { id: 'server', name: 'Server', u: 596, reads: 0 },
] as const;

type StopId = (typeof STOPS)[number]['id'];
const uOf = (id: StopId): number => STOPS.find((s) => s.id === id)?.u ?? 0;

/** The names under the lowest map. The two routers in the middle share one. */
export const NAMES = [
  ...STOPS.filter((s) => s.name !== '').map((s) => ({ name: s.name, u: s.u, stops: [s.id] as string[] })),
  { name: 'Internet', u: (uOf('net1') + uOf('net2')) / 2, stops: ['net1', 'net2'] },
].sort((a, b) => a.u - b.u);

export interface Spot {
  x: number;
  y: number;
}

export const spot = (p: Projection, u: number, v: number, level: number, lift = 0): Spot => ({
  x: round(p.x0 + u * p.ux + v * p.vx),
  y: round(p.y0 + u * p.uy + v * p.vy - (LOWEST - level) * p.gap - lift * p.slab),
});

/** Lays a flat drawing on a map. */
export const lay = (p: Projection, level: number): string => {
  const { x, y } = spot(p, 0, 0, level);
  return `matrix(${round(p.ux * 1e3) / 1e3} ${round(p.uy * 1e3) / 1e3} ${round(p.vx * 1e3) / 1e3} ${round(p.vy * 1e3) / 1e3} ${x} ${y})`;
};

/** The part of a pillar between two maps: it shows how high a device reads. */
export const pillar = (p: Projection, u: number, below: number): string => {
  const a = spot(p, u, PATH_V, below);
  const b = spot(p, u, PATH_V, below - 1);
  return `M${a.x} ${a.y}L${b.x} ${b.y}`;
};

/** Under its place on the lowest map, just in front of the near edge. */
export const nameSpot = (p: Projection, u: number): Spot => {
  const { x } = spot(p, u, PATH_V, LOWEST);
  return { x, y: round(p.y0 + ((x - p.x0) / p.ux) * p.uy) };
};

/* ---------------------------------------------------------------- the story */

export interface Frame {
  level: number;
  u: number;
  /** The load balancer ends TLS, so the last leg has no TLS header. */
  tls: boolean;
  answered: boolean;
  alpha: number;
  says: string;
  /** The device that has the packet, if it is not on its way. */
  at: string | undefined;
}

interface Beat extends Omit<Frame, 'alpha'> {
  ms: number;
  toLevel: number;
  toU: number;
}

/** What the drawing shows before anything moves, and what the text under it says then. */
export const STILL_TEXT = 'A request gains a header on every map, crosses the network, and loses them all again at the server.';

function story(): Beat[] {
  const beats: Beat[] = [];
  let level = 0;
  let u = uOf('laptop');
  let tls = true;
  let answered = false;
  let says = '';
  let at: string | undefined = 'laptop';
  const add = (ms: number, toLevel = level, toU = u): void => {
    beats.push({ ms, level, toLevel, u, toU, tls, answered, says, at: toU === u ? at : undefined });
    level = toLevel;
    u = toU;
  };
  const say = (text: string): void => void (says = text);
  const go = (id: StopId, ms = 750): void => {
    add(ms, level, uOf(id));
    at = id;
  };
  const climb = (to: number, ms: number): void => {
    while (level !== to) add(ms, level + Math.sign(to - level));
  };

  say('The browser writes a request.');
  add(1300);
  for (const text of ['TLS encrypts it.', 'TCP adds the ports of the two programs.', 'IP adds the addresses of the two machines.', 'Ethernet names the next device on the way.']) {
    say(text);
    climb(level + 1, 620);
    add(1200);
  }
  say('The switch reads the lowest header and passes the packet on.');
  go('switch');
  add(1700);
  say('The router opens the frame, reads the address and writes a new frame.');
  go('router');
  climb(3, 480);
  add(1250);
  climb(4, 480);
  say('Every router on the way does the same.');
  for (const id of ['net1', 'net2'] as const) {
    go(id, 650);
    climb(3, 380);
    add(250);
    climb(4, 380);
  }
  say('This load balancer opens every layer and reads the request.');
  go('balancer');
  climb(0, 420);
  add(1000);
  tls = false;
  say('It sends the request on in a new packet, here without TLS.');
  climb(4, 420);
  add(1000);
  say('The server takes off every header.');
  go('server');
  climb(0, 420);
  add(700);
  answered = true;
  say('It answers, and the answer goes back the same way.');
  add(2500);
  return beats;
}

export const BEATS = story();
export const STORY_MS = BEATS.reduce((sum, b) => sum + b.ms, 0);
const FADE_MS = 350;

/** The whole drawing at one moment. Time runs in a circle. */
export function frameAt(ms: number): Frame {
  const time = ((ms % STORY_MS) + STORY_MS) % STORY_MS;
  let start = 0;
  for (const beat of BEATS) {
    if (time < start + beat.ms) {
      const t = ease((time - start) / beat.ms);
      return {
        level: lerp(beat.level, beat.toLevel, t),
        u: lerp(beat.u, beat.toU, t),
        tls: beat.tls,
        answered: beat.answered,
        says: beat.says,
        at: beat.at,
        alpha: clamp(Math.min(time, STORY_MS - time) / FADE_MS),
      };
    }
    start += beat.ms;
  }
  throw new Error('No beat at this time');
}

export interface Slab {
  layer: LayerId;
  level: number;
  /** How many headers lie under it. */
  lift: number;
  alpha: number;
}

/**
 * Where each header is. A header waits on its own map until the packet lands on it.
 * On the way up it stays behind there.
 */
export function slabsOf({ level, tls, alpha }: Pick<Frame, 'level' | 'tls' | 'alpha'>): Slab[] {
  const on = Math.floor(level);
  const t = level - on;
  const has = (i: number): boolean => i <= LOWEST && (tls || LAYER_IDS[i] !== 'tls');
  const under = (i: number, lowest: number): number => {
    let count = 0;
    for (let j = i + 1; j <= lowest; j += 1) if (has(j)) count += 1;
    return count;
  };
  return LAYER_IDS.flatMap((layer, i): Slab[] => {
    if (!has(i)) return [];
    if (i <= on) return [{ layer, level, lift: lerp(under(i, on), under(i, on + 1), t), alpha }];
    const waiting = i === on + 1 ? clamp((t - 0.45) / 0.4) * alpha : 0;
    return waiting > 0 ? [{ layer, level: i, lift: 0, alpha: waiting }] : [];
  });
}

/** Without movement, the drawing shows the packet at all these moments at once. */
export const STILLS: Pick<Frame, 'level' | 'u' | 'tls' | 'answered'>[] = [
  ...LAYER_IDS.map((_, level) => ({ level, u: uOf('laptop'), tls: true, answered: false })),
  { level: 3, u: uOf('router'), tls: true, answered: false },
  { level: 0, u: uOf('balancer'), tls: false, answered: false },
  { level: 4, u: uOf('balancer'), tls: false, answered: false },
  { level: 0, u: uOf('server'), tls: false, answered: true },
];

/** The group a packet is drawn in, so that the maps above cover it. */
export const slotOf = (level: number): number => Math.max(0, Math.ceil(level - 1e-6));

/* ------------------------------------------------------------- one header */

export const SLAB = { w: 74, d: 50 };

/** The three sides of a header that can be seen, around the middle of its base. */
export function faces(p: Projection): { top: string; front: string; side: string } {
  const at = (u: number, v: number, z: number): string => `${round(u * p.ux + v * p.vx)} ${round(u * p.uy + v * p.vy - z * p.slab)}`;
  const u = SLAB.w / 2;
  const v = SLAB.d / 2;
  return {
    top: `M${at(-u, -v, 1)}L${at(u, -v, 1)}L${at(u, v, 1)}L${at(-u, v, 1)}Z`,
    front: `M${at(-u, -v, 0)}L${at(u, -v, 0)}L${at(u, -v, 1)}L${at(-u, -v, 1)}Z`,
    side: `M${at(u, -v, 0)}L${at(u, v, 0)}L${at(u, v, 1)}L${at(u, -v, 1)}Z`,
  };
}

/* --------------------------------------------------------- other traffic */

/** Dots on the maps of layers 2 and 3: packets of other people. Ends are (u, v). */
export const TRAFFIC: { level: number; ms: number; path: [number, number][] }[] = [
  { level: 3, ms: 5200, path: [[236, PATH_V], [282, 184], [372, 204], [462, 176], [502, PATH_V]] },
  { level: 3, ms: 6100, path: [[502, PATH_V], [444, 28], [348, 22], [326, PATH_V], [236, PATH_V]] },
  { level: 3, ms: 4300, path: [[372, 204], [412, PATH_V], [444, 28]] },
  { level: 4, ms: 3400, path: [[104, 196], [142, PATH_V], [172, 20]] },
];

export function alongPath(path: [number, number][], t: number): [number, number] {
  const lengths = path.slice(1).map(([u, v], i) => Math.hypot(u - (path[i]?.[0] ?? 0), v - (path[i]?.[1] ?? 0)));
  let left = clamp(t) * lengths.reduce((a, b) => a + b, 0);
  for (const [i, length] of lengths.entries()) {
    const a = path[i];
    const b = path[i + 1];
    if (a && b && (left <= length || i === lengths.length - 1)) {
      const s = clamp(left / length);
      return [round(lerp(a[0], b[0], s)), round(lerp(a[1], b[1], s))];
    }
    left -= length;
  }
  return path[0] ?? [0, 0];
}
