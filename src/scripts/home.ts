import { clamp } from '../engine/motion';
import { alongPath, frameAt, lay, NARROW, nameSpot, PATH_V, pillar, slabsOf, slotOf, spot, STILL_TEXT, TRAFFIC, WIDE, type Projection } from '../lib/atlas';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const inside = <T extends Element>(root: Element, selector: string): T[] => [...root.querySelectorAll<T>(selector)];

/* ------------------------------------------------------- the five maps */

/** Moves one of the two drawings to a moment in the story. */
function painter(svg: SVGSVGElement, base: Projection): (ms: number, tiltX: number, tiltY: number) => string {
  const sheets = inside<SVGGElement>(svg, '.sheet').map((el) => ({ el, level: Number(el.dataset['level']), flat: el.querySelector('.flat') }));
  const slots = new Map(inside<SVGGElement>(svg, '.slot').map((el) => [Number(el.dataset['slot']), el]));
  const pillars = inside<SVGPathElement>(svg, '.pillar').map((el) => ({ el, u: Number(el.dataset['u']), below: Number(el.dataset['below']) }));
  const places = inside<SVGGElement>(svg, '.place').map((el) => ({ el, u: Number(el.dataset['u']), stops: el.dataset['stops']?.split(' ') ?? [] }));
  const slabs = new Map(inside<SVGGElement>(svg, '[data-slab]').map((el) => [el.dataset['slab'] ?? '', el]));
  const dots = inside<SVGCircleElement>(svg, '[data-traffic]').map((el) => ({ el, dot: TRAFFIC[Number(el.dataset['traffic'])] }));
  const packet = svg.querySelector('.traveller');
  const text = packet?.querySelector('text');
  let tilt = '';

  return (ms, tiltX, tiltY) => {
    const p: Projection = { ...base, vx: base.vx + tiltX * 0.1, uy: base.uy + tiltY * 0.03, vy: base.vy - tiltY * 0.05 };
    const turned = `${tiltX} ${tiltY}`;
    if (turned !== tilt) {
      tilt = turned;
      for (const { flat, level } of sheets) flat?.setAttribute('transform', lay(p, level));
      for (const { el, u, below } of pillars) el.setAttribute('d', pillar(p, u, below));
      for (const { el, u } of places) {
        const { x, y } = nameSpot(p, u);
        el.setAttribute('transform', `translate(${x} ${y})`);
      }
    }

    const frame = frameAt(ms);
    const slot = slotOf(frame.level);
    if (packet && packet.parentNode !== slots.get(slot)) slots.get(slot)?.append(packet);
    const now = new Map(slabsOf(frame).map((s) => [s.layer as string, s]));
    for (const [layer, el] of slabs) {
      const slab = now.get(layer);
      el.setAttribute('opacity', String(slab?.alpha ?? 0));
      if (!slab) continue;
      const { x, y } = spot(p, frame.u, PATH_V, slab.level, slab.lift);
      el.setAttribute('transform', `translate(${x} ${y})`);
    }
    if (text) text.textContent = frame.answered ? '200 OK' : 'GET /';
    for (const { el, level } of sheets) el.classList.toggle('lit', level === slot);
    for (const { el, stops } of places) el.classList.toggle('on', frame.at !== undefined && stops.includes(frame.at));
    for (const { el, u } of pillars) el.classList.toggle('on', Math.abs(u - frame.u) < 1);
    for (const { el, dot } of dots) {
      if (!dot) continue;
      const [cu, cv] = alongPath(dot.path, (ms % dot.ms) / dot.ms);
      el.setAttribute('cx', String(cu));
      el.setAttribute('cy', String(cv));
    }
    return frame.says;
  };
}

