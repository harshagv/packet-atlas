import type { Scene } from '../engine/types';
import { A1 } from './A1-web-request';
import { A9 } from './A9-dns-resolution';

/** Every finished scene. Add yours here and the tests will pick it up. */
export const SCENES: Record<string, Scene> = { A1, A9 };
