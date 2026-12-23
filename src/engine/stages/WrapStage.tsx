import { clamp, ease, lerp, round } from '../motion';
import { stateAt } from '../state';
import { LAYER_IDS, type HeaderState, type LayerId, type PacketState, type WrapStage as Spec } from '../types';
import { amount } from './GaugesStage';
import { Hatch, Icon, Lock, type StageProps } from './shared';

/*
  One packet, drawn large. Its headers stand in the order in which they travel, the
  outermost first. A tunnel adds blocks in front and a frame around what it protects.
  The bar below is the only part that is drawn to scale.
*/

const WIDE = { w: 1000, h: 372, top: 142, block: 96, gap: 8, pad: 9 };
const NARROW = { w: 358, top: 96, block: 38, gap: 5, pad: 6 };
/** The bar ends a little after the usual limit, so that "too big" can be seen. */
const SCALE_TO = 1620;

interface Block {
  key: string;
  layer: LayerId;
  header: HeaderState;
  outer: boolean;
}

const wireOrder = [...LAYER_IDS].reverse();

const blocksOf = (packet: PacketState | undefined): Block[] => {
  const pick = (headers: PacketState['headers'] | undefined, outer: boolean): Block[] =>
    wireOrder.flatMap((layer) => {
      const header = headers?.[layer];
      return header ? [{ key: `${outer ? 'o' : 'i'}-${layer}`, layer, header, outer }] : [];
    });
  return packet ? [...pick(packet.outer, true), ...pick(packet.headers, false)] : [];
};

/** Bytes that count towards the limit: everything except an Ethernet header on the outside. */
export function sizeOf(packet: PacketState): number {
  const [first, ...rest] = blocksOf(packet);
  const counted = first?.layer === 'l2' ? rest : first ? [first, ...rest] : [];
  return counted.reduce((sum, { header }) => sum + (header.bytes ?? 0), 0);
}

interface Slot {
  at: number;
  size: number;
}

/** Shares the space between the blocks. In the wide layout the payload takes what is left. */
function slots(blocks: Block[], wide: boolean): Map<string, Slot> {
  const g = wide ? WIDE : NARROW;
  const sealedAt = blocks.findIndex((b) => !b.outer);
  const frame = blocks.some((b) => b.outer) ? g.pad : 0;
  const total = WIDE.w - g.gap * (blocks.length - 1) - 2 * frame;
  const unit = Math.min(166, total / (blocks.length + 0.55));
  const result = new Map<string, Slot>();
  let at = wide ? 0 : NARROW.top;
  blocks.forEach((block, i) => {
    if (i === sealedAt) at += frame;
    const size = wide ? (i === blocks.length - 1 ? Math.min(330, total - unit * (blocks.length - 1)) : unit) : NARROW.block;
    result.set(block.key, { at, size });
    at += size + g.gap;
  });
  return result;
}

