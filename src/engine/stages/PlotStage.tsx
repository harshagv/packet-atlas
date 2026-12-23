import { clamp, ease, lerp, round } from '../motion';
import type { CurveState, PlotStage as Spec } from '../types';
import type { StageProps } from './shared';

/* One value over time. Lines are told apart by dash and weight as well as colour. */

const SIZE = {
  wide: { w: 1000, h: 430, l: 58, r: 16, t: 46, b: 52, legend: 1 },
  narrow: { w: 358, h: 372, l: 34, r: 8, t: 84, b: 44, legend: 3 },
};

/** The points on screen part-way through a step: old ones move, new ones arrive in order. */
function visible(before: CurveState | undefined, after: CurveState, t: number): [number, number][] {
  const old = before?.points ?? [];
  const p = ease(t);
  const shown = lerp(old.length, after.points.length, p);
  const points: [number, number][] = [];
  after.points.forEach(([x, y], i) => {
    const a = old[i];
    if (a) points.push([lerp(a[0], x, p), lerp(a[1], y, p)]);
    else if (i < shown) points.push([x, y]);
    else if (i - 1 < shown && points.length > 0 && i === points.length) {
      const last = after.points[i - 1];
      const part = shown - (i - 1);
      if (last && part > 0 && part < 1) points.push([lerp(last[0], x, part), lerp(last[1], y, part)]);
    }
  });
  return points;
}

export function PlotStage({ view, sample, layout, label }: StageProps) {
  const { x: xAxis, y: yAxis } = view.stage as Spec;
  const wide = layout === 'wide';
  const g = SIZE[layout];
  const { from, to, t } = sample;
  const x = (v: number): number => lerp(g.l, g.w - g.r, v / xAxis.max);
  const y = (v: number): number => lerp(g.h - g.b, g.t, v / yAxis.max);
  const curves = Object.entries(to.curves);
  let legendX = g.l;

  return (
    <svg class={`stage stage-${layout} plot`} viewBox={`0 0 ${g.w} ${g.h}`} role="img" aria-label={label}>
      {yAxis.ticks.map((v) => (
        <g key={v} class="tick">
          <path d={`M${g.l} ${round(y(v))}H${g.w - g.r}`} />
          <text x={g.l - 8} y={round(y(v) + 4)} text-anchor="end">
            {v}
          </text>
        </g>
      ))}
      {xAxis.ticks.map((v) => (
        <text key={v} class="tick-x" x={round(x(v))} y={g.h - g.b + 19} text-anchor={v === 0 ? 'start' : v === xAxis.max ? 'end' : 'middle'}>
          {v}
        </text>
      ))}
      <text class="axis-name" x={g.w - g.r} y={g.h - 8} text-anchor="end">
        {xAxis.label}
      </text>
      <text class="axis-name" x={wide ? 0 : 0} y={g.t - 16}>
        {yAxis.label}
      </text>

      {curves.map(([id, curve], i) => {
        const at = wide ? { x: legendX + 150, y: 12 } : { x: 0, y: 10 + i * 17 };
        // Letters are about 7 units wide at this size. The gap forgives the rest.
        legendX += curve.label.length * 7 + 62;
        const alpha = from.curves[id] ? 1 : clamp(t * 2);
        return (
          <g key={id} class={`curve ${curve.look}${curve.look === 'main' ? ' l-l4' : ''}`} opacity={round(alpha)}>
            <path d={`M${at.x} ${at.y}h26`} />
            <text x={at.x + 34} y={at.y + 4.5}>
              {curve.label}
            </text>
            <path
              d={visible(from.curves[id], curve, t)
                .map(([px, py], n) => `${n === 0 ? 'M' : 'L'}${round(x(px))} ${round(y(py))}`)
                .join('')}
            />
          </g>
        );
      })}

      {curves
        .filter(([, c]) => c.look === 'main')
        .map(([id, curve]) => {
          const points = visible(from.curves[id], curve, t);
          const head = points.at(-1);
          return head ? (
            <g key={id} class="l-l4">
              {points.map(([px, py]) => (
                <circle key={`${px}`} class="point-hit" cx={round(x(px))} cy={round(y(py))} r="9">
                  <title>{`${Math.round(px)} ${xAxis.label}: ${Math.round(py)}`}</title>
                </circle>
              ))}
              <circle class="point" cx={round(x(head[0]))} cy={round(y(head[1]))} r="5" />
            </g>
          ) : null;
        })}

      {Object.entries(to.flags).map(([id, flag]) => {
        const alpha = from.flags[id] ? 1 : clamp((t - 0.6) / 0.4);
        const [dx, dy, anchor] = { left: [-12, 4, 'end'], right: [12, 4, 'start'], above: [0, -14, 'middle'], below: [0, 23, 'middle'] }[flag.side] as [
          number,
          number,
          'start' | 'middle' | 'end',
        ];
        return (
          <g key={id} class={`flag${flag.tone ? ` ${flag.tone}` : ''}`} transform={`translate(${round(x(flag.x))} ${round(y(flag.y))})`} opacity={round(alpha)}>
            {flag.tone === 'bad' ? <path class="cross" d="M-6 -6L6 6M6 -6L-6 6" /> : <circle r="4.5" />}
            <text x={dx} y={dy} text-anchor={anchor}>
              {flag.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
