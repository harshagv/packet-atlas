import { LAYERS } from './layers';
import { stateAt } from './state';
import { LAYER_IDS, type Headers, type SceneState, type Track, type View } from './types';

/** Headers from the outside in, the way they travel on the wire. */
function describeHeaders(headers: Headers): string {
  const parts: string[] = [];
  for (const id of [...LAYER_IDS].reverse()) {
    const header = headers[id];
    if (!header) continue;
    if (header.absent) parts.push(`no ${LAYERS[id].code}`);
    else if (header.sealed) parts.push(`${header.name} (encrypted)`);
    else parts.push(header.tag ?? header.line ? `${header.name} (${header.tag ?? header.line})` : header.name);
  }
  return parts.join(', ');
}

const rowText = (cells: string[], expires: number | undefined, clock: number): string =>
  cells.filter(Boolean).join(' ') +
  (expires === undefined ? '' : `, ${Math.max(0, Math.round(expires - clock))} s left`);

/**
 * What the picture adds to the caption, in words. Used by the text version of a
 * scene and as the accessible name of the drawing.
 */
export function describeStep(view: View, track: Track, index: number): string {
  const state: SceneState = stateAt(track, index);
  const before = index > 0 ? stateAt(track, index - 1) : undefined;
  const out: string[] = [];

  if (view.stage.kind === 'layers') {
    const names = new Map(view.stage.actors.map((a) => [a.id, a.name]));
    for (const packet of Object.values(state.packets)) {
      out.push(`${packet.name} at: ${names.get(packet.at) ?? packet.at}. Headers from the outside in: ${describeHeaders(packet.headers)}.`);
    }
  }

  if (view.stage.kind === 'map') {
    for (const [id, packet] of Object.entries(state.packets)) {
      if (before?.packets[id]?.at === packet.at) continue;
      out.push(packet.status === 'lost' ? `${packet.name}: lost.` : `On the move: ${packet.name}.`);
    }
    for (const table of view.stage.tables ?? []) {
      const rows = Object.values(state.tables[table.id]?.rows ?? {});
      if (rows.length === 0) continue;
      out.push(`${table.title}: ${rows.map((r) => rowText(r.cells, r.expires, state.clock)).join('; ')}.`);
    }
  }

  if (view.stage.kind === 'sequence') {
    const lanes = new Map(view.stage.lanes.map((l) => [l.id, l.name]));
    for (const [id, message] of Object.entries(state.messages)) {
      if (before?.messages[id]) continue;
      const route = `${lanes.get(message.from) ?? ''} to ${lanes.get(message.to) ?? ''}`;
      out.push(`${message.label}: ${route}${message.lost ? ', never arrives' : ''}.`);
    }
    for (const [id, span] of Object.entries(state.spans)) {
      if (before?.spans[id] || !span.value) continue;
      out.push(`${span.label}: ${span.value}.`);
    }
  }

  return out.join(' ');
}

/** Drops the backticks that mark code in captions. */
export const plain = (caption: string): string => caption.replaceAll('`', '');
