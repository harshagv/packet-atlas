import { useEffect, useRef, useState } from 'preact/hooks';
import { describeStep } from './describe';
import { useLayout, useReducedMotion } from './hooks';
import { clamp, plateau } from './motion';
import { Slots } from './Slots';
import { sampleAt } from './state';
import type { Scene } from './types';
import './engine.css';

/**
 * The scroll-driven version of a scene. The captions are ordinary list items in the
 * page. This reads how far each one has scrolled and draws the picture to match. It
 * never changes how the page scrolls.
 */
export default function Journey({ scene, listId }: { scene: Scene; listId: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(0);
  const still = useReducedMotion();
  const layout = useLayout(box);
  const view = scene.views[0];
  const track = view.tracks[0];

  useEffect(() => {
    const list = document.getElementById(listId);
    const stage = box.current;
    if (!list || !stage) return undefined;
    const items = [...list.children] as HTMLElement[];
    let frame = 0;

    const read = (): void => {
      frame = 0;
      const drawing = stage.getBoundingClientRect();
      const beside = list.getBoundingClientRect().right <= drawing.left + 1;
      // Where the eye reads: beside the drawing, or in the space below it.
      const line = beside ? innerHeight / 2 : (drawing.bottom + innerHeight) / 2;
      const centres = items.map((item) => {
        const r = item.getBoundingClientRect();
        return r.top + r.height / 2;
      });
      const i = Math.max(0, centres.findLastIndex((c) => c <= line));
      const a = centres[i] ?? 0;
      const b = centres[i + 1];
      const raw = b === undefined ? i : i + clamp((line - a) / (b - a));
      const nearest = Math.round(raw);
      items.forEach((item, k) => item.classList.toggle('current', k === nearest));
      setPosition(still ? nearest : Math.floor(raw) + plateau(raw - Math.floor(raw)));
    };
    const queue = (): void => {
      if (!frame) frame = requestAnimationFrame(read);
    };

    list.classList.add('live');
    read();
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('scroll', queue);
      removeEventListener('resize', queue);
      list.classList.remove('live');
    };
  }, [listId, still, layout]);

  const sample = sampleAt(track, position);
  return (
    <div class="stage-box" ref={box}>
      <Slots
        view={view}
        track={track}
        sample={sample}
        layout={layout}
        uid="home"
        label={`${scene.question} ${sample.step.title}. ${describeStep(view, track, sample.index)}`}
      />
    </div>
  );
}
