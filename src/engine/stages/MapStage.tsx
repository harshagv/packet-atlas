import { clamp, ease, lerp, mix, round } from '../motion';
import type { Box, MapStage as Spec, PacketState, Point, SceneState } from '../types';
import { Icon, type StageProps } from './shared';

/* Boxes joined by links. Packets are small tokens that rest where a link meets a box. */

const TOKEN = { w: 50, h: 34 };
/** How far a resting token may reach into a box. More would cover its text. */
const REACH = 6;

/** A place on the edge of a box, moved out so that the token touches the box but hides nothing. */
function beside(p: Point, boxes: Box[]): Point {
  const near = 14;
  for (const b of boxes) {
    const alongX = p.x > b.x && p.x < b.x + b.w;
    const alongY = p.y > b.y && p.y < b.y + b.h;
    if (alongY && Math.abs(p.x - b.x) < near) return { x: b.x - TOKEN.w / 2 + REACH, y: p.y };
    if (alongY && Math.abs(p.x - b.x - b.w) < near) return { x: b.x + b.w + TOKEN.w / 2 - REACH, y: p.y };
    if (alongX && Math.abs(p.y - b.y) < near) return { x: p.x, y: b.y - TOKEN.h / 2 + REACH };
    if (alongX && Math.abs(p.y - b.y - b.h) < near) return { x: p.x, y: b.y + b.h + TOKEN.h / 2 - REACH };
  }
  return p;
}

interface Token {
  id: string;
  packet: PacketState;
  at: Point;
  alpha: number;
  route: [string, string] | null;
  lost: boolean;
}

const stopped = (packet: PacketState): boolean => packet.status === 'lost' || packet.status === 'dropped';

function tokensOf(from: SceneState, to: SceneState, t: number, place: (id: string) => Point): Token[] {
  const ids = [...new Set([...Object.keys(from.packets), ...Object.keys(to.packets)])];
  return ids.flatMap((id): Token[] => {
    const a = from.packets[id];
    const b = to.packets[id];
    if (a && !b) {
      const alpha = 1 - clamp(t / 0.25);
      return alpha > 0.01 ? [{ id, packet: a, at: place(a.at), alpha, route: null, lost: stopped(a) }] : [];
    }
    if (!b) return [];
    const start = a ? a.at : (b.from ?? b.at);
    const lost = b.status === 'lost';
    const progress = ease(clamp((t - 0.1) / 0.9)) * (lost && !a ? 0.55 : 1);
    return [
      {
        id,
        packet: b,
        at: lost && a?.status === 'lost' ? mix(place(b.from ?? b.at), place(b.at), 0.55) : mix(place(start), place(b.at), progress),
        alpha: a ? 1 : clamp(t / 0.15),
        route: start === b.at ? null : [start, b.at],
        lost: stopped(b) && t > 0.75,
      },
    ];
  });
}