export function WrapStage({ view, sample, layout, uid, label, onInspect }: StageProps) {
  const stage = view.stage as Spec;
  const wide = layout === 'wide';
  const g = wide ? WIDE : NARROW;
  const { from, to, t } = sample;
  const id = Object.keys(to.packets)[0] ?? '';
  const after = to.packets[id];
  const before = from.packets[id] ?? after;
  const stopAt = (stop: string | undefined): number => Math.max(0, stage.stops.findIndex((s) => s.id === stop));
  const [a, b] = [stopAt(before?.at), stopAt(after?.at)];
  const travel = ease(clamp(t / 0.55));
  const change = a === b ? ease(t) : ease(clamp((t - 0.5) / 0.5));
  const late = change >= 0.5;

  const old = blocksOf(before);
  const next = blocksOf(after);
  const [oldSlots, nextSlots] = [slots(old, wide), slots(next, wide)];
  const keys = [...new Set([...next, ...old].map((block) => block.key))];
  const shown = keys.flatMap((key) => {
    const was = old.find((block) => block.key === key);
    const is = next.find((block) => block.key === key);
    const block = (late ? is : was) ?? is ?? was;
    if (!block) return [];
    const s0 = oldSlots.get(key) ?? nextSlots.get(key);
    const s1 = nextSlots.get(key) ?? oldSlots.get(key);
    if (!s0 || !s1) return [];
    const alpha = was && is ? 1 : is ? clamp(change * 2 - 1) : 1 - clamp(change * 2);
    if (alpha <= 0) return [];
    return [{ ...block, at: lerp(s0.at, s1.at, change), size: lerp(s0.size, s1.size, change), alpha }];
  });

  const now = late ? after : before;
  const inner = shown.filter((block) => !block.outer);
  const wrapped = !!now?.outer;
  const first = inner[0];
  const last = inner.at(-1);
  const bytes = now ? sizeOf(now) : 0;
  const big = bytes > stage.mtu;
  const dropped = after?.status === 'dropped' && t > 0.75;
  const hatch = `${uid}-sealed`;

  const col = g.w / stage.stops.length;
  const stopX = (i: number): number => (i + 0.5) * col;
  const wire = wide ? 24 : 18;
  const x = stopX(lerp(a, b, travel));
  const active = new Set(late ? sample.step.focus?.actors : undefined);
  // As tall as the fullest packet of all steps, so that the page does not jump.
  const most = Math.max(...view.tracks.flatMap((track) => track.steps.map((_, i) => Math.max(...Object.values(stateAt(track, i).packets).map((p) => blocksOf(p).length)))));
  const height = wide ? WIDE.h : NARROW.top + most * (NARROW.block + NARROW.gap) + 2 * NARROW.pad + 62;
  const base = wide ? 300 : height - 44;
  const meter = (n: number): number => (Math.min(n, SCALE_TO) / SCALE_TO) * g.w;

  return (
    <svg class={`stage stage-${layout} wrapped`} viewBox={`0 0 ${g.w} ${height}`} role="img" aria-label={label}>
      <defs>
        <Hatch id={hatch} />
      </defs>
      <path class="wire" d={`M${round(stopX(0))} ${wire}H${round(stopX(stage.stops.length - 1))}`} />
      {a === b || t >= 1 ? null : <path class="wire hot" d={`M${round(stopX(a))} ${wire}H${round(x)}`} />}
      <path class="wrap-lead" d={wide ? `M${round(x)} ${wire + 74}V${WIDE.top - 16}M0 ${WIDE.top - 8}V${WIDE.top - 16}H${WIDE.w}V${WIDE.top - 8}` : `M${round(x)} ${wire + 34}V${NARROW.top - 17}M0 ${NARROW.top - 9}V${NARROW.top - 17}H${NARROW.w}V${NARROW.top - 9}`} />
      {stage.stops.map((stop, i) => {
        const on = active.has(stop.id) || i === Math.round(lerp(a, b, travel));
        const r = wide ? 16 : 13;
        return (
          <g key={stop.id} class={`device${on ? ' on' : ''}`}>
            <circle class="station" cx={round(stopX(i))} cy={wire} r={r} />
            <Icon name={stop.icon} x={stopX(i) - (wide ? 10 : 8)} y={wire - (wide ? 10 : 8)} size={wide ? 20 : 16} />
            <text class="device-name" x={round(stopX(i))} y={wire + (wide ? 38 : 29)} text-anchor="middle">
              {stop.name}
            </text>
            {wide ? (
              <text class="device-detail" x={round(stopX(i))} y={wire + 56} text-anchor="middle">
                {stop.detail}
              </text>
            ) : null}
          </g>
        );
      })}
      {dropped ? <path class="cross" d="M-9 -9L9 9M9 -9L-9 9" transform={`translate(${round(x + (wide ? 32 : 24))} ${wire})`} /> : null}

      <g class="packet" onClick={onInspect ? () => onInspect(id) : undefined}>
        {wrapped && first && last ? (
          <rect
            class="wrap-frame"
            opacity={round(before?.outer && after?.outer ? 1 : clamp(Math.abs(change - 0.5) * 2))}
            x={wide ? round(first.at - g.pad) : 1}
            y={wide ? WIDE.top - g.pad : round(first.at - g.pad)}
            width={wide ? round(last.at + last.size - first.at + 2 * g.pad) : NARROW.w - 2}
            height={wide ? WIDE.block + 2 * g.pad : round(last.at + last.size - first.at + 2 * g.pad)}
            rx="8"
          />
        ) : null}
        {shown.map(({ key, layer, header, at, size, alpha }) => {
          const inset = wrapped && key.startsWith('i') ? NARROW.pad + 2 : 0;
          const w = wide ? size : NARROW.w - 2 * inset;
          const h = wide ? WIDE.block : size;
          const text = header.sealed ? 'encrypted' : (header.detail ?? header.line ?? '');
          return (
            <g key={key} class={`cell l-${layer}`} transform={wide ? `translate(${round(at)} ${WIDE.top})` : `translate(${inset} ${round(at)})`} opacity={round(alpha)}>
              <rect class="cell-hit" x="-4" y="-3" width={round(w + 8)} height={h + 6} />
              <rect class="cell-fill" width={round(w)} height={h} rx="4" />
              {header.sealed ? <rect width={round(w)} height={h} rx="4" fill={`url(#${hatch})`} /> : null}
              <text class="cell-short" x="10" y={wide ? 25 : 24}>
                {header.short}
              </text>
              {header.sealed ? <Lock x={wide ? w - 20 : 86} y={wide ? 13 : 13} /> : null}
              <text class="cell-line" x={wide ? 10 : 102} y={wide ? 51 : 24}>
                {text}
              </text>
              <text class="cell-line" x={wide ? 10 : w - 9} y={wide ? 80 : 24} text-anchor={wide ? 'start' : 'end'}>
                {amount(header.bytes ?? 0)} {wide ? 'bytes' : 'B'}
              </text>
            </g>
          );
        })}
      </g>

      <g class={`size${big ? ' bad' : ''}`}>
        <text class="size-name" x="0" y={base}>
          Whole packet: {amount(bytes)} bytes
        </text>
        <text class="size-limit" x={round(meter(stage.mtu) - 6)} y={base} text-anchor="end">
          {wide ? `limit on the way: ${amount(stage.mtu)}` : `limit ${amount(stage.mtu)}`}
        </text>
        <rect class="served-track" x="1" y={base + 12} width={g.w - 2} height="16" rx="4" />
        <rect class="size-fill" x="1" y={base + 12} width={round(Math.max(2, meter(lerp(before ? sizeOf(before) : 0, after ? sizeOf(after) : 0, change)) - 1))} height="16" rx="4" />
        <path class="gauge-limit" d={`M${round(meter(stage.mtu))} ${base - 12}v46`} />
      </g>
    </svg>
  );
}
