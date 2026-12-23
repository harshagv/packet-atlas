import { clamp, ease, lerp, round } from '../motion';
import type { GaugesStage as Spec, LoadState, SceneState } from '../types';
import { Hatch, type StageProps } from './shared';

/*
  Three things that can run out, side by side. A bar grows towards its limit. What does
  not fit is drawn past the limit line. The share of real users that still get an answer
  is worked out from the bars, so a scene cannot claim something else.
*/

type Gauge = Spec['gauges'][number];

const WIDE = { w: 1000, h: 298, col: 306, gap: 41, bar: 46 };
const NARROW = { w: 358, row: 134, bar: 30 };
/** Where the limit sits on the bar. The rest is room for "too much". */
const LIMIT = 0.74;

export const usedShare = (gauge: Gauge, load: LoadState): number => (load.users + load.attack) / gauge.limit;

/** The part of the real users that gets past every gauge. A full one serves whoever comes, friend or foe. */
export function servedShare(stage: Spec, state: SceneState): number {
  return stage.gauges.reduce((least, gauge) => {
    const load = state.loads[gauge.id];
    return load ? Math.min(least, 1 / Math.max(1, usedShare(gauge, load))) : least;
  }, 1);
}

/** 400000 as "400,000". Written by hand so that server and browser always agree. */
export const amount = (n: number): string => {
  const [whole = '0', part] = String(Math.round(n * 10) / 10).split('.');
  return whole.replace(/\B(?=(\d{3})+$)/g, ',') + (part ? `.${part}` : '');
};

export function GaugesStage({ view, sample, layout, uid, label }: StageProps) {
  const stage = view.stage as Spec;
  const { from, to, t } = sample;
  const wide = layout === 'wide';
  const p = ease(t);
  const late = t >= 0.5;
  const hatch = `${uid}-attack`;
  const active = new Set(late ? sample.step.focus?.actors : undefined);
  const w = wide ? WIDE.col : NARROW.w;
  const barH = wide ? WIDE.bar : NARROW.bar;
  const h = wide ? WIDE.h : NARROW.row * stage.gauges.length + 78;
  const served = lerp(servedShare(stage, from), servedShare(stage, to), p);
  const foot = wide ? { x: 0, y: 234, w: WIDE.w } : { x: 0, y: h - 62, w: NARROW.w };

  return (
    <svg class={`stage stage-${layout} gauges`} viewBox={`0 0 ${wide ? WIDE.w : NARROW.w} ${h}`} role="img" aria-label={label}>
      <defs>
        <Hatch id={hatch} />
      </defs>
      {stage.gauges.map((gauge, i) => {
        const none: LoadState = { users: 0, attack: 0 };
        const b = to.loads[gauge.id] ?? none;
        const a = sample.index === 0 ? b : (from.loads[gauge.id] ?? none);
        const users = lerp(a.users, b.users, p);
        const attack = lerp(a.attack, b.attack, p);
        const shield = (late ? b : a).shield ?? false;
        const x = wide ? i * (WIDE.col + WIDE.gap) : 0;
        const y = wide ? 0 : i * NARROW.row;
        const top = y + (wide ? 58 : 38);
        const scale = (v: number): number => (v / gauge.limit) * LIMIT * w;
        const usersW = clamp(scale(users), 0, w);
        const attackW = clamp(scale(attack), 0, w - usersW);
        const over = (users + attack) / gauge.limit > 1.005;
        const edge = x + LIMIT * w;
        const under = top + barH;
        return (
          <g key={gauge.id} class={`gauge l-${gauge.layer}${active.has(gauge.id) ? ' on' : ''}${over ? ' over' : ''}`}>
            {wide && i > 0 ? <path class="gauge-next" d={`M${x - WIDE.gap + 8} ${top + barH / 2}h${WIDE.gap - 18}m-7 -6l7 6l-7 6`} /> : null}
            <text class="gauge-name" x={x} y={y + (wide ? 20 : 16)}>
              {gauge.name}
            </text>
            <text class="gauge-counts" x={wide ? x : x + w} y={y + (wide ? 41 : 16)} text-anchor={wide ? 'start' : 'end'}>
              {gauge.counts}
            </text>
            <rect class="gauge-track" x={x + 1} y={top} width={w - 2} height={barH} rx="5" />
            <rect class="gauge-spill" x={round(edge)} y={top + 1} width={round(x + w - 2 - edge)} height={barH - 2} />
            <rect class="gauge-users" x={x + 1} y={top + 1} width={round(Math.max(0, usersW - 2))} height={barH - 2} rx="4" />
            {attackW > 0.5 ? (
              <g class="gauge-attack">
                <rect x={round(x + usersW)} y={top + 1} width={round(attackW)} height={barH - 2} rx="4" />
                <rect x={round(x + usersW)} y={top + 1} width={round(attackW)} height={barH - 2} rx="4" fill={`url(#${hatch})`} />
              </g>
            ) : null}
            <path class="gauge-limit" d={`M${round(edge)} ${top - 5}v${barH + 10}`} />
            <text class="gauge-value" x={x} y={under + 20}>
              {amount(users + attack)} of {amount(gauge.limit)} {gauge.unit}
            </text>
            <text class="gauge-state" x={x + w} y={under + 20} text-anchor="end">
              {over ? 'too much' : 'fine'}
            </text>
            <g class={`shield${shield ? ' up' : ''}`} transform={`translate(${x} ${under + (wide ? 40 : 28)})`}>
              <rect x="1" y="1" width={w - 2} height={wide ? 46 : 26} rx="6" />
              <path class="shield-icon" d="M8 1L14 3.4V8.2C14 11.8 11.4 14 8 15.4C4.6 14 2 11.8 2 8.2V3.4Z" transform={`translate(10 ${wide ? 15 : 5.5})`} />
              <text class="shield-name" x="34" y={wide ? 28 : 18}>
                {gauge.shield}
              </text>
              <text class="shield-state" x={w - 12} y={wide ? 28 : 18} text-anchor="end">
                {shield ? 'on' : 'off'}
              </text>
            </g>
          </g>
        );
      })}
      <g class={`served${served < 0.95 ? ' bad' : ''}`}>
        <text class="served-name" x={foot.x} y={foot.y}>
          Real users who get an answer
        </text>
        <text class="served-value" x={foot.x + foot.w} y={foot.y} text-anchor="end">
          {served > 0 && served < 0.01 ? 'under 1' : Math.round(served * 100)}%
        </text>
        <rect class="served-track" x="1" y={foot.y + 12} width={foot.w - 2} height="14" rx="4" />
        <rect class="served-fill" x="1" y={foot.y + 12} width={round(Math.max(2, (foot.w - 2) * served))} height="14" rx="4" />
        <text class="served-key" x="0" y={foot.y + (wide ? 50 : 48)}>
          {wide ? 'Solid: real users. Striped: attack. The upright line is the limit. The numbers are invented.' : 'Solid: real users. Striped: attack. Line: limit. Invented numbers.'}
        </text>
      </g>
    </svg>
  );
}
