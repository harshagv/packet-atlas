import type { Patch, SceneState, Step, Track } from './types';

const EMPTY: SceneState = {
  clock: 0,
  actors: {},
  links: {},
  packets: {},
  tables: {},
  messages: {},
  spans: {},
  marks: {},
  block: {},
  routes: {},
  curves: {},
  flags: {},
  chunks: {},
  loads: {},
  timers: {},
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Applies a JSON Merge Patch (RFC 7396) and returns a new value. */
export function applyPatch<T>(target: T, patch: Patch<T> | undefined): T {
  if (patch === undefined) return target;
  if (!isObject(patch)) return patch as T;
  const next = new Map<string, unknown>(isObject(target) ? Object.entries(target) : []);
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null) next.delete(key);
    else next.set(key, applyPatch(next.get(key), value as Patch<unknown>));
  }
  return Object.fromEntries(next) as T;
}

const clampIndex = (track: Track, n: number): number =>
  Math.max(0, Math.min(track.steps.length - 1, n));

const cache = new WeakMap<Track, SceneState[]>();

/** The state at step `n`. Depends on nothing but the track and `n`. */
export function stateAt(track: Track, n: number): SceneState {
  let states = cache.get(track);
  if (!states) {
    states = [];
    cache.set(track, states);
  }
  const last = clampIndex(track, n);
  for (let i = states.length; i <= last; i += 1) {
    states[i] = applyPatch<SceneState>(states[i - 1] ?? EMPTY, track.steps[i]?.set);
  }
  return states[last] ?? EMPTY;
}

export interface Sample {
  /** Step being shown or moved into. */
  index: number;
  step: Step;
  from: SceneState;
  to: SceneState;
  /** 0 when the move into this step starts, 1 when it is complete. */
  t: number;
}

/**
 * The picture at any point between two steps. At a whole number the step is
 * complete. This is what lets a scroll position or a scrubber drive a scene.
 */
export function sampleAt(track: Track, position: number): Sample {
  const p = Math.max(0, Math.min(track.steps.length - 1, position));
  const index = Math.ceil(p);
  const step = track.steps[index];
  if (!step) throw new Error(`Track "${track.id}" has no steps`);
  return {
    index,
    step,
    from: stateAt(track, Math.max(0, index - 1)),
    to: stateAt(track, index),
    t: index === 0 ? 1 : p - (index - 1),
  };
}

/** Names of the header fields that changed between two states of one header. */
export function changedFields(
  before: Record<string, string> | undefined,
  after: Record<string, string>,
): Record<string, string | null> {
  const changed: Record<string, string | null> = {};
  if (!before) return changed;
  for (const [name, value] of Object.entries(after)) {
    const old = before[name];
    if (old !== value) changed[name] = old ?? null;
  }
  return changed;
}
