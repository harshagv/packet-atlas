import type { Scene } from '../engine/types';
import { A1 } from './A1-web-request';
import { A2 } from './A2-switch-learning';
import { A3 } from './A3-vlans';
import { A4 } from './A4-cidr';
import { A5 } from './A5-routing';
import { A6 } from './A6-tcp';
import { A7 } from './A7-congestion';
import { A8 } from './A8-head-of-line';
import { A9 } from './A9-dns-resolution';
import { A10 } from './A10-dns-poisoning';

/** Every finished scene. Add yours here and the tests will pick it up. */
export const SCENES: Record<string, Scene> = { A1, A2, A3, A4, A5, A6, A7, A8, A9, A10 };
