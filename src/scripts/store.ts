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

export function loadDone(): Set<string> {
  try {
    const value: unknown = JSON.parse(load('done') ?? '[]');
    return new Set(Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

export const saveDone = (done: Set<string>): void => save('done', JSON.stringify([...done]));
