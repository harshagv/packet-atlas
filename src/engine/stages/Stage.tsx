import { BitsStage } from './BitsStage';
import { GaugesStage } from './GaugesStage';
import { LayersStage } from './LayersStage';
import { MapStage } from './MapStage';
import { PlotStage } from './PlotStage';
import { SequenceStage } from './SequenceStage';
import { StreamsStage } from './StreamsStage';
import { WaterfallStage } from './WaterfallStage';
import { WrapStage } from './WrapStage';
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
    case 'bits':
      return <BitsStage {...props} />;
    case 'plot':
      return <PlotStage {...props} />;
    case 'streams':
      return <StreamsStage {...props} />;
    case 'gauges':
      return <GaugesStage {...props} />;
    case 'wrap':
      return <WrapStage {...props} />;
    case 'waterfall':
      return <WaterfallStage {...props} />;
  }
}
