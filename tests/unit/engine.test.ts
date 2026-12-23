import { describe, expect, it } from 'vitest';
import { applyPatch, changedFields, sampleAt, stateAt } from '~/engine/state';
import type { Scene, Track } from '~/engine/types';
import { validateScene } from '~/engine/validate';
import { A9 } from '~/scenes/A9-dns-resolution';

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

describe('validateScene', () => {
  const broken = (change: (scene: Scene) => void): string[] => {
    const copy = structuredClone(A9);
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
});
