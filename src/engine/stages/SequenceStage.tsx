import { clamp, ease, lerp, round, stagger } from '../motion';
import { stateAt } from '../state';
import type { MessageState, SequenceStage as Spec } from '../types';
import { Icon, type StageProps } from './shared';

/* Lanes with time running down. An arrow slants because every trip takes time. */

const SIZE = {
  wide: { w: 1000, head: 64, row: 28, first: 262, last: 900, spanX: 12, spanW: 8, spanText: 32 },
  narrow: { w: 358, head: 52, row: 30, first: 106, last: 314, spanX: 1, spanW: 5, spanText: 12 },
};

export function SequenceStage({ view, track, sample, layout, label, onInspect }: StageProps) {
  const stage = view.stage as Spec;
  const g = SIZE[layout];
  const wide = layout === 'wide';
  const height = g.head + (track.rows ?? stage.rows) * g.row + 8;
  const { from, to, t } = sample;
  const laneX = (id: string): number => {
    const i = stage.lanes.findIndex((lane) => lane.id === id);
    // With states outside the lanes, both sides need the same room.
    const [first, last] = stage.states ? (wide ? [190, 810] : [92, 266]) : [g.first, g.last];
    return lerp(first, last, stage.lanes.length > 1 ? Math.max(0, i) / (stage.lanes.length - 1) : 0);
  };
  const y = (row: number): number => g.head + row * g.row;

  const fresh = Object.keys(to.messages)
    .filter((id) => !from.messages[id])
    .sort((a, b) => (to.messages[a]?.at ?? 0) - (to.messages[b]?.at ?? 0));
  const isLate = clamp((t - 0.55) / 0.45);
  const active = new Set(sample.step.focus?.actors);

  const drawn: { id: string; m: MessageState; p: number }[] = [];
  for (const [id, m] of Object.entries(to.messages)) {
    const i = fresh.indexOf(id);
    const p = i < 0 ? 1 : ease(stagger(t, i, fresh.length));
    if (p > 0.001) drawn.push({ id, m, p });
  }

  // In a broken case, show faintly what would have come next but never will.
  const ghosts: [string, MessageState][] = [];
  if (track !== view.tracks[0] && !stage.states) {
    const end = stateAt(track, track.steps.length - 1);
    const reached = Math.max(...Object.values(end.messages).map((m) => m.at), ...Object.values(end.marks).map((m) => m.at));
    const plan = stateAt(view.tracks[0], view.tracks[0].steps.length - 1).messages;
    // Only the last exchange: the thing the reader wanted and never got.
    const rows = Object.entries(plan).sort(([, a], [, b]) => a.at - b.at);
    const start = rows.findLastIndex(([, m]) => m.layer !== rows.at(-1)?.[1].layer) + 1;
    const last = track.rows ?? stage.rows;
    ghosts.push(...rows.slice(start).filter(([id, m]) => !end.messages[id] && m.at > reached && m.at + m.takes <= last));
  }

  return (
    <svg class={`stage stage-${layout} sequence`} viewBox={`0 0 ${g.w} ${height}`} role="img" aria-label={label}>
      {stage.lanes.map((lane) => {
        const x = laneX(lane.id);
        return (
          <g key={lane.id} class={`lane${active.has(lane.id) ? ' on' : ''}`}>
            <path class="lane-line" d={`M${round(x)} ${g.head - 4}V${height}`} />
            {wide ? <Icon name={lane.icon} x={x - 11} y={2} size={22} /> : <Icon name={lane.icon} x={x - 10} y={2} size={20} />}
            <text class="lane-name" x={round(x)} y={wide ? 42 : 38} text-anchor="middle">
              {lane.name}
            </text>
            {wide && lane.detail ? (
              <text class="lane-detail" x={round(x)} y="57" text-anchor="middle">
                {lane.detail}
              </text>
            ) : null}
          </g>
        );
      })}

      {ghosts.map(([id, m]) => {
        const x1 = laneX(m.from);
        const x2 = laneX(m.to);
        return (
          <g key={`ghost-${id}`} class="ghost">
            <path d={`M${round(x1)} ${round(y(m.at))}L${round(x2)} ${round(y(m.at + m.takes))}`} />
            <text x={round((x1 + x2) / 2)} y={round(y(m.at + m.takes / 2) - 7)} text-anchor="middle">
              {m.label}
            </text>
          </g>
        );
      })}

      {Object.entries(to.spans).map(([id, span]) => {
        const old = from.spans[id];
        const top = y(span.from);
        const end = y(lerp(old ? old.to : span.from, span.to, ease(t)));
        const show = old ? 1 : isLate;
        return (
          <g key={id} class={`span l-${span.layer}${span.tone ? ` ${span.tone}` : ''}`}>
            <rect x={g.spanX} y={round(top)} width={g.spanW} height={round(Math.max(0, end - top))} rx="2" />
            <text class="span-name" x={g.spanText} y={round(top + 13)} opacity={round(show)}>
              {span.label}
            </text>
            {span.value ? (
              <text class="span-value" x={g.spanText} y={round(top + 29)} opacity={round(show)}>
                {span.value}
              </text>
            ) : null}
          </g>
        );
      })}

      {drawn.map(({ id, m, p }) => {
        const x1 = laneX(m.from);
        const x2 = laneX(m.to);
        const dir = Math.sign(x2 - x1) || 1;
        const reach = m.lost ? 0.56 : 1;
        const hx = lerp(x1, x2 - dir * 5, p * reach);
        const hy = lerp(y(m.at), y(m.at + m.takes), p * reach);
        const midX = lerp(x1, x2, m.lost ? 0.28 : 0.5);
        const midY = lerp(y(m.at), y(m.at + m.takes), m.lost ? 0.28 : 0.5);
        const angle = (Math.atan2(y(m.at + m.takes) - y(m.at), x2 - x1) * 180) / Math.PI;
        const done = p > 0.98;
        return (
          <g
            key={id}
            class={`message l-${m.layer}${m.lost ? ' lost' : ''}${sample.step.focus?.packet === id ? ' on' : ''}`}
            onClick={onInspect ? () => onInspect(id) : undefined}
          >
            <path class="message-hit" d={`M${round(x1)} ${round(y(m.at))}L${round(hx)} ${round(hy)}`} />
            <path class="message-line" d={`M${round(x1)} ${round(y(m.at))}L${round(hx)} ${round(hy)}`} />
            {m.lost && done ? (
              <path class="cross" d="M-7 -7L7 7M7 -7L-7 7" transform={`translate(${round(hx + dir * 12)} ${round(hy)})`} />
            ) : (
              <path class="message-head" d="M0 0L-10 -5V5Z" transform={`translate(${round(hx)} ${round(hy)}) rotate(${round(angle)})`} />
            )}
            <text class="message-label" x={round(midX)} y={round(midY - 7)} text-anchor="middle" opacity={round(clamp(p * 2))}>
              {m.label}
            </text>
            {m.tick ? (
              <text class="message-tick" x={round(x1 - dir * 9)} y={round(y(m.at) + 4)} text-anchor={dir > 0 ? 'end' : 'start'} opacity={round(clamp(p * 2))}>
                {m.tick}
              </text>
            ) : null}
          </g>
        );
      })}

      {Object.entries(to.marks).map(([id, mark]) => {
        const x = laneX(mark.lane);
        const left = (mark.lane === stage.lanes.at(-1)?.id) !== (mark.state ?? false);
        const alpha = from.marks[id] ? 1 : fresh.length > 0 ? isLate : clamp(t * 1.6);
        if (mark.rule) {
          const [first, last] = [laneX(stage.lanes[0]?.id ?? ''), laneX(stage.lanes.at(-1)?.id ?? '')];
          return (
            <g key={id} class="mark rule" opacity={round(alpha)}>
              <path d={`M${round(first)} ${round(y(mark.at))}H${round(last)}`} />
              <text x={round((first + last) / 2)} y={round(y(mark.at) + 4.5)} text-anchor="middle">
                {mark.text}
              </text>
            </g>
          );
        }
        if (mark.state) {
          return (
            <g key={id} class="mark state" opacity={round(alpha)}>
              <path d={`M${round(x)} ${round(y(mark.at))}h${left ? -9 : 9}`} />
              <text x={round(x + (left ? -13 : 13))} y={round(y(mark.at) + 4.5)} text-anchor={left ? 'end' : 'start'}>
                {mark.text}
              </text>
            </g>
          );
        }
        return (
          <g key={id} class={`mark${mark.tone ? ` ${mark.tone}` : ''}`} opacity={round(alpha)}>
            {mark.tone === 'bad' ? (
              <path class="cross" d="M-6 -6L6 6M6 -6L-6 6" transform={`translate(${round(x)} ${round(y(mark.at))})`} />
            ) : (
              <circle cx={round(x)} cy={round(y(mark.at))} r="5" />
            )}
            <text x={round(x + (left ? -14 : 14))} y={round(y(mark.at) + 4.5)} text-anchor={left ? 'end' : 'start'}>
              {mark.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
