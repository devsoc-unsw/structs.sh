import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import type { Crumb } from './crumb';
import type { SavedTry } from './history';
import { MAX_TRIES, PlayEvent, PlayInput, PlayState } from './playMachine';
import type { HeldTry } from './useHeldTry';
import { stageRunOf, type StageRun } from './useStageRun';

/** What the page gives `Play` to resume, save, and sync today's tries. */
export type SavedTriesProps = {
  /** Today's saved tries: resumed on load, and shown once another tab has saved more of them. */
  storedTries: SavedTry[];
  /** Saves every try so far; false when they couldn't be saved. */
  onRecordTries: (tries: SavedTry[]) => Promise<boolean>;
  /** Called when a try saved at Run is shown at its run's end, so the page catches up. */
  onTriesShown: () => void;
  /** Restores the editor input when another tab's completion freezes this crumb. */
  onRestoreInput: (input: PlayInput) => void;
};

type SavedTriesOptions = SavedTriesProps & {
  crumb: Crumb;
  play: PlayState;
  dispatch: (event: PlayEvent) => void;
  /** Shows a try ended on the stages, as for the last try another tab finished the crumb with. */
  showEnded: (run: StageRun) => void;
  /** The tries this tab already shows as saved, shared with `useHeldTry`. */
  savedTries: RefObject<SavedTry[]>;
  held: (runId: number) => Promise<HeldTry>;
  releaseHeld: (runId: number) => void;
};

/**
 * Keeps the tries `Play` shows in step with what is saved. Tries another tab saved are shown once
 * no run is playing, and a held try's save result is shown at its run's end. `saveFailed` is true
 * while the latest try couldn't be saved.
 */
export const useSavedTries = ({
  crumb,
  play,
  dispatch,
  showEnded,
  savedTries,
  held,
  releaseHeld,
  storedTries,
  onTriesShown,
  onRestoreInput,
}: SavedTriesOptions) => {
  const [saveFailed, setSaveFailed] = useState(false);
  const busy = play.stage === 'running' || play.stage === 'scoring';

  const showStored = useEffectEvent((tries: SavedTry[]) => {
    if (tries.length <= savedTries.current.length) {
      if (saveFailed && JSON.stringify(tries) === JSON.stringify(savedTries.current)) {
        setSaveFailed(false);
      }
      return;
    }
    savedTries.current = tries;
    setSaveFailed(false);
    if (tries.length >= MAX_TRIES) {
      const finalInput = tries.at(-1)?.input;
      if (finalInput) {
        onRestoreInput(finalInput);
        showEnded(stageRunOf(crumb, finalInput));
      }
    }
    dispatch({ type: 'synced', scores: tries.map((saved) => saved.score) });
  });

  const showHeld = useEffectEvent(({ score, tries, saved }: HeldTry) => {
    setSaveFailed(!saved);
    savedTries.current = tries;
    dispatch({ type: 'scored', score });
    onTriesShown();
  });

  useEffect(() => {
    if (!busy) showStored(storedTries);
  }, [storedTries, busy]);

  useEffect(() => {
    if (play.stage !== 'scoring') return undefined;
    const { runId } = play;
    let cancelled = false;
    held(runId)
      .then((result) => {
        if (cancelled) return;
        releaseHeld(runId);
        showHeld(result);
      })
      .catch((error) => {
        console.error(error);
        if (cancelled) return;
        releaseHeld(runId);
        dispatch({ type: 'score-failed' });
      });
    return () => {
      cancelled = true;
    };
  }, [play, held, releaseHeld, dispatch]);

  return { saveFailed };
};
