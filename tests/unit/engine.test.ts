import { describe, expect, it } from 'vitest';
import { describeStep } from '~/engine/describe';
import { amount, servedShare } from '~/engine/stages/GaugesStage';
import { phasesOf, seconds, ticksFor } from '~/engine/stages/WaterfallStage';
import { sizeOf } from '~/engine/stages/WrapStage';
import { applyPatch, changedFields, sampleAt, stateAt } from '~/engine/state';
import type { GaugesStage, PacketState, Scene, SceneState, Track } from '~/engine/types';
import { validateScene } from '~/engine/validate';
import { A9 } from '~/scenes/A9-dns-resolution';
import { A19 } from '~/scenes/A19-ddos';
import { A23 } from '~/scenes/A23-namespaces';
import { A26 } from '~/scenes/A26-waterfall';

describe('applyPatch', () => {
  // Examples from RFC 7396, appendix A.
  it.each([
    [{ a: 'b' }, { a: 'c' }, { a: 'c' }],
    [{ a: 'b' }, { b: 'c' }, { a: 'b', b: 'c' }],
    [{ a: 'b' }, { a: null }, {}],
    [{ a: 'b', b: 'c' }, { a: null }, { b: 'c' }],
    [{ a: ['b'] }, { a: 'c' }, { a: 'c' }],
    [{ a: 'c' }, { a: ['b'] }, { a: ['b'] }],
    [{ a: { b: 'c' } }, { a: { b: 'd', c: null } }, { a: { b: 'd' } }],
    [{}, { a: { bb: { ccc: null } } }, { a: { bb: {} } }],
  ])('%j + %j', (target, patch, result) => {
    expect(applyPatch<unknown>(target, patch as never)).toEqual(result);
  });

  it('leaves the original alone', () => {
    const before = { a: { b: 1 } };
    applyPatch(before, { a: { b: 2 } });
    expect(before).toEqual({ a: { b: 1 } });
  });
});

const track: Track = {
  id: 't',
  label: 'T',
  steps: [
    { id: 'one', title: 'One', caption: 'One.', set: { clock: 1 } },
    { id: 'two', title: 'Two', caption: 'Two.', set: { clock: 2 } },
    { id: 'three', title: 'Three', caption: 'Three.' },
  ],
};

describe('stateAt and sampleAt', () => {
  it('stays inside the track', () => {
    expect(stateAt(track, -5)).toEqual(stateAt(track, 0));
    expect(stateAt(track, 99)).toEqual(stateAt(track, 2));
    expect(sampleAt(track, 99).index).toBe(2);
  });

  it('reports how far a move has come', () => {
    const half = sampleAt(track, 0.5);
    expect(half.index).toBe(1);
    expect(half.t).toBe(0.5);
    expect(half.from.clock).toBe(1);
    expect(half.to.clock).toBe(2);
  });
});

describe('changedFields', () => {
  it('names what changed, and the old value', () => {
    expect(changedFields({ TTL: '64', Source: 'a' }, { TTL: '63', Source: 'a', New: 'x' })).toEqual({ TTL: '64', New: null });
  });
});

describe('gauges', () => {
  const stage = A19.views[0].stage as GaugesStage;
  const [link, table, workers] = stage.gauges.map((g) => g.id) as [string, string, string];
  const [first, second, third] = stage.gauges.map((g) => g.limit) as [number, number, number];
  const share = (...attack: [number, number, number]): number =>
    servedShare(stage, {
      ...stateAt(A19.views[0].tracks[0], 0),
      loads: { [link]: { users: 0, attack: attack[0] }, [table]: { users: 0, attack: attack[1] }, [workers]: { users: 0, attack: attack[2] } },
    });

  it('serves everybody while nothing is full', () => {
    expect(share(first, second, third)).toBe(1);
  });

  it('lets the fullest gauge decide', () => {
    expect(share(first * 2, second, 0)).toBe(0.5);
    expect(share(first * 2, second * 4, 0)).toBe(0.25);
  });

  it('writes large numbers with commas', () => {
    expect([0, 90, 2.34, 8000, 908000, 1234567].map(amount)).toEqual(['0', '90', '2.3', '8,000', '908,000', '1,234,567']);
  });
});

