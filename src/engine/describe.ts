import { formatAddress, blockOf, parseCidr } from '../lib/cidr';
import { LAYERS } from './layers';
import { stateAt } from './state';
import { blockFacts, verdict } from './stages/BitsStage';
import { amount, servedShare, usedShare } from './stages/GaugesStage';
import { phasesOf, seconds } from './stages/WaterfallStage';
import { sizeOf } from './stages/WrapStage';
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
      out.push(packet.status === 'lost' ? `${packet.name}: lost.` : packet.status === 'dropped' ? `${packet.name}: arrives and is dropped.` : `On the move: ${packet.name}${packet.outer ? `, wrapped in ${describeHeaders(packet.outer)}` : ''}.`);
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
    for (const [id, mark] of Object.entries(state.marks)) {
      if (before?.marks[id]) continue;
      if (mark.state) out.push(`${lanes.get(mark.lane) ?? ''} state: ${mark.text}.`);
      if (mark.rule) out.push(`${mark.text}.`);
    }
  }

  if (view.stage.kind === 'bits' && view.stage.mode === 'block') {
    const { address = '', prefix } = state.block;
    const block = prefix === undefined ? null : blockOf(parseCidr(`${address}/${prefix}`) ?? { address: 0, prefix: 0 });
    out.push(block ? `Address ${address}, prefix /${prefix}, mask ${formatAddress(block.mask)}.` : `Address ${address}.`);
    if (state.block.facts) out.push(`${blockFacts(state.block).map(([name, value]) => `${name}: ${value}`).join('. ')}.`);
  }

  if (view.stage.kind === 'bits' && view.stage.mode === 'routes') {
    const address = state.block.address ?? '';
    for (const route of Object.values(state.routes)) {
      const result = verdict(address, route);
      out.push(`${route.cidr} ${route.via}${result ? `: ${result}` : ''}.`);
    }
  }

  if (view.stage.kind === 'plot') {
    const { x, y } = view.stage;
    for (const curve of Object.values(state.curves)) {
      const last = curve.points.at(-1);
      if (last && curve.look !== 'ghost') out.push(`${curve.label}: ${Math.round(last[1])} ${y.label} at ${Math.round(last[0])} ${x.label}.`);
    }
  }

  if (view.stage.kind === 'streams') {
    for (const panel of view.stage.panels) {
      const chunks = Object.values(state.chunks).filter((c) => c.panel === panel.id);
      const held = chunks.filter((c) => c.status === 'held').map((c) => c.label);
      const note = state.actors[panel.id]?.note;
      if (chunks.length === 0) continue;
      out.push(`${panel.name}: ${held.length > 0 ? `packets ${held.join(', ')} have arrived but must wait` : 'nothing is waiting'}${note ? `. ${note}` : ''}.`);
    }
  }

  if (view.stage.kind === 'gauges') {
    for (const gauge of view.stage.gauges) {
      const load = state.loads[gauge.id];
      if (!load) continue;
      const over = usedShare(gauge, load) > 1 ? ', more than fits' : '';
      out.push(`${gauge.name}: ${amount(load.users + load.attack)} of ${amount(gauge.limit)} ${gauge.unit}${over}. ${gauge.shield}: ${load.shield ? 'on' : 'off'}.`);
    }
    out.push(`Real users served: ${Math.round(servedShare(view.stage, state) * 100)}%.`);
  }

  if (view.stage.kind === 'wrap') {
    const names = new Map(view.stage.stops.map((s) => [s.id, s.name]));
    for (const packet of Object.values(state.packets)) {
      const wrapper = packet.outer ? `${describeHeaders(packet.outer)}, then ` : '';
      out.push(`${packet.name} at: ${names.get(packet.at) ?? packet.at}, ${sizeOf(packet)} bytes${packet.status === 'dropped' ? ', dropped' : ''}. From the outside in: ${wrapper}${describeHeaders(packet.headers)}.`);
    }
  }

  if (view.stage.kind === 'waterfall') {
    for (const phase of phasesOf(view.stage, state)) {
      if (before?.timers[phase.id]) continue;
      const trip = phase.trip > 0 ? `, of which ${amount(phase.trip)} ms are one round trip` : '';
      out.push(`${phase.name}: ${amount(phase.to - phase.from)} ms${trip}. curl prints ${phase.timer} ${seconds(phase.to)}.`);
    }
  }

  return out.join(' ');
}

/** Drops the backticks that mark code in captions. */
export const plain = (caption: string): string => caption.replaceAll('`', '');
