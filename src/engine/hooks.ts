import { useEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { ease } from './motion';
import type { LayoutName } from './types';

/** Stage width in CSS pixels at which the wide layout takes over. Matches engine.css. */
export const WIDE_FROM = 840;

/** Time to move between two steps at normal speed. */
export const MOVE_MS = 1100;

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const read = (): void => setReduced(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);
  return reduced;
}

export function useLayout(ref: RefObject<HTMLElement | null>): LayoutName {
  const [layout, setLayout] = useState<LayoutName>('wide');
  useEffect(() => {
    if (!ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setLayout(entry.contentRect.width >= WIDE_FROM ? 'wide' : 'narrow');
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return layout;
}

/**
 * Follows `index` as a position that can sit between two steps. Neighbouring steps
 * glide. Anything further, a new track, or reduced motion lands at once.
 */
export function usePosition(index: number, key: string, speed: number, still: boolean): number {
  const [position, setPosition] = useState(index);
  const live = useRef({ position: index, key });

  useEffect(() => {
    const start = live.current.position;
    const sameTrack = live.current.key === key;
    live.current.key = key;
    const land = (value: number): void => {
      live.current.position = value;
      setPosition(value);
    };
    if (still || !sameTrack || Math.abs(index - start) > 1.001) {
      land(index);
      return undefined;
    }
    const length = (Math.abs(index - start) * MOVE_MS) / speed;
    if (length < 1) return undefined;
    let frame = 0;
    let began: number | null = null;
    const tick = (now: number): void => {
      began ??= now;
      const u = Math.min(1, (now - began) / length);
      land(u === 1 ? index : start + (index - start) * ease(u));
      if (u < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, key, speed, still]);

  return position;
}
