import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { blockOf, formatCidr, parseAddress } from '../lib/cidr';
import { Rich } from './Caption';
import { describeStep, plain } from './describe';
import { MOVE_MS, useLayout, usePosition, useReducedMotion } from './hooks';
import { defaultPacket, Inspector } from './Inspector';
import { findTrack, findView, firstCursor, parseStepHash, stepHash } from './links';
import { readingTime } from './motion';
import { Slots } from './Slots';
import { sampleAt, stateAt } from './state';
import type { Cursor, Scene } from './types';
import './engine.css';

const SPEEDS = [1, 2, 0.5] as const;

const GLYPHS = {
  play: 'M5 3.5v11l9-5.5z',
  pause: 'M5 3.5h3v11H5z M10.5 3.5h3v11h-3z',
  back: 'M11.5 3.5L6 9l5.5 5.5',
  next: 'M6.5 3.5L12 9l-5.5 5.5',
  restart: 'M4.2 9a5 5 0 1 0 1.6-3.7 M4 3v3.2h3.2',
  link: 'M7.5 10.5l3-3 M8.5 5.2l1.3-1.3a3 3 0 0 1 4.3 4.3l-1.3 1.3 M9.5 12.8l-1.3 1.3a3 3 0 0 1-4.3-4.3l1.3-1.3',
};

function Glyph({ name }: { name: keyof typeof GLYPHS }) {
  const solid = name === 'play' || name === 'pause';
  return (
    <svg class={`glyph${solid ? ' solid' : ''}`} viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <path d={GLYPHS[name]} />
    </svg>
  );
}

