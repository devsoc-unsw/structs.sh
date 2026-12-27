// Checkpoint 1a.2 properties for the visualiser shell's transport bar and code
// panel. The predicates live in playbackChecks.ts, which is unit tested in Node.
import { always, eventually } from '@antithesishq/bombadil';
import { codePanelCell, playbackCell } from './extractors.ts';
import {
  hasPlaybackSettledOrProgressed,
  isCodePanelConsistent,
  isCompletedPlaybackAtEnd,
  isTransportConsistent,
} from './playbackChecks.ts';

/** Readout, play button, transport buttons, slider and speed agree with each other. */
export const transportConsistent = always(() => isTransportConsistent(playbackCell.current));

/** The code listing, its highlighted line and the narration follow the transport. */
export const codePanelConsistent = always(() =>
  isCodePanelConsistent(codePanelCell.current, playbackCell.current),
);

/** A completed run shows its last step with the slider at the end. */
export const completedPlaybackAtEnd = always(() =>
  isCompletedPlaybackAtEnd(playbackCell.current),
);

/** While playing, the slider moves or playback stops within 8 seconds. */
export const playingMakesProgress = always(() => {
  const current = playbackCell.current;
  if (current.kind !== 'present' || current.status !== 'playing') return true;
  const startSlider = current.sliderValue;
  return eventually(() => hasPlaybackSettledOrProgressed(startSlider, playbackCell.current)).within(
    8,
    'seconds',
  );
});
