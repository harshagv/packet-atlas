import { LayersStage } from './LayersStage';
import { MapStage } from './MapStage';
import { SequenceStage } from './SequenceStage';
import type { StageProps } from './shared';

/** Picks the renderer for a stage. Add a new stage kind here. */
export function Stage(props: StageProps) {
  switch (props.view.stage.kind) {
    case 'layers':
      return <LayersStage {...props} />;
    case 'map':
      return <MapStage {...props} />;
    case 'sequence':
      return <SequenceStage {...props} />;
  }
}
