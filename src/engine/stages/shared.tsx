import { ICONS } from '../icons';
import { round } from '../motion';
import type { Sample } from '../state';
import type { IconName, LayoutName, Track, View } from '../types';

export interface StageProps {
  view: View;
  track: Track;
  sample: Sample;
  layout: LayoutName;
  /** Prefix that keeps ids unique when several drawings share a page. */
  uid: string;
  label: string;
  /** Pointer shortcut to the inspector. Keyboard users have it as a button. */
  onInspect?: ((id: string) => void) | undefined;
  /** The prefix the reader has chosen in place of the one in the step. */
  prefix?: number | undefined;
  onPrefix?: ((prefix: number) => void) | undefined;
}

interface IconProps {
  name: IconName;
  x: number;
  y: number;
  size: number;
}

export function Icon({ name, x, y, size }: IconProps) {
  return (
    <path
      class="icon"
      d={ICONS[name]}
      transform={`translate(${round(x)} ${round(y)}) scale(${round(size / 24)})`}
    />
  );
}

/** Diagonal lines for "you cannot read this". */
export function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <path class="hatch" d="M0 0V7" />
    </pattern>
  );
}

export function Lock({ x, y }: { x: number; y: number }) {
  return (
    <path
      class="lock"
      transform={`translate(${round(x)} ${round(y)})`}
      d="M2.2 5.4V3.6a2.8 2.8 0 0 1 5.6 0v1.8 M1 5.4h8v6H1z"
    />
  );
}
