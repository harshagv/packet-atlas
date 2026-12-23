import { Component } from 'preact';
import { Stage } from './stages/Stage';
import type { StageProps } from './stages/shared';
import type { LayoutName } from './types';

type SlotProps = Omit<StageProps, 'uid'> & { uid: string; active: boolean };

/** Skips all work while its layout is hidden. */
class Slot extends Component<SlotProps> {
  override shouldComponentUpdate(next: SlotProps): boolean {
    return next.active;
  }

  override render({ uid, layout, view, track, sample, label, onInspect, prefix, onPrefix }: SlotProps) {
    return <Stage {...{ view, track, sample, layout, label, onInspect, prefix, onPrefix }} uid={`${uid}-${layout}`} />;
  }
}

/**
 * Both layouts are in the HTML and CSS shows one of them, so the picture is right
 * before any script runs and nothing shifts when it does.
 */
export function Slots({ layout, ...rest }: Omit<StageProps, 'layout'> & { layout: LayoutName }) {
  return (
    <>
      <Slot {...rest} layout="wide" active={layout === 'wide'} />
      <Slot {...rest} layout="narrow" active={layout === 'narrow'} />
    </>
  );
}
