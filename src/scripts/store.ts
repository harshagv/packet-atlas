import { STORAGE } from '../data/site';

/** Local storage that never throws. The site has to work when it is blocked. */
export function load(key: string): string | null {
  try {
    return localStorage.getItem(`${STORAGE}:${key}`);
  } catch {
    return null;
  }
}

export function save(key: string, value: string): void {
  try {
    localStorage.setItem(`${STORAGE}:${key}`, value);
  } catch {
    // Nothing to do. The choice lasts until the page closes.
  }
}

/** What the reader has finished: `done` for lessons, `solved` for cases. */
export function loadMarks(key: 'done' | 'solved'): Set<string> {
  try {
    const value: unknown = JSON.parse(load(key) ?? '[]');
    return new Set(Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

export const saveMarks = (key: 'done' | 'solved', marks: Set<string>): void => save(key, JSON.stringify([...marks]));