describe('wrapped packets', () => {
  const view = A23.views[1];
  const track = view?.tracks[0];
  const packet = (step: number): PacketState => Object.values(track ? stateAt(track, step).packets : {})[0] as PacketState;

  it('counts the wrapper, but not an Ethernet header on the outside', () => {
    expect(sizeOf(packet(0))).toBe(1450);
    expect(sizeOf(packet(1))).toBe(1500);
  });

  it('are described with their wrapper first', () => {
    const text = view && track ? describeStep(view, track, 1) : '';
    expect(text.indexOf('VXLAN')).toBeGreaterThan(0);
    expect(text.indexOf('VXLAN')).toBeLessThan(text.indexOf('TCP'));
    expect(text).toContain('1500 bytes');
  });
});

describe('the waterfall', () => {
  const view = A26.views[0];
  if (view?.stage.kind !== 'waterfall') throw new Error('A26 has changed');
  const { stage } = view;
  const [track] = view.tracks;
  const at = (...times: [string, number, number?][]): SceneState => ({
    ...stateAt(track, 0),
    timers: Object.fromEntries(times.map(([id, end, trip]) => [id, trip === undefined ? { at: end } : { at: end, trip }])),
  });

  it('begins each step where the one before it ended', () => {
    expect(phasesOf(stage, at(['dns', 20, 12], ['tcp', 32], ['tls', 50])).map((p) => [p.id, p.from, p.to, p.trip])).toEqual([
      ['dns', 0, 20, 12],
      ['tcp', 20, 32, 0],
      ['tls', 32, 50, 0],
    ]);
  });

  it('has round numbers on the axis and seven at most', () => {
    expect(ticksFor(125)).toEqual([0, 25, 50, 75, 100, 125]);
    expect(ticksFor(954)).toEqual([0, 200, 400, 600, 800]);
    for (const max of [3, 47, 124, 1982, 5139, 60_000]) expect(ticksFor(max).length).toBeLessThanOrEqual(7);
  });

  it('writes times the way curl does', () => {
    expect(seconds(13)).toBe('0.013');
    expect(seconds(5022)).toBe('5.022');
  });

  it('finds gaps, wrong order, unknown timers and round trips that are too long', () => {
    const problems = (timers: SceneState['timers']): string => validateScene({
      ...A26,
      views: [{ ...view, tracks: [{ ...track, steps: track.steps.map((s, i) => ({ ...s, set: i === 0 ? { ...s.set, timers } : {} })) }] }],
    }).join('\n');
    expect(problems({ dns: { at: 10 }, tls: { at: 20 } })).toContain('a step of the waterfall is missing');
    expect(problems({ dns: { at: 10 }, tcp: { at: 5 } })).toContain('ends before it begins');
    expect(problems({ dns: { at: 10, trip: 12 } })).toContain('longer than the step');
    expect(problems({ smtp: { at: 10 } })).toContain('unknown timer "smtp"');
  });
});

describe('validateScene', () => {
  const broken = (change: (scene: Scene) => void, scene: Scene = A9): string[] => {
    const copy = structuredClone(scene);
    change(copy);
    return validateScene(copy);
  };

  it('notices a packet in a place that does not exist', () => {
    expect(
      broken((s) => {
        const packet = s.views[0].tracks[0].steps[2]?.set?.packets?.['stub'];
        if (packet) packet.at = 'nowhere';
      }),
    ).not.toEqual([]);
  });

  it('notices two steps with one id', () => {
    expect(
      broken((s) => {
        const [first, second] = s.views[0].tracks[0].steps;
        if (first && second) second.id = first.id;
      }),
    ).not.toEqual([]);
  });

  it('notices two broken cases with one name', () => {
    expect(
      broken((s) => {
        for (const view of s.views) for (const track of view.tracks) track.label = 'Same';
      }, A23).join(),
    ).toContain('two cases called "Same"');
  });

  it('notices a gauge without a load', () => {
    expect(
      broken((s) => {
        const set = s.views[0].tracks[0].steps[0]?.set;
        if (set?.loads) set.loads = Object.fromEntries(Object.entries(set.loads).slice(1));
      }, A19).join(),
    ).toContain('has no load');
  });

  it('notices a header without a size, and a packet at an unknown stop', () => {
    const problems = broken((s) => {
      const packet = s.views[1]?.tracks[0].steps[0]?.set?.packets?.['v'];
      if (packet) packet.at = 'nowhere';
      if (packet?.headers?.l4) delete packet.headers.l4.bytes;
    }, A23).join();
    expect(problems).toContain('unknown stop');
    expect(problems).toContain('has no size');
  });
});