const atlas = document.getElementById('atlas');
const play = document.getElementById('atlas-play');
const says = document.getElementById('atlas-says');
if (atlas && play && says) {
  const label = play.querySelector('span');
  const drawings = inside<SVGSVGElement>(atlas, '.atlas-svg').map((svg) => ({ svg, paint: painter(svg, svg.dataset['projection'] === 'wide' ? WIDE : NARROW) }));
  let wanted = !calm.matches;
  let seen = false;
  let frame = 0;
  let last = 0;
  let clock = 0;
  const aim = { x: 0, y: 0 };
  const tilt = { x: 0, y: 0 };

  const draw = (now: number): void => {
    // A tab that was asleep must not jump ahead.
    clock += Math.min(now - last, 100);
    last = now;
    for (const axis of ['x', 'y'] as const) tilt[axis] = Math.round((tilt[axis] + (aim[axis] - tilt[axis]) * 0.07) * 1e4) / 1e4;
    const shown = drawings.find(({ svg }) => svg.getClientRects().length > 0);
    const text = shown?.paint(clock, tilt.x, tilt.y);
    if (text && says.textContent !== text) says.textContent = text;
    frame = requestAnimationFrame(draw);
  };
  const update = (): void => {
    const run = wanted && seen;
    atlas.classList.toggle('moving', wanted);
    if (label) label.textContent = wanted ? 'Pause' : 'Play';
    if (run && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(draw);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  play.addEventListener('click', () => {
    wanted = !wanted;
    if (wanted) atlas.classList.add('started');
    update();
  });
  calm.addEventListener('change', () => {
    wanted = !calm.matches;
    atlas.classList.toggle('started', wanted);
    if (!wanted) says.textContent = STILL_TEXT;
    update();
  });
  new IntersectionObserver(([entry]) => {
    seen = entry?.isIntersecting ?? false;
    update();
  }).observe(atlas);
  atlas.classList.toggle('started', wanted);
  update();

  // The maps lean a little towards the pointer.
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const area = atlas.closest('section') ?? atlas;
    area.addEventListener('pointermove', (event) => {
      if (calm.matches) return;
      const box = atlas.getBoundingClientRect();
      aim.x = clamp(((event as PointerEvent).clientX - box.left) / box.width, 0, 1) * 2 - 1;
      aim.y = clamp(((event as PointerEvent).clientY - box.top) / box.height, 0, 1) * 2 - 1;
    });
    area.addEventListener('pointerleave', () => {
      aim.x = 0;
      aim.y = 0;
    });
  }

  for (const link of inside<HTMLAnchorElement>(atlas, '[data-layer]')) {
    const level = inside(atlas, '[data-layer]').indexOf(link);
    const choose = (on: boolean) => () => {
      atlas.classList.toggle('choosing', on);
      for (const sheet of inside<SVGGElement>(atlas, '.sheet')) sheet.classList.toggle('chosen', on && Number(sheet.dataset['level']) === level);
    };
    for (const name of ['pointerenter', 'focus']) link.addEventListener(name, choose(true));
    for (const name of ['pointerleave', 'blur']) link.addEventListener(name, choose(false));
  }
}

/* ---------------------------------------------------- choose a fault */

const breaker = document.getElementById('breaker');
if (breaker) {
  const status = document.getElementById('fault-status');
  const show = (id: string, tell: boolean): void => {
    for (const panel of inside<HTMLElement>(breaker, '[data-fault]')) {
      const on = panel.dataset['fault'] === id;
      panel.classList.toggle('on', on);
      if (on && tell && status) status.textContent = panel.dataset['summary'] ?? '';
    }
  };
  const chosen = (): string => breaker.querySelector<HTMLInputElement>('input:checked')?.value ?? '';
  // Browsers bring back an earlier choice after a reload.
  show(chosen(), false);
  breaker.addEventListener('change', () => show(chosen(), true));
}

/* ------------------------- drawings that play once, when they are reached */

for (const id of ['breaker', 'route-map']) {
  const box = document.getElementById(id);
  if (!box || calm.matches || box.getBoundingClientRect().top < innerHeight * 0.8) continue;
  box.classList.add('waiting');
  const watch = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      box.classList.remove('waiting');
      watch.disconnect();
    },
    { rootMargin: '0px 0px -22% 0px' },
  );
  watch.observe(box);
}
