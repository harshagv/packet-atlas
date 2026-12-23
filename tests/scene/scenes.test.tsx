import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { describeStep } from '~/engine/describe';
import { parseStepHash, stepHash } from '~/engine/links';
import Player from '~/engine/Player';
import { Stage } from '~/engine/stages/Stage';
import { sampleAt, stateAt } from '~/engine/state';
import type { Track } from '~/engine/types';
import { validateScene } from '~/engine/validate';
import { SCENES } from '~/scenes';

/** A copy with nothing cached, so a state cannot be right by accident. */
const fresh = (track: Track): Track => structuredClone(track);

describe.each(Object.entries(SCENES))('scene %s', (key, scene) => {
  it('is well formed', () => {
    expect(scene.id).toBe(key);
    expect(validateScene(scene)).toEqual([]);
  });

  it('renders the player', () => {
    const html = renderToString(h(Player, { scene }));
    // Only A4 has nothing to break. The brief says so.
    expect(html.includes('Break it')).toBe(key !== 'A4');
    expect(html).not.toMatch(/NaN|undefined|\[object/);
    // The content security policy blocks inline styles.
    expect(html).not.toMatch(/\sstyle=/);
  });

  const cases = scene.views.flatMap((view) => view.tracks.map((track) => ({ name: `${view.id}/${track.id}`, view, track })));

  describe.each(cases)('$name', ({ view, track }) => {
    it('has a title and a caption on every step', () => {
      for (const step of track.steps) {
        expect(step.title.trim(), step.id).not.toBe('');
        expect(step.caption.trim(), step.id).not.toBe('');
      }
    });

    it('draws every step and the moves between them, in both layouts', () => {
      const pictures = new Set<string>();
      for (let i = 0; i < track.steps.length; i += 1) {
        for (const layout of ['wide', 'narrow'] as const) {
          for (const position of [i, i + 0.5].filter((p) => p <= track.steps.length - 1)) {
            const html = renderToString(
              h(Stage, { view, track, sample: sampleAt(track, position), layout, uid: 'test', label: 'test' }),
            );
            expect(html, `${layout} at ${position}`).toContain('<svg');
            expect(html, `${layout} at ${position}`).not.toMatch(/NaN|undefined|Infinity|\[object/);
            if (layout === 'wide' && position === i) pictures.add(html);
          }
        }
      }
      expect(pictures.size, 'steps that look different').toBeGreaterThan(track.steps.length / 2);
    });

    it('gives the same state in any direction', () => {
      const forward = track.steps.map((_, i) => structuredClone(stateAt(track, i)));
      const back = fresh(track);
      for (let i = track.steps.length - 1; i >= 0; i -= 1) expect(stateAt(back, i)).toEqual(forward[i]);
      for (let i = 0; i < track.steps.length; i += 1) {
        expect(stateAt(fresh(track), i), 'jumping straight there').toEqual(forward[i]);
        expect(sampleAt(track, i).to, 'arriving by scrubber').toEqual(forward[i]);
      }
    });

    it('has a working link and a text version for every step', () => {
      track.steps.forEach((step, index) => {
        const cursor = { view: view.id, track: track.id, index };
        expect(parseStepHash(scene, `#${stepHash(scene, cursor)}`)).toEqual(cursor);
        expect(describeStep(view, track, index), step.id).not.toMatch(/undefined|\[object|NaN/);
      });
    });
  });
});
