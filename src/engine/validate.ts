import { stateAt } from './state';
import type { Headers, Scene, SceneState, Stage, View } from './types';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const duplicates = (ids: string[]): string[] => ids.filter((id, i) => ids.indexOf(id) !== i);

function checkHeaders(where: string, headers: Headers, say: (text: string) => void): void {
  for (const header of Object.values(headers)) {
    if (header.absent) continue;
    if ((header.line?.length ?? 0) > 7) say(`${where}: "${header.line}" is over 7 characters`);
    if ((header.tag?.length ?? 0) > 7) say(`${where}: "${header.tag}" is over 7 characters`);
    if ((header.detail?.length ?? 0) > 16) say(`${where}: "${header.detail}" is over 16 characters`);
    if (Object.keys(header.fields).length === 0) say(`${where}: ${header.name} has no fields to inspect`);
  }
}

function checkStage(where: string, stage: Stage, say: (text: string) => void): void {
  if (stage.kind !== 'map') return;
  for (const layout of ['wide', 'narrow'] as const) {
    const { w, h } = stage.size[layout];
    const boxes = [...stage.actors, ...(stage.groups ?? []), ...(stage.tables ?? [])];
    for (const { id, box } of boxes) {
      const b = box[layout];
      if (b.x < 0 || b.y < 0 || b.x + b.w > w || b.y + b.h > h) say(`${where}: "${id}" leaves the ${layout} stage`);
    }
    for (const [id, place] of Object.entries(stage.places)) {
      const p = place[layout];
      if (p.x < 0 || p.y < 0 || p.x > w || p.y > h) say(`${where}: place "${id}" leaves the ${layout} stage`);
    }
  }
  for (const link of stage.links) {
    for (const end of [link.from, link.to]) {
      if (!stage.places[end]) say(`${where}: link "${link.id}" uses unknown place "${end}"`);
    }
  }
}

function checkState(where: string, view: View, state: SceneState, say: (text: string) => void): void {
  const { stage } = view;
  const packets = Object.entries(state.packets);
  const messages = Object.entries(state.messages);

  if (stage.kind === 'layers') {
    const actors = new Set(stage.actors.map((a) => a.id));
    for (const [id, p] of packets) if (!actors.has(p.at)) say(`${where}: packet "${id}" is at unknown actor "${p.at}"`);
  }
  if (stage.kind === 'map') {
    for (const [id, p] of packets) {
      for (const place of [p.at, p.from ?? p.at]) {
        if (!stage.places[place]) say(`${where}: packet "${id}" uses unknown place "${place}"`);
      }
      if ((p.tag?.length ?? 0) > 3) say(`${where}: packet tag "${p.tag}" is over 3 characters`);
    }
    for (const [id, table] of Object.entries(state.tables)) {
      const spec = stage.tables?.find((t) => t.id === id);
      const rows = Object.values(table.rows);
      if (!spec) say(`${where}: unknown table "${id}"`);
      else {
        if (rows.length > spec.capacity) say(`${where}: table "${id}" overflows with ${rows.length} rows`);
        for (const row of rows) {
          const columns = row.expires === undefined ? spec.columns.length : spec.columns.length - 1;
          if (row.cells.length !== columns) say(`${where}: a row in "${id}" has ${row.cells.length} cells, not ${columns}`);
        }
      }
    }
  }
  if (stage.kind === 'sequence') {
    const lanes = new Set(stage.lanes.map((l) => l.id));
    for (const [id, m] of messages) {
      if (!lanes.has(m.from) || !lanes.has(m.to)) say(`${where}: message "${id}" uses an unknown lane`);
      if (m.at + m.takes > stage.rows) say(`${where}: message "${id}" runs past the last row`);
      if ((m.tick?.length ?? 0) > 5) say(`${where}: tick "${m.tick}" is over 5 characters`);
    }
    for (const [id, m] of Object.entries(state.marks)) if (!lanes.has(m.lane)) say(`${where}: mark "${id}" uses an unknown lane`);
  }
  for (const [id, carrier] of [...packets, ...messages]) checkHeaders(`${where}, ${id}`, carrier.headers, say);
}

/** Every authoring mistake we know how to detect. An empty list means it is sound. */
export function validateScene(scene: Scene): string[] {
  const problems: string[] = [];
  const say = (text: string): void => void problems.push(`${scene.id} ${text}`);

  if (!/^A\d{1,2}$/.test(scene.id)) say('has a badly formed id');
  if (!scene.question.endsWith('?')) say('must ask one question');
  for (const id of duplicates(scene.views.map((v) => v.id))) say(`repeats view "${id}"`);

  for (const view of scene.views) {
    checkStage(view.id, view.stage, say);
    for (const id of duplicates(view.tracks.map((t) => t.id))) say(`${view.id} repeats track "${id}"`);

    for (const track of view.tracks) {
      const at = `${view.id}/${track.id}`;
      if (track.steps.length < 2) say(`${at} needs at least two steps`);
      for (const id of duplicates(track.steps.map((s) => s.id))) say(`${at} repeats step "${id}"`);
      for (const id of [view.id, track.id]) if (!SLUG.test(id)) say(`${at}: "${id}" is not a slug`);

      track.steps.forEach((step, i) => {
        const where = `${at}/${step.id}`;
        if (!SLUG.test(step.id)) say(`${where} is not a slug`);
        if (!step.title.trim() || step.title.length > 60) say(`${where} needs a title of 60 characters or fewer`);
        if (!step.caption.trim()) say(`${where} has no caption`);
        if (step.caption.length > 330) say(`${where} caption is ${step.caption.length} characters; keep it under 330`);
        const state = stateAt(track, i);
        const target = step.focus?.packet;
        if (target && !state.packets[target] && !state.messages[target]) say(`${where} focuses on missing packet "${target}"`);
        checkState(where, view, state, say);
      });
    }
  }
  return problems;
}
