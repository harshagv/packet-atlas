import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHECKS, FAULTS, FIRST_FAULT } from '../../src/data/faults';
import { LESSONS, PARTS, STOP_NAMES } from '../../src/data/lessons';
import { LAYER_IDS, type LayersStage } from '../../src/engine/types';
import { alongPath, BEATS, frameAt, LOWEST, NARROW, PATH_V, slabsOf, slotOf, spot, STOPS, STORY_MS, WIDE } from '../../src/lib/atlas';
import { A1 } from '../../src/scenes/A1-web-request';

const layersAt = (level: number, tls = true): string[] => slabsOf({ level, tls, alpha: 1 }).map((s) => s.layer);
const every = (step: number): number[] => Array.from({ length: Math.floor(STORY_MS / step) }, (_, i) => i * step);

describe('the five maps', () => {
  it('a packet has one header more on every map', () => {
    LAYER_IDS.forEach((_, level) => expect(layersAt(level)).toEqual(LAYER_IDS.slice(0, level + 1)));
  });

  it('stacks the headers in the order of the layers, with none missing', () => {
    expect(slabsOf({ level: LOWEST, tls: true, alpha: 1 }).map((s) => s.lift)).toEqual([4, 3, 2, 1, 0]);
    expect(slabsOf({ level: LOWEST, tls: false, alpha: 1 }).map((s) => s.lift)).toEqual([3, 2, 1, 0]);
  });

  it('has no TLS after the load balancer, as in A1', () => {
    expect(layersAt(LOWEST, false)).not.toContain('tls');
    const balancer = STOPS.find((s) => s.id === 'balancer')?.u ?? 0;
    for (const ms of every(50)) {
      const f = frameAt(ms);
      if (f.u > balancer + 1) expect(f.tls).toBe(false);
      if (f.u < balancer - 1) expect(f.tls).toBe(true);
    }
  });

  it('lets every device read as high as it does in A1', () => {
    const actors = (A1.views[0].stage as LayersStage).actors;
    const highest = (id: string): number => Math.min(...(actors.find((a) => a.id === id)?.reads ?? []).map((l) => LAYER_IDS.indexOf(l)));
    const same: Record<string, string> = { laptop: 'browser', net1: 'internet', net2: 'internet' };
    for (const stop of STOPS) {
      expect(stop.reads, stop.id).toBe(highest(same[stop.id] ?? stop.id));
      const reached = every(40).map(frameAt).filter((f) => Math.abs(f.u - stop.u) < 0.5).map((f) => f.level);
      expect(Math.min(...reached), stop.id).toBeCloseTo(stop.reads, 1);
    }
  });

  it('moves without jumps, and starts again from an empty picture', () => {
    let before = frameAt(0);
    for (const ms of every(16).slice(1)) {
      const now = frameAt(ms);
      for (const slab of slabsOf(now)) {
        const last = slabsOf(before).find((s) => s.layer === slab.layer);
        if (!last || last.alpha < 0.05 || slab.alpha < 0.05) continue;
        const a = spot(WIDE, before.u, PATH_V, last.level, last.lift);
        const b = spot(WIDE, now.u, PATH_V, slab.level, slab.lift);
        expect(Math.hypot(b.x - a.x, b.y - a.y), `${slab.layer} at ${ms} ms`).toBeLessThan(16);
      }
      before = now;
    }
    expect(frameAt(0).alpha).toBe(0);
    expect(frameAt(STORY_MS + 500)).toEqual(frameAt(500));
  });

  it('says something at every moment, for long enough to read', () => {
    const time = new Map<string, number>();
    for (const beat of BEATS) time.set(beat.says, (time.get(beat.says) ?? 0) + beat.ms);
    for (const [text, ms] of time) expect(ms, text).toBeGreaterThanOrEqual(Math.max(1200, text.split(' ').length * 220));
  });

  it('is drawn between the right maps', () => {
    expect([0, 0.3, 1, 3.99, 4].map(slotOf)).toEqual([0, 1, 1, 4, 4]);
    expect(alongPath([[0, 0], [10, 0], [10, 10]], 0.75)).toEqual([10, 5]);
  });

  it('fits in its frame', () => {
    for (const p of [WIDE, NARROW]) {
      const corners = [0, LOWEST].flatMap((level) => [[0, 0], [640, 0], [0, 240], [640, 240]].map(([u = 0, v = 0]) => spot(p, u, v, level)));
      for (const { x, y } of corners) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(p.width);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(p.height);
      }
    }
  });

  it('has the names of the layers on the edges of their maps', () => {
    const css = readFileSync(new URL('../../src/styles/home.css', import.meta.url), 'utf8');
    LAYER_IDS.forEach((_, level) => {
      const top = Number(new RegExp(`li:nth-child\\(${level + 1}\\) \\{ top: ([\\d.]+)%`).exec(css)?.[1]);
      expect(top).toBeCloseTo((spot(WIDE, 0, 0, level).y / WIDE.height) * 100, 1);
    });
  });
});

describe('the home and contents pages', () => {
  it('put every lesson in one part, and give it a short name', () => {
    expect(PARTS.flatMap((p) => LESSONS.filter((l) => l.number >= p.from && l.number <= p.to).map((l) => l.number))).toEqual(LESSONS.map((l) => l.number));
    expect(STOP_NAMES).toHaveLength(LESSONS.length);
  });

  it('show one fault for every check, and link to real lessons', () => {
    expect(FAULTS.flatMap((f) => f.stops ?? [])).toEqual(CHECKS.map((_, i) => i));
    for (const f of FAULTS) expect(LESSONS.map((l) => l.slug)).toContain(f.lesson);
    expect(FAULTS.map((f) => f.id)).toContain(FIRST_FAULT);
  });
});
