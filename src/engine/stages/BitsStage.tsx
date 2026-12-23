import type { JSX } from 'preact';
import { useRef } from 'preact/hooks';
import { bitsOf, blockOf, formatAddress, formatCidr, maskOf, parseAddress, parseCidr, sharedBits } from '../../lib/cidr';
import { clamp, ease, lerp, round } from '../motion';
import { BLOCK_ROWS, type BitsStage as Spec, type BlockRow, type BlockState, type RouteState, type SceneState } from '../types';
import type { StageProps } from './shared';

/*
  32 cells in four groups of eight. In a block, a line marks where the network part
  ends. Against routes, each row fills from the left as its bits are compared.
*/

const WIDE = { w: 1000, x: 158, bit: 20, gap: 14, top: 48, row: 52, cell: 34, label: 0, right: 862 };
const NARROW = { w: 358, x: 2, bit: 10.3, gap: 8, top: 40, row: 52, cell: 26, label: 20, right: 356 };

const NAMES: Record<BlockRow, string> = { address: 'Address', mask: 'Mask', network: 'Network', last: 'Broadcast' };

const count = new Intl.NumberFormat('en');

/** The facts under a block, in words. Also used for the text version. */
export function blockFacts(block: BlockState): [label: string, value: string][] {
  const b = blockOf({ address: parseAddress(block.address ?? '') ?? 0, prefix: block.prefix ?? 0 });
  return [
    ['Block', formatCidr(b)],
    ['Addresses', count.format(b.total)],
    ['Usable', count.format(b.usable)],
    ['First host', formatAddress(b.firstHost)],
    ['Last host', formatAddress(b.lastHost)],
  ];
}

/** Bits of the route that agree with the address, of those compared so far. */
export function compare(address: string, route: RouteState): { checked: number; missAt: number | null; prefix: number } {
  const { address: network, prefix } = parseCidr(route.cidr) ?? { address: 0, prefix: 0 };
  const shared = sharedBits(parseAddress(address) ?? 0, network);
  const checked = Math.min(route.checked ?? 0, prefix);
  return { checked, prefix, missAt: shared < checked ? shared : null };
}

export const verdict = (address: string, route: RouteState): string => {
  if (route.checked === undefined) return '';
  const { missAt, prefix } = compare(address, route);
  if (missAt !== null) return `No: bit ${missAt + 1} differs`;
  return `${route.best ? 'Wins' : 'Match'}: ${prefix} bits`;
};

