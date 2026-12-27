// Checkpoint 3a.5 properties for playing back a run of today's crumb, as
// properties of a model (playPropertiesOf), so the playback spec (3a.5) and
// the toolbar keys spec (3a.7b) share them, as runRules.ts does for 3a.3's;
// it registers nothing. Those of 3a.3, and five about the toolbar: it lands
// where each action must, stays put while paused, moves while playing, shows
// the same view at the same place, and plays at the speed it says.
import { always, eventually } from '@antithesishq/bombadil';
import type { PlayModel } from './playReader.ts';
import { runPropertiesOf, settlesWithinOf } from './runRules.ts';

/** The playback spec's properties of a model, those of 3a.3 included; registers nothing until a spec exports them. */
export function playPropertiesOf(model: () => Omit<PlayModel, 'waitFor'>) {
  type Model = Omit<PlayModel, 'waitFor'>;
  const settlesWithin = settlesWithinOf(model);
  /** Whenever `differs` holds, it stops within the model's own limit at that moment, unless the subject `of` changes first. */
  const settlesInTime = (limit: (m: Model) => number, of: (m: Model) => string | null, differs: (m: Model) => boolean) =>
    always(() => {
      const current = model();
      if (!differs(current)) return true;
      const subject = of(current);
      return eventually(() => of(model()) !== subject || !differs(model())).within(limit(current), 'seconds');
    });
  return {
    ...runPropertiesOf(model),
    /**
     * The toolbar shows what its watch says (playbackWatch.ts): within 1s of each
     * action (Next with one stage, which plays to the next step: 2s plus 7s over
     * the speed, at most 11s; Run 2s, as the first may wait for the wasm) it has
     * landed where the action must land, and no part is off while a run is loaded.
     * A new action restarts it.
     */
    toolbarMatches: settlesInTime((m) => m.toolbarLimit, (m) => m.toolbarMove, (m) => m.toolbarDifference !== null),
    /** Once landed on paused or complete, nothing moves without an action: not the toolbar, and not the stages once settled. */
    pausedHolds: always(() => model().pausedMoved === null),
    /** While playing, the slider moves, or playback stops, within 3s: at every speed down to 0.25× it moves a tenth well within that. */
    playingMovesOn: settlesWithin(3, (m) => m.playingAt, (m) => m.playingAt !== null),
    /** The same place of a run looks the same each time, and as the slider goes up the step and every count but Margin never go down (placeMemory.ts). */
    samePlaceSameView: always(() => model().placeDifference === null),
    /** Within one run, one rate per unit of speed fits every stretch of playing, and no action that should only play moves the place on faster (speedRates.ts, playTrail.ts). */
    speedIsReal: always(() => model().ratesDifference === null),
  };
}