export default function Player({ scene }: { scene: Scene }) {
  const root = useRef<HTMLDivElement>(null);
  const stageBox = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<Cursor>(() => firstCursor(scene));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [prefix, setPrefix] = useState<number | null>(null);
  const still = useReducedMotion();
  const layout = useLayout(stageBox);

  const view = findView(scene, cursor.view);
  const track = findTrack(view, cursor.track);
  const last = track.steps.length - 1;
  const index = Math.min(cursor.index, last);
  const step = track.steps[index];
  const position = usePosition(index, `${view.id}/${track.id}`, speed, still);
  const state = stateAt(track, index);
  const before = index > 0 ? stateAt(track, index - 1) : undefined;
  const packet = picked ?? defaultPacket(state, before, step?.focus?.packet);
  const uid = scene.id.toLowerCase();

  const move = useCallback((next: Partial<Cursor>) => {
    setPicked(null);
    setCopied(false);
    setPrefix(null);
    setCursor((now) => ({ ...now, ...next }));
  }, []);

  const go = useCallback(
    (to: number) => {
      setPlaying(false);
      move({ index: Math.max(0, Math.min(last, to)) });
    },
    [last, move],
  );

  // Links to a step, on arrival and while the page is open.
  useEffect(() => {
    const read = (): void => {
      const target = parseStepHash(scene, location.hash);
      if (!target) return;
      setPlaying(false);
      move(target);
      root.current?.closest('figure')?.scrollIntoView({ block: 'start' });
    };
    read();
    addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, [scene, move]);

  // Playback waits long enough to read each caption, then moves on.
  useEffect(() => {
    if (!playing || !step) return undefined;
    const wait = (still ? 0 : MOVE_MS) + readingTime(`${step.title} ${step.caption}`);
    const timer = setTimeout(() => {
      if (index >= last) setPlaying(false);
      else move({ index: index + 1 });
    }, wait / speed);
    return () => clearTimeout(timer);
  }, [playing, index, last, speed, still, step, move]);

  // Nothing plays while the reader cannot see it.
  useEffect(() => {
    if (!playing || !stageBox.current) return undefined;
    const stop = (): void => setPlaying(false);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting) stop();
    }, { threshold: 0.15 });
    observer.observe(stageBox.current);
    const hidden = (): void => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [playing]);

  const toggle = (): void => {
    if (!playing && index >= last) move({ index: 0 });
    setPlaying(!playing);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement;
    if (event.altKey || event.ctrlKey || event.metaKey || target.closest('input, select, textarea')) return;
    const action = {
      ArrowRight: () => go(index + 1),
      ArrowLeft: () => go(index - 1),
      Home: () => go(0),
      End: () => go(last),
    }[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const copy = async (): Promise<void> => {
    const url = new URL(location.href);
    url.hash = stepHash(scene, { view: view.id, track: track.id, index });
    try {
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
    } catch {
      // No clipboard access: put the link in the address bar instead.
      history.replaceState(null, '', url);
    }
  };

  // "Break it" cases can live in another view. Choosing one moves the reader there.
  const breaks = useMemo(
    () => scene.views.flatMap((v) => v.tracks.slice(1).map((t) => ({ view: v.id, track: t.id, label: t.label }))),
    [scene],
  );
  const works = view.tracks[0].id;
  const broken = track.id !== works;

  if (!step) return null;
  const hasPackets = ['layers', 'map', 'sequence', 'wrap'].includes(view.stage.kind);
  const adjustable = view.stage.kind === 'bits' && view.stage.adjustable === true && state.block.prefix !== undefined;
  const bits = prefix ?? state.block.prefix ?? 0;
  const block = adjustable ? blockOf({ address: parseAddress(state.block.address ?? '') ?? 0, prefix: bits }) : null;
  const label = `${scene.question} Step ${index + 1} of ${last + 1}: ${step.title}. ${plain(step.caption)} ${describeStep(view, track, index)}`;

  return (
    <div class={`player${broken ? ' broken' : ''}`} ref={root} onKeyDown={onKeyDown}>
      <div class="player-top needs-js">
        {scene.views.length > 1 ? (
          <fieldset class="segments">
            <legend>View</legend>
            {scene.views.map((v) => (
              <label key={v.id}>
                <input
                  type="radio"
                  name={`${uid}-view`}
                  checked={v.id === view.id}
                  onChange={() => {
                    setPlaying(false);
                    move({ view: v.id, track: v.tracks[0].id, index: 0 });
                  }}
                />
                <span>{v.label}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {breaks.length > 0 ? (
          <fieldset class="segments break-it">
            <legend>Break it</legend>
            <label>
              <input
                type="radio"
                name={`${uid}-break`}
                checked={!broken}
                onChange={() => {
                  setPlaying(false);
                  move({ track: works, index: 0 });
                }}
              />
              <span>{view.tracks[0].label}</span>
            </label>
            {breaks.map((b) => (
              <label key={`${b.view}/${b.track}`} class="bad">
                <input
                  type="radio"
                  name={`${uid}-break`}
                  checked={b.view === view.id && b.track === track.id}
                  onChange={() => {
                    setPlaying(false);
                    move({ view: b.view, track: b.track, index: 0 });
                  }}
                />
                <span>{b.label}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
      </div>

      <div class={`player-main${hasPackets ? '' : ' solo'}`}>
        <div class="player-stage">
          <div class="stage-box" ref={stageBox}>
            <Slots
              view={view}
              track={track}
              sample={sampleAt(track, position)}
              layout={layout}
              uid={uid}
              label={label}
              onInspect={(id) => {
                setPicked(id);
                setOpen(true);
              }}
              prefix={prefix ?? undefined}
              onPrefix={adjustable ? setPrefix : undefined}
            />
          </div>

          {block ? (
            <div class="adjust needs-js">
              <label for={`${uid}-prefix`}>Move the prefix yourself</label>
              <input id={`${uid}-prefix`} type="range" min="0" max="32" step="1" value={bits} aria-valuetext={`/${bits}`} onInput={(event) => setPrefix(Number(event.currentTarget.value))} />
              <output for={`${uid}-prefix`}>
                {formatCidr(block)}: {block.total.toLocaleString('en')} {block.total === 1 ? 'address' : 'addresses'}
              </output>
            </div>
          ) : null}

          <div class="player-bar needs-js">
            <button type="button" class="tool" aria-label="Previous step" title="Previous step" disabled={index === 0} onClick={() => go(index - 1)}>
              <Glyph name="back" />
            </button>
            <button type="button" class="tool main" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'}>
              <Glyph name={playing ? 'pause' : 'play'} />
            </button>
            <button type="button" class="tool" aria-label="Next step" title="Next step" disabled={index === last} onClick={() => go(index + 1)}>
              <Glyph name="next" />
            </button>
            <input
              class="scrub"
              type="range"
              min="0"
              max={last}
              step="1"
              value={index}
              aria-label="Step"
              aria-valuetext={`Step ${index + 1} of ${last + 1}: ${step.title}`}
              onInput={(event) => go(Number(event.currentTarget.value))}
            />
            <button type="button" class="tool" aria-label="Restart" title="Restart" onClick={() => go(0)}>
              <Glyph name="restart" />
            </button>
            <button
              type="button"
              class="tool speed"
              aria-label={`Speed ${speed} times. Change speed`}
              title="Change speed"
              onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length] ?? 1)}
            >
              {speed}×
            </button>
          </div>

          <div class="caption" aria-live="polite" aria-atomic="true">
            <p class="caption-title">
              <span class="caption-count">
                {index + 1}
                <span class="visually-hidden"> of </span>
                <span aria-hidden="true">/</span>
                {last + 1}
              </span>
              {step.title}
            </p>
            <p class="caption-text">
              <Rich text={step.caption} />
            </p>
          </div>
          <button type="button" class="copy-step needs-js" onClick={() => void copy()}>
            <Glyph name="link" />
            <span aria-live="polite">{copied ? 'Link copied' : 'Copy link to this step'}</span>
          </button>
        </div>

        {hasPackets ? <Inspector id={packet} state={state} before={before} open={open} onToggle={() => setOpen(!open)} bodyId={`${uid}-inspector`} /> : null}
      </div>
    </div>
  );
}
