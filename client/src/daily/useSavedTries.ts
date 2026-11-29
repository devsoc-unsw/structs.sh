import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Challenge } from './challenge';
import { extendsExisting, sameTries, type PersistOutcome, type SavedTry } from './history';
import { MAX_TRIES, PlayEvent, PlayInput, PlayState } from './playMachine';
import { valuesForInput } from './templates';
import { HeldTry, useHeldTry } from './useHeldTry';

/** External history detected from another tab waiting to be applied once no run is active. */
export type ExternalSync = { status: 'idle' } | { status: 'pending'; tries: SavedTry[] };

type SaveStatus = 'ok' | 'failed';

/** What the page gives `Play` to resume, save, and sync today's tries. */
export type SavedTriesProps = {
  /** Tries saved from an earlier visit today, resumed on load. */
  initialTries: SavedTry[];
  /** Tries updated from storage outside this tab, applied once the run is idle. */
  externalSync: ExternalSync;
  /** Marks a pending `externalSync` as handled. */
  onAcknowledgeSync: () => void;
  /** Saves every try so far under a cross-tab lock and reports the persistence outcome. */
  onRecordTries: (tries: SavedTry[]) => Promise<PersistOutcome>;
  /** Called when a try saved at Run is shown at its run's end, so the page catches up. */
  onTriesShown: () => void;
  /** Restores the editor input when another tab's completion freezes this challenge. */
  onRestoreInput: (input: PlayInput) => void;
};

type SavedTriesOptions = SavedTriesProps & {
  challenge: Challenge;
  play: PlayState;
  dispatch: (event: PlayEvent) => void;
  /** Draws values on the stages, as for the last try another tab finished the challenge with. */
  draw: (values: number[]) => void;
};

/**
 * Keeps the tries `Play` shows in step with what is saved. `hold` saves a try when Run is
 * pressed; its run's end shows what the save did. Tries another tab saved are shown once no
 * run is playing. `saveFailed` is true while the latest try couldn't be saved.
 */
export const useSavedTries = ({
  challenge,
  play,
  dispatch,
  draw,
  initialTries,
  externalSync,
  onAcknowledgeSync,
  onRecordTries,
  onTriesShown,
  onRestoreInput,
}: SavedTriesOptions) => {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('ok');
  const savedTries = useRef(initialTries);

  const applySynced = useEffectEvent((tries: SavedTry[]) => {
    savedTries.current = tries;
    setSaveStatus('ok');
    if (tries.length >= MAX_TRIES) {
      const finalInput = tries.at(-1)?.input;
      if (finalInput) {
        onRestoreInput(finalInput);
        draw(valuesForInput(challenge, finalInput));
      }
    }
    dispatch({ type: 'synced', scores: tries.map((saved) => saved.score) });
  });

  const { hold, follow, held, releaseHeld } = useHeldTry(challenge, savedTries, onRecordTries);
  const showHeld = useEffectEvent(({ score, tries, outcome }: HeldTry) => {
    if (outcome.status === 'synced') {
      applySynced(outcome.tries);
    } else {
      setSaveStatus(outcome.status === 'failed' ? 'failed' : 'ok');
      savedTries.current = outcome.status === 'saved' ? outcome.tries : tries;
      dispatch({ type: 'scored', score });
    }
    onTriesShown();
  });

  useEffect(() => {
    if (externalSync.status !== 'pending') return;
    if (play.stage === 'running' || play.stage === 'scoring') return;
    onAcknowledgeSync();
    if (sameTries(externalSync.tries, savedTries.current)) {
      setSaveStatus('ok');
      return;
    }
    if (externalSync.tries.length > 0 && extendsExisting(externalSync.tries, savedTries.current)) {
      return;
    }
    applySynced(externalSync.tries);
  }, [externalSync, play.stage, onAcknowledgeSync]);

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

  return { saveFailed: saveStatus === 'failed', hold, follow };
};
