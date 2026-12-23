import type { LayerId } from './types';

export interface LayerInfo {
  id: LayerId;
  code: string;
  name: string;
  carries: string;
}

/**
 * TLS sits between TCP and the application. OSI has no tidy number for it, so it
 * is called TLS rather than "layer 6".
 */
export const LAYERS: Record<LayerId, LayerInfo> = {
  l7: { id: 'l7', code: 'L7', name: 'Application', carries: 'HTTP, DNS' },
  tls: { id: 'tls', code: 'TLS', name: 'Encryption', carries: 'TLS records' },
  l4: { id: 'l4', code: 'L4', name: 'Transport', carries: 'TCP, UDP' },
  l3: { id: 'l3', code: 'L3', name: 'Network', carries: 'IP' },
  l2: { id: 'l2', code: 'L2', name: 'Link', carries: 'Ethernet' },
};
