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
import { A11 } from './A11-certificate-chain';
import { A12 } from './A12-tls-handshake';
import { A13 } from './A13-ssh-login';
import { A14 } from './A14-load-balancing';
import { A15 } from './A15-cdn';
import { A16 } from './A16-nat';
import { A17 } from './A17-cors';
import { A18 } from './A18-firewalls';
import { A19 } from './A19-ddos';
import { A20 } from './A20-vpn';
import { A21 } from './A21-zero-trust';
import { A22 } from './A22-email';
import { A23 } from './A23-namespaces';
import { A24 } from './A24-pods';
import { A25 } from './A25-services';

/** Every finished scene. Add yours here and the tests will pick it up. */
export const SCENES: Record<string, Scene> = { A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11, A12, A13, A14, A15, A16, A17, A18, A19, A20, A21, A22, A23, A24, A25 };
