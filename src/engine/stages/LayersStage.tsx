import { LAYERS } from '../layers';
import { clamp, ease, lerp, round, stagger } from '../motion';
import { changedFields } from '../state';
import { LAYER_IDS, type HeaderState, type LayerId, type LayersStage as Spec, type PacketState } from '../types';
import { Hatch, Icon, Lock, type StageProps } from './shared';

/*
  Layers are bands. A device is drawn as tall as the highest layer it can read.
  Every header sits in the band of its own layer, so the packet is a stack that
  grows on the way down and shrinks on the way up.

  The narrow layout turns the picture on its side: layers become columns in the
  order they travel on the wire, and the packet moves down the page.
*/

const WIDE = { w: 1000, h: 432, label: 112, top: 8, band: 66, cellW: 132, cellH: 56, wire: 367 };
const NARROW = { w: 358, left: 30, top: 40, row: 71, cellW: 62, cellH: 39, cellY: 24, wire: 12 };

const reach = (reads: LayerId[]): number => Math.min(...reads.map((id) => LAYER_IDS.indexOf(id)));

interface Cell {
  id: LayerId;
  header: HeaderState;
  alpha: number;
  /** How far the cell still has to travel into its band: 1 is outside, 0 is home. */
  away: number;
  changed: boolean;
}

/** Works out every header cell of one packet part-way through a step. */
function cellsOf(before: PacketState | undefined, after: PacketState | undefined, t: number): Cell[] {
  const entering = LAYER_IDS.filter((id) => !before?.headers[id] && after?.headers[id]);
  const leaving = [...LAYER_IDS].reverse().filter((id) => before?.headers[id] && !after?.headers[id]);
  const cells: Cell[] = [];

  for (const id of LAYER_IDS) {
    const a = before?.headers[id];
    const b = after?.headers[id];
    const header = (t >= 0.5 ? b : a) ?? b ?? a;
    if (!header) continue;
    let alpha = 1;
    if (!a) alpha = stagger(t, entering.indexOf(id), entering.length);
    else if (!b) alpha = 1 - stagger(t, leaving.indexOf(id), leaving.length);
    const changed =
      t >= 0.5 && !!b && (!a || a.sealed !== b.sealed || Object.keys(changedFields(a.fields, b.fields)).length > 0);
    cells.push({ id, header, alpha, away: a && b ? 0 : 1 - ease(alpha), changed });
  }
  return cells.filter((cell) => cell.alpha > 0.01);
}

