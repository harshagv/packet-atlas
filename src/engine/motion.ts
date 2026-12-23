import type { Point } from './types';

export const clamp = (value: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, value));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const mix = (a: Point, b: Point, t: number): Point => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
});

export const ease = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Progress of item `i` of `count` when they move one after another within 0..1. */
export function stagger(t: number, i: number, count: number): number {
  if (count <= 1) return clamp(t);
  const overlap = 0.35;
  const length = 1 / (count - (count - 1) * overlap);
  return clamp((t - i * length * (1 - overlap)) / length);
}

/**
 * Turns the distance scrolled between two captions into progress through a move.
 * It rests at both ends, so a caption can be read while its picture is still.
 */
export function plateau(t: number, rest = 0.22): number {
  return ease(clamp((t - rest) / (1 - 2 * rest)));
}

/** How long a caption stays up during playback, from its length. */
export const readingTime = (text: string): number =>
  Math.max(2400, text.trim().split(/\s+/).length * 290);

export const round = (n: number): number => Math.round(n * 100) / 100;