export function BitsStage({ view, sample, layout, label, prefix: chosen, onPrefix }: StageProps) {
  const stage = view.stage as Spec;
  const wide = layout === 'wide';
  const g = wide ? WIDE : NARROW;
  const { from, to, t } = sample;
  const now = t >= 0.5 ? to : from;
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const xOf = (bit: number): number => g.x + bit * g.bit + Math.min(3, Math.floor(bit / 8)) * g.gap;
  const right = xOf(32);

  const row = (y: number, cells: { bit: string; look: string }[]): JSX.Element[] =>
    cells.map(({ bit, look }, i) => (
      <g key={i} class={`bit ${look}`}>
        <rect x={round(xOf(i) + 0.5)} y={round(y)} width={round(g.bit - 1)} height={g.cell} rx={wide ? 3 : 2} />
        <text x={round(xOf(i) + g.bit / 2)} y={round(y + g.cell / 2 + 4.5)} text-anchor="middle">
          {bit}
        </text>
      </g>
    ));

  const heading = (y: number, main: string, note: string): JSX.Element => (
    <>
      <text class="bits-name" x="0" y={wide ? round(y + (note ? 14 : 22)) : round(y - 7)}>
        {main}
      </text>
      {note && wide ? (
        <text class="bits-note" x="0" y={round(y + 31)}>
          {note}
        </text>
      ) : null}
    </>
  );

  if (stage.mode === 'routes') {
    const address = to.block.address ?? '0.0.0.0';
    const routes = Object.entries(to.routes);
    const height = g.top + (routes.length + 1) * g.row + (wide ? 0 : 8);
    const top = (i: number): number => (wide ? 8 : 22) + i * g.row + (i > 0 ? 14 : 0);
    return (
      <svg class={`stage stage-${layout} bits`} viewBox={`0 0 ${g.w} ${height}`} role="img" aria-label={label}>
        {heading(top(0), wide ? 'Destination' : `Destination ${address}`, address)}
        {row(top(0), [...bitsOf(parseAddress(address) ?? 0)].map((bit) => ({ bit, look: 'plain' })))}
        <path class="bits-rule" d={`M0 ${round(top(1) - (wide ? 13 : 27))}H${g.w}`} />
        {routes.map(([id, route], i) => {
          const before = from.routes[id]?.checked ?? 0;
          const progress = Math.floor(lerp(before, route.checked ?? 0, ease(t)) + 0.001);
          const { checked, missAt, prefix } = compare(address, { ...route, checked: progress });
          const text = now.routes[id] ? verdict(address, now.routes[id]) : '';
          const bits = [...bitsOf(parseCidr(route.cidr)?.address ?? 0)].map((bit, n) => {
            if (n >= prefix) return { bit: '·', look: 'any' };
            if (missAt !== null && n === missAt) return { bit, look: 'differs' };
            if (n < checked && (missAt === null || n < missAt)) return { bit, look: 'net' };
            return { bit, look: 'plain' };
          });
          const bad = missAt !== null;
          return (
            <g key={id} class={`route${route.best && t >= 0.5 ? ' best' : ''}${bad ? ' out' : ''}`}>
              {heading(top(i + 1), wide ? route.cidr : `${route.cidr} ${route.via}`, route.via)}
              {row(top(i + 1), bits)}
              <text class="bits-verdict" x={wide ? right + 14 : g.right} y={round(wide ? top(i + 1) + 22 : top(i + 1) - 7)} text-anchor={wide ? 'start' : 'end'}>
                {text}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  const blockIn = (state: SceneState): BlockState => state.block;
  const shown = blockIn(now);
  const prefix = chosen ?? shown.prefix ?? 0;
  const split = shown.prefix !== undefined;
  const edge = chosen ?? lerp(blockIn(from).prefix ?? prefix, blockIn(to).prefix ?? prefix, ease(t));
  const address = parseAddress(shown.address ?? '') ?? 0;
  const b = blockOf({ address, prefix });
  const values: Record<BlockRow, number> = { address, mask: maskOf(prefix), network: b.network, last: b.last };
  const facts = blockFacts({ ...shown, prefix });
  const rowsEnd = g.top + BLOCK_ROWS.length * g.row + (wide ? 0 : 14);
  const height = rowsEnd + (wide ? 62 : 126);
  const line = xOf(edge) + (edge > 0 && edge < 32 && Number.isInteger(edge / 8) ? -g.gap / 2 : 0);
  const visible = (id: BlockRow): number => {
    const a = blockIn(from).show?.includes(id) ?? false;
    const c = blockIn(to).show?.includes(id) ?? false;
    return a && c ? 1 : c ? clamp(t * 1.5) : a ? 1 - clamp(t * 1.5) : 0;
  };

  const pick = (event: PointerEvent): void => {
    const matrix = svg.current?.getScreenCTM()?.inverse();
    if (!matrix || !onPrefix) return;
    const x = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix).x;
    let best = 0;
    for (let i = 1; i <= 32; i += 1) if (Math.abs(xOf(i) - x) < Math.abs(xOf(best) - x)) best = i;
    onPrefix(best);
  };

  return (
    <svg ref={svg} class={`stage stage-${layout} bits`} viewBox={`0 0 ${g.w} ${height}`} role="img" aria-label={label}>
      {BLOCK_ROWS.map((id, i) => {
        const alpha = visible(id);
        if (alpha < 0.01) return null;
        const y = g.top + i * g.row + (wide ? 0 : 14);
        const name = id === 'last' && !b.hasBroadcast ? 'Last' : NAMES[id];
        return (
          <g key={id} opacity={round(alpha)} class={sample.step.focus?.actors?.includes(id) ? 'bits-row on' : 'bits-row'}>
            {heading(y, wide ? name : `${name} ${formatAddress(values[id])}`, '')}
            {row(y, [...bitsOf(values[id])].map((bit, n) => ({ bit, look: n < edge - 0.5 ? 'net' : 'host' })))}
            {wide ? (
              <text class="bits-value" x={right + 14} y={y + 22}>
                {formatAddress(values[id])}
              </text>
            ) : null}
          </g>
        );
      })}

      {split ? (
        <>
          <path class="edge" d={`M${round(line)} 30V${rowsEnd - (wide ? 12 : 20)}`} />
          <g
            class={`edge-handle${stage.adjustable && onPrefix ? ' movable' : ''}`}
            transform={`translate(${round(clamp(line, 24, g.w - 24))} 17)`}
            onPointerDown={(event) => {
              if (!stage.adjustable || !onPrefix) return;
              dragging.current = true;
              event.currentTarget.setPointerCapture(event.pointerId);
              event.preventDefault();
            }}
            onPointerMove={(event) => {
              if (dragging.current) pick(event);
            }}
            onPointerUp={() => {
              dragging.current = false;
            }}
            onPointerCancel={() => {
              dragging.current = false;
            }}
          >
            <rect class="edge-hit" x="-34" y="-22" width="68" height="46" />
            <rect class="edge-pill" x="-23" y="-14" width="46" height="28" rx="6" />
            <text y="5" text-anchor="middle">
              /{prefix}
            </text>
          </g>
        </>
      ) : null}

      {shown.facts ? (
        <g class="facts" opacity={blockIn(from).facts ? 1 : round(clamp((t - 0.5) * 2))}>
          {facts.map(([name, value], i) => {
            const x = wide ? i * 196 : (i % 2) * 180;
            const y = rowsEnd + (wide ? 18 : 12) + (wide ? 0 : Math.floor(i / 2) * 42);
            return (
              <g key={name}>
                <text class="fact-name" x={x} y={y}>
                  {name}
                </text>
                <text class="fact-value" x={x} y={y + (wide ? 23 : 18)}>
                  {value}
                </text>
              </g>
            );
          })}
        </g>
      ) : null}
    </svg>
  );
}