export function LayersStage({ view, sample, layout, uid, label, onInspect }: StageProps) {
  const stage = view.stage as Spec;
  const wide = layout === 'wide';
  const count = stage.actors.length;
  const width = wide ? WIDE.w : NARROW.w;
  const height = wide ? WIDE.h : NARROW.top + NARROW.row * count;
  const colW = wide ? (WIDE.w - WIDE.label) / count : (NARROW.w - NARROW.left) / LAYER_IDS.length;
  const hatch = `${uid}-hatch`;
  const active = new Set(sample.t >= 0.5 ? sample.step.focus?.actors : undefined);
  const indexOf = (id: string): number => stage.actors.findIndex((a) => a.id === id);

  const packets = [...new Set([...Object.keys(sample.from.packets), ...Object.keys(sample.to.packets)])].map((id) => {
    const before = sample.from.packets[id];
    const after = sample.to.packets[id];
    const a = indexOf((before ?? after)?.at ?? '');
    const b = indexOf((after ?? before)?.at ?? '');
    const layers = LAYER_IDS.some((l) => !!before?.headers[l] !== !!after?.headers[l]);
    // Travel first, then open or wrap. Doing both at once is unreadable.
    const both = a !== b && layers;
    const travel = ease(both ? clamp(sample.t / 0.55) : sample.t);
    const change = both ? clamp((sample.t - 0.55) / 0.45) : sample.t;
    const dropped = after?.status === 'dropped' && sample.t > 0.75;
    return { id, at: lerp(a, b, travel), a, b, travel, change, dropped, cells: cellsOf(before, after, change) };
  });

  const wireAt = (i: number): number =>
    wide ? WIDE.label + (i + 0.5) * colW : NARROW.top + i * NARROW.row + NARROW.cellY + NARROW.cellH / 2;

  return (
    <svg class={`stage stage-${layout} layers`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <defs>
        <Hatch id={hatch} />
      </defs>

      {LAYER_IDS.map((id, i) => {
        const col = LAYER_IDS.length - 1 - i;
        const box = wide
          ? { x: 0, y: WIDE.top + i * WIDE.band, w: WIDE.w, h: WIDE.band }
          : { x: NARROW.left + col * colW, y: 0, w: colW, h: height };
        const lit = sample.step.focus?.layers?.includes(id) ?? false;
        return (
          <g key={id} class={`band l-${id}${lit ? ' lit' : ''}`}>
            <rect class="band-fill" x={round(box.x)} y={box.y} width={round(box.w)} height={box.h} />
            <rect
              class="band-key"
              x={round(box.x)}
              y={box.y}
              width={wide ? 5 : round(box.w)}
              height={wide ? box.h : 4}
            />
            <text class="band-code" x={wide ? 18 : round(box.x + colW / 2)} y={wide ? box.y + 30 : 19} text-anchor={wide ? 'start' : 'middle'}>
              {LAYERS[id].code}
            </text>
            <text class="band-name" x={wide ? 18 : round(box.x + colW / 2)} y={wide ? box.y + 48 : 32} text-anchor={wide ? 'start' : 'middle'}>
              {LAYERS[id].name}
            </text>
          </g>
        );
      })}

      <path
        class="wire"
        d={wide ? `M${round(wireAt(0))} ${WIDE.wire}H${round(wireAt(count - 1))}` : `M${NARROW.wire} ${round(wireAt(0))}V${round(wireAt(count - 1))}`}
      />
      {packets.map(({ id, a, at }) =>
        at === a ? null : (
          <path
            key={id}
            class="wire hot"
            d={wide ? `M${round(wireAt(a))} ${WIDE.wire}H${round(wireAt(at))}` : `M${NARROW.wire} ${round(wireAt(a))}V${round(wireAt(at))}`}
          />
        ),
      )}

      {stage.actors.map((actor, i) => {
        const top = reach(actor.reads);
        const levels = LAYER_IDS.length - top;
        const on = active.has(actor.id);
        const plate = wide
          ? { x: WIDE.label + i * colW + 4, y: WIDE.top + top * WIDE.band, w: colW - 8, h: levels * WIDE.band }
          : { x: NARROW.left, y: NARROW.top + i * NARROW.row + NARROW.cellY - 3, w: levels * colW, h: NARROW.cellH + 6 };
        const cap = wide
          ? `M${round(plate.x)} ${plate.y}h${round(plate.w)}`
          : `M${round(plate.x + plate.w)} ${plate.y}v${plate.h}`;
        const textX = wide ? round(wireAt(i)) : NARROW.left;
        const nameY = wide ? WIDE.wire + 35 : NARROW.top + i * NARROW.row + 15;
        return (
          <g key={actor.id} class={`device${on ? ' on' : ''}`}>
            <rect class="plate" x={round(plate.x)} y={plate.y} width={round(plate.w)} height={plate.h} />
            <path class="plate-cap" d={cap} />
            {wide ? (
              <>
                <circle class="station" cx={round(wireAt(i))} cy={WIDE.wire} r="15" />
                <Icon name={actor.icon} x={wireAt(i) - 9} y={WIDE.wire - 9} size={18} />
              </>
            ) : (
              <circle class="station" cx={NARROW.wire} cy={round(wireAt(i))} r="6" />
            )}
            <text class="device-name" x={textX} y={nameY} text-anchor={wide ? 'middle' : 'start'}>
              {actor.name}
            </text>
            <text
              class="device-detail"
              x={wide ? textX : NARROW.w - 2}
              y={wide ? nameY + 17 : nameY}
              text-anchor={wide ? 'middle' : 'end'}
            >
              {actor.detail}
            </text>
          </g>
        );
      })}

      {packets.map(({ id, at, change, cells, dropped }) => (
        <g key={id} class="packet" onClick={onInspect ? () => onInspect(id) : undefined}>
          {cells.map((cell) => {
            const i = LAYER_IDS.indexOf(cell.id);
            const x = wide
              ? WIDE.label + at * colW + (colW - WIDE.cellW) / 2
              : NARROW.left + (LAYER_IDS.length - 1 - i) * colW + (colW - NARROW.cellW) / 2 + cell.away * 26;
            const y = wide
              ? WIDE.top + i * WIDE.band + (WIDE.band - WIDE.cellH) / 2 - cell.away * 30
              : NARROW.top + at * NARROW.row + NARROW.cellY;
            const w = wide ? WIDE.cellW : NARROW.cellW;
            const h = wide ? WIDE.cellH : NARROW.cellH;
            const read = sample.step.focus?.layers?.includes(cell.id) ?? true;
            const faded = change >= 0.5 && !read;
            const { header } = cell;
            if (header.absent) {
              return (
                <g key={cell.id} class={`cell absent l-${cell.id}`} transform={`translate(${round(x)} ${round(y)})`} opacity={round(cell.alpha)}>
                  <rect class="cell-hole" x="1" y="1" width={w - 2} height={h - 2} rx="4" />
                  <text class="cell-none" x={w / 2} y={h / 2 + 4} text-anchor="middle">
                    {header.short}
                  </text>
                </g>
              );
            }
            const second = wide ? (header.detail ?? header.line) : header.line;
            return (
              <g
                key={cell.id}
                class={`cell l-${cell.id}${faded ? ' faded' : ''}${cell.changed && read ? ' changed' : ''}`}
                transform={`translate(${round(x)} ${round(y)})`}
                opacity={round(cell.alpha)}
              >
                <rect class="cell-hit" x="-5" y="-5" width={w + 10} height={h + 10} />
                <rect class="cell-ring" x="-3" y="-3" width={w + 6} height={h + 6} rx="7" />
                <rect class="cell-fill" width={w} height={h} rx="4" />
                {header.sealed ? <rect width={w} height={h} rx="4" fill={`url(#${hatch})`} /> : null}
                <text class="cell-short" x={wide ? 11 : 7} y={wide ? 23 : 16}>
                  {header.short}
                </text>
                {header.sealed ? <Lock x={w - (wide ? 21 : 16)} y={wide ? 11 : 6} /> : null}
                {wide && header.tag && !header.sealed ? (
                  <text class="cell-line" x={w - 11} y="23" text-anchor="end">
                    {header.tag}
                  </text>
                ) : null}
                <text class="cell-line" x={wide ? 11 : 7} y={wide ? 43 : 31}>
                  {header.sealed ? (wide ? 'unreadable' : 'sealed') : second}
                </text>
              </g>
            );
          })}
          {dropped ? (
            <path
              class="cross"
              d="M-9 -9L9 9M9 -9L-9 9"
              transform={wide ? `translate(${round(wireAt(at) + 34)} ${WIDE.wire})` : `translate(${NARROW.wire} ${round(wireAt(at) + 22)})`}
            />
          ) : null}
        </g>
      ))}
    </svg>
  );
}