export function MapStage({ view, sample, layout, label, onInspect }: StageProps) {
  const stage = view.stage as Spec;
  const { from, to, t } = sample;
  const wide = layout === 'wide';
  const size = stage.size[layout];
  const late = t >= 0.5;
  const now = late ? to : from;
  const clock = lerp(from.clock, to.clock, t);
  const place = (id: string): Point => stage.places[id]?.[layout] ?? { x: 0, y: 0 };
  const boxes = stage.actors.map((actor) => actor.box[layout]);
  const tokens = tokensOf(from, to, t, (id) => beside(place(id), boxes));
  const active = new Set(sample.step.focus?.actors);

  return (
    <svg class={`stage stage-${layout} map`} viewBox={`0 0 ${size.w} ${size.h}`} role="img" aria-label={label}>
      {stage.groups?.map((group) => {
        const b = group.box[layout];
        return (
          <g key={group.id} class="group">
            <rect x={b.x + 0.75} y={b.y + 0.75} width={b.w - 1.5} height={b.h - 1.5} rx="9" />
          </g>
        );
      })}

      {stage.links.map((link) => {
        const a = place(link.from);
        const b = place(link.to);
        const hot = tokens.find(({ route }) => route && route.includes(link.from) && route.includes(link.to));
        const blocked = now.links[link.id]?.blocked;
        return (
          <path
            key={link.id}
            class={`link${hot ? ` hot l-${hot.packet.layer ?? 'l7'}` : ''}${blocked ? ' blocked' : ''}`}
            d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
          />
        );
      })}

      {/* Names come after the links, so that a link never runs through one. */}
      {stage.groups?.map((group) => (
        <g key={group.id} class="group">
          <text x={group.box[layout].x + 14} y={group.box[layout].y + 22}>
            {group.name}
          </text>
        </g>
      ))}

      {stage.actors.map((actor) => {
        const b = actor.box[layout];
        const state = now.actors[actor.id];
        const pad = wide ? 16 : 10;
        const small = b.w < 130;
        const textX = small ? b.x + pad : b.x + pad + 30;
        const nameY = small ? b.y + 45 : b.y + 27;
        const roleY = nameY + 17;
        return (
          <g key={actor.id} class={`actor${active.has(actor.id) ? ' on' : ''}${state?.tone ? ` ${state.tone}` : ''}`}>
            <rect class="actor-box" x={b.x + 1} y={b.y + 1} width={b.w - 2} height={b.h - 2} rx="6" />
            <Icon name={actor.icon} x={b.x + pad - 2} y={b.y + (small ? 9 : 14)} size={22} />
            <text class="actor-name" x={textX} y={nameY}>
              {actor.name}
            </text>
            {actor.role ? (
              <text class="actor-role" x={textX} y={roleY}>
                {actor.role}
              </text>
            ) : null}
            {actor.knows?.map((line, i) => (
              <text key={line} class="actor-knows" x={b.x + pad} y={roleY + 22 + i * 16}>
                {line}
              </text>
            ))}
            {state?.note ? (
              <text class="actor-note" x={b.x + pad} y={b.y + b.h - 13}>
                {state.note}
              </text>
            ) : null}
          </g>
        );
      })}

      {stage.tables?.map((table) => {
        const b = table.box[layout];
        const rowH = wide ? 32 : 27;
        const headH = 24;
        const widths = table.widths[layout];
        const xs = widths.map((_, i) => b.x + widths.slice(0, i).reduce((sum, w) => sum + w * b.w, 0));
        const before = from.tables[table.id]?.rows ?? {};
        const after = to.tables[table.id]?.rows ?? {};
        const oldOrder = Object.keys(before);
        const newOrder = Object.keys(after);
        const ids = [...new Set([...oldOrder, ...newOrder])];
        const nothing = Object.keys(now.tables[table.id]?.rows ?? {}).length === 0;
        if (nothing && table.optional) return null;
        return (
          <g key={table.id} class="table">
            {table.columns.map((column, i) => (
              <text key={column} class="table-head" x={round((xs[i] ?? 0) + 6)} y={b.y + 15}>
                {column}
              </text>
            ))}
            <path class="table-rule" d={`M${b.x} ${b.y + headH - 1}h${b.w}`} />
            {nothing ? (
              <text class="table-empty" x={b.x + 6} y={b.y + headH + rowH / 2 + 4}>
                {table.empty}
              </text>
            ) : null}
            {ids.map((id) => {
              const a = before[id];
              const c = after[id];
              const row = (late ? c : a) ?? c ?? a;
              if (!row) return null;
              const i0 = a ? oldOrder.indexOf(id) : newOrder.indexOf(id);
              const i1 = c ? newOrder.indexOf(id) : oldOrder.indexOf(id);
              const y = b.y + headH + lerp(i0, i1, ease(t)) * rowH;
              const alpha = a && c ? 1 : c ? clamp((t - 0.5) / 0.4) : 1 - clamp((t - 0.5) / 0.4);
              const left = row.expires === undefined ? null : Math.max(0, Math.ceil(row.expires - clock));
              const tone = row.tone ?? (!a && c && late ? 'fresh' : '');
              const cells = left === null ? row.cells : [...row.cells, `${left} s`];
              return alpha < 0.01 ? null : (
                <g key={id} class={`row ${tone}`} opacity={round(alpha)}>
                  <rect x={b.x} y={round(y + 2)} width={b.w} height={rowH - 4} rx="4" />
                  {cells.map((cell, i) => (
                    <text key={i} x={round((xs[i] ?? 0) + 6)} y={round(y + rowH / 2 + 4)}>
                      {cell}
                    </text>
                  ))}
                </g>
              );
            })}
          </g>
        );
      })}

      {tokens.map(({ id, packet, at, alpha, lost }) => (
        <g
          key={id}
          class={`token l-${packet.layer ?? 'l7'}${packet.status ? ` ${packet.status}` : ''}`}
          transform={`translate(${round(at.x)} ${round(at.y)})`}
          opacity={round(alpha)}
          onClick={onInspect ? () => onInspect(id) : undefined}
        >
          {packet.outer ? <rect class="token-wrap" x={-TOKEN.w / 2 - 5} y={-TOKEN.h / 2 - 5} width={TOKEN.w + 10} height={TOKEN.h + 10} rx="11" /> : null}
          <rect class="token-ring" x={-TOKEN.w / 2} y={-TOKEN.h / 2} width={TOKEN.w} height={TOKEN.h} rx="8" />
          <rect class="token-fill" x="-21" y="-13" width="42" height="26" rx="5" />
          <text y="5" text-anchor="middle">
            {packet.tag}
          </text>
          {lost ? <path class="cross" d="M-8 -8L8 8M8 -8L-8 8" transform={`translate(${packet.outer ? 38 : 32} 0)`} /> : null}
        </g>
      ))}
    </svg>
  );
}
