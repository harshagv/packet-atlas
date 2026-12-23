import { clamp, lerp, round } from '../motion';
import type { ChunkState, StreamsStage as Spec } from '../types';
import { Hatch, type StageProps } from './shared';

/* The same packets in each panel. Left to right is time, one row is one file. */

const SIZE = {
  wide: { w: 1000, panel: 316, step: 342, label: 48, head: 58, row: 40, cell: 30, note: 30 },
  narrow: { w: 358, panel: 358, step: 0, label: 50, head: 46, row: 32, cell: 26, note: 24 },
};

const KEY: [status: ChunkState['status'], text: string][] = [
  ['ready', 'Read by the browser'],
  ['held', 'Arrived, but waiting'],
  ['lost', 'Lost'],
];

export function StreamsStage({ view, sample, layout, uid, label }: StageProps) {
  const stage = view.stage as Spec;
  const wide = layout === 'wide';
  const g = SIZE[layout];
  const { from, to, t } = sample;
  const now = t >= 0.5 ? to : from;
  const slotW = (g.panel - g.label) / stage.slots;
  const tall = g.head + stage.rows.length * g.row + g.note;
  const place = (i: number): { x: number; y: number } => (wide ? { x: i * g.step, y: 0 } : { x: 0, y: i * (tall + 18) });
  const panelsEnd = wide ? tall : stage.panels.length * (tall + 18);
  const height = panelsEnd + (wide ? 34 : 60);
  const clock = lerp(from.clock, to.clock, t);

  const mark = (chunk: ChunkState, x: number, y: number, w: number) => (
    <>
      <rect class="chunk-fill" x={round(x + 1)} y={round(y)} width={round(w - 2)} height={g.cell} rx="3" />
      {chunk.status === 'held' ? <rect x={round(x + 1)} y={round(y)} width={round(w - 2)} height={g.cell} rx="3" fill={`url(#${uid}-held)`} /> : null}
      <text x={round(x + w / 2)} y={round(y + g.cell / 2 + 4.5)} text-anchor="middle">
        {chunk.label}
      </text>
      {chunk.status === 'lost' ? <path class="cross thin" d={`M${round(x + 3)} ${y + 3}L${round(x + w - 3)} ${y + g.cell - 3}`} /> : null}
    </>
  );

  return (
    <svg class={`stage stage-${layout} streams`} viewBox={`0 0 ${g.w} ${height}`} role="img" aria-label={label}>
      <defs>
        <Hatch id={`${uid}-held`} />
      </defs>
      {stage.panels.map((panel, i) => {
        const p = place(i);
        const state = now.actors[panel.id];
        const top = p.y + g.head;
        const x = p.x + g.label + clamp(clock / stage.slots) * (g.panel - g.label);
        return (
          <g key={panel.id} class={`panel${state?.tone ? ` ${state.tone}` : ''}`}>
            <text class="panel-name" x={p.x} y={p.y + 17}>
              {panel.name}
            </text>
            <text class="panel-detail" x={p.x} y={p.y + (wide ? 37 : 34)}>
              {panel.detail}
            </text>
            {stage.rows.map((row, r) => (
              <g key={row.id}>
                <text class="panel-row" x={p.x} y={top + r * g.row + g.row / 2 + 4}>
                  {row.label}
                </text>
                <path class="panel-rule" d={`M${p.x + g.label} ${top + (r + 1) * g.row - 0.5}h${g.panel - g.label}`} />
              </g>
            ))}
            <path class="panel-now" d={`M${round(x)} ${top - 3}V${top + stage.rows.length * g.row + 3}`} />
            {state?.note ? (
              <text class="panel-note" x={p.x} y={top + stage.rows.length * g.row + 21}>
                {state.note}
              </text>
            ) : null}
          </g>
        );
      })}

      {Object.entries(to.chunks).map(([id, target]) => {
        const old = from.chunks[id];
        const chunk = t >= 0.5 || !old ? target : old;
        const i = stage.panels.findIndex((p) => p.id === chunk.panel);
        const r = stage.rows.findIndex((row) => row.id === chunk.row);
        const p = place(i);
        const alpha = old ? 1 : clamp((clock - chunk.slot) * 3 + 1);
        return alpha < 0.01 ? null : (
          <g key={id} class={`chunk l-l7 ${chunk.status}`} opacity={round(alpha)}>
            {mark(chunk, p.x + g.label + (chunk.slot - 1) * slotW, p.y + g.head + r * g.row + (g.row - g.cell) / 2 - 1, slotW)}
          </g>
        );
      })}

      {KEY.map(([status, text], i) => {
        const x = wide ? i * 210 : (i % 2) * 176;
        const y = panelsEnd + (wide ? 4 : i < 2 ? 0 : 30);
        return (
          <g key={status} class={`chunk key l-l7 ${status}`}>
            {mark({ panel: '', row: '', slot: 0, label: '', status }, x, y, 24)}
            <text class="key-text" x={x + 31} y={y + g.cell / 2 + 4.5}>
              {text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
