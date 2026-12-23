import { clamp, ease, lerp, round } from '../motion';
import { stateAt } from '../state';
import type { LayerId, SceneState, Track, WaterfallStage as Spec } from '../types';
import { amount } from './GaugesStage';
import type { StageProps } from './shared';

/*
  One request as a waterfall. A scene gives only the times at which each step ends, the
  way curl reports them. Where a bar begins, how long it is and how far the axis goes
  are worked out from these, so the bars can never disagree with the numbers.
*/

const WIDE = { w: 1000, head: 56, row: 50, bar: 24, left: 152, right: 640, length: 740, timer: 778 };
const NARROW = { w: 358, head: 46, row: 66, bar: 18, left: 1, right: 357 };

export interface Phase {
  id: string;
  name: string;
  timer: string;
  layer: LayerId;
  /** Milliseconds since the start of the request. */
  from: number;
  to: number;
  /** The part of it that is one round trip through the network. */
  trip: number;
  bad: boolean;
}

/** The steps that have happened, each beginning where the one before it ended. */
export function phasesOf(stage: Spec, state: SceneState): Phase[] {
  let from = 0;
  return stage.phases.flatMap((spec) => {
    const timer = state.timers[spec.id];
    if (!timer) return [];
    const phase = { ...spec, from, to: timer.at, trip: timer.trip ?? 0, bad: timer.tone === 'bad' };
    from = timer.at;
    return [phase];
  });
}

/** The end of the axis: the whole request, known from the last step of the story. */
const totalOf = (stage: Spec, track: Track): number => phasesOf(stage, stateAt(track, track.steps.length - 1)).at(-1)?.to ?? 1;

/** Round numbers from 0 up to `max`, seven at most. */
export function ticksFor(max: number): number[] {
  const rough = max / 6;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((n) => n * power >= rough) ?? 10) * power;
  return Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
}

/** 5022 as "5.022", the way curl prints it but without the zeros at the end. */
export const seconds = (ms: number): string => (Math.round(ms) / 1000).toFixed(3);

export function WaterfallStage({ view, track, sample, layout, label }: StageProps) {
  const stage = view.stage as Spec;
  const { from, to, t } = sample;
  const wide = layout === 'wide';
  const g = wide ? WIDE : NARROW;
  const max = totalOf(stage, track) * 1.01;
  const x = (ms: number): number => lerp(g.left, g.right, ms / max);
  const phases = phasesOf(stage, to);
  const known = new Set(Object.keys(from.timers));
  const fresh = sample.index === 0 ? [] : phases.filter((p) => !known.has(p.id));
  // New bars are drawn one after another, as one line of time.
  const start = fresh[0]?.from ?? 0;
  const now = fresh.length > 0 ? lerp(start, fresh.at(-1)?.to ?? 0, ease(t)) : Infinity;
  const active = new Set(t >= 0.5 ? sample.step.focus?.actors : undefined);
  const h = g.head + stage.phases.length * g.row + (wide ? 44 : 58);
  const foot = g.head + stage.phases.length * g.row;

  return (
    <svg class={`stage stage-${layout} waterfall`} viewBox={`0 0 ${g.w} ${h}`} role="img" aria-label={label}>
      {wide ? (
        <g class="fall-head">
          <text x="0" y="16">
            Step
          </text>
          <text x={WIDE.left} y="16">
            Milliseconds since the start
          </text>
          <text x={WIDE.length} y="16" text-anchor="end">
            It took
          </text>
          <text x={WIDE.timer} y="16">
            curl -w, in seconds since the start
          </text>
        </g>
      ) : (
        <text class="fall-head" x="0" y="13">
          Milliseconds since the start
        </text>
      )}
      {ticksFor(max).map((v) => (
        <g key={v} class="tick">
          <path d={`M${round(x(v))} ${g.head - 6}V${foot}`} />
          <text x={round(x(v))} y={g.head - 12} text-anchor={v === 0 ? 'start' : x(v) > g.right - 20 ? 'end' : 'middle'}>
            {amount(v)}
          </text>
        </g>
      ))}

      {stage.phases.map((spec, i) => {
        const phase = phases.find((p) => p.id === spec.id);
        const y = g.head + i * g.row;
        const barY = wide ? y + (g.row - g.bar) / 2 : y + 23;
        const end = phase ? Math.min(phase.to, now) : 0;
        const begun = phase !== undefined && (now === Infinity || now > phase.from);
        const trip = phase ? Math.min(phase.trip, end - phase.from) : 0;
        const done = phase !== undefined && end >= phase.to - 0.01;
        const width = phase ? x(end) - x(phase.from) : 0;
        const text = wide ? barY + 17 : y + 15;
        return (
          <g key={spec.id} class={`fall l-${spec.layer}${active.has(spec.id) ? ' on' : ''}${phase?.bad ? ' bad' : ''}${begun ? '' : ' ahead'}`}>
            {active.has(spec.id) ? <rect class="fall-row" x={wide ? -8 : 0} y={y + 2} width={wide ? 1008 : 358} height={g.row - 4} rx="5" /> : null}
            <text class="fall-name" x={wide ? 0 : 4} y={text}>
              {spec.name}
            </text>
            {phase && begun ? (
              <>
                {wide && done && i < phases.length - 1 ? <path class="fall-drop" d={`M${round(x(phase.to))} ${barY + g.bar}V${barY + g.row}`} opacity={round(clamp((t - 0.6) / 0.4))} /> : null}
                <rect class="fall-rest" x={round(x(phase.from))} y={barY} width={round(Math.max(1.5, width))} height={g.bar} rx={width > 8 ? 3 : 0} />
                {trip > 0 ? <rect class="fall-trip" x={round(x(phase.from) + 1)} y={barY + 1} width={round(Math.max(0, x(phase.from + trip) - x(phase.from) - 2))} height={g.bar - 2} rx="2" /> : null}
                <text class="fall-length" x={wide ? WIDE.length : 354} y={text} text-anchor="end">
                  {amount(Math.round(end - phase.from))} ms{phase.bad && done ? (wide ? ' !' : ', too long') : ''}
                </text>
              </>
            ) : null}
            <text class="fall-timer" x={wide ? WIDE.timer : 4} y={wide ? text : y + 56}>
              {spec.timer}
            </text>
            <text class="fall-value" x={wide ? WIDE.w : 354} y={wide ? text : y + 56} text-anchor="end">
              {done ? seconds(phase.to) : '…'}
            </text>
          </g>
        );
      })}

      <g class="fall-key l-l4">
        <rect class="fall-rest" x={wide ? WIDE.left : 1} y={foot + 15} width="26" height="14" rx="3" />
        <rect class="fall-trip" x={(wide ? WIDE.left : 1) + 1} y={foot + 16} width="24" height="12" rx="2" />
        <text x={(wide ? WIDE.left : 1) + 34} y={foot + 27}>
          Outlined: one round trip through the network
        </text>
        <rect class="fall-rest" x={wide ? 488 : 1} y={wide ? foot + 15 : foot + 37} width="26" height="14" rx="3" />
        <text x={(wide ? 488 : 1) + 34} y={wide ? foot + 27 : foot + 49}>
          Solid: work, waiting or data
        </text>
      </g>
    </svg>
  );
}
