import type { HeaderState } from '../engine/types';

/* Small helpers that several scenes need. A scene file still holds its whole story. */

/** One value for the wide drawing and one for the narrow drawing. */
export const both = <T>(wide: T, narrow: T): { wide: T; narrow: T } => ({ wide, narrow });

export const header = (name: string, short: string, fields: Record<string, string>): HeaderState => ({ name, short, fields });

/** MAC addresses from the block set aside for documentation (RFC 9542). */
export const mac = (last: string): string => `00:00:5e:00:53:${last}`;

export const BROADCAST = 'ff:ff:ff:ff:ff:ff';

export const ethernet = (from: string, to: string, more: Record<string, string> = { Type: 'IPv4' }): HeaderState =>
  header('Ethernet', 'ETH', { Destination: to, Source: from, ...more });

export const ipv4 = (from: string, to: string, more: Record<string, string> = {}): HeaderState =>
  header('IPv4', 'IP', { Source: from, Destination: to, ...more });
