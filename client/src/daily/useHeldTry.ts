import { useCallback, useRef, type RefObject } from 'react';
import type { Challenge } from './challenge';
import type { PersistOutcome, SavedTry } from './history';
import type { PlayInput, TryScore } from './playMachine';
import { scoreRun, tryScoreOf } from './templates';

/** A try scored and saved when Run was pressed, waiting to be shown when its run ends. */
export type HeldTry = { score: TryScore; tries: SavedTry[]; outcome: PersistOutcome };

type HeldSlot = { status: 'idle' } | { status: 'pending'; runId: number; result: Promise<HeldTry> };

/**
 * Pressing Run uses the try: `hold` scores and saves it at once, so a reload mid-run can't
 * hand it back. `held(runId)` gives what the save did for the page to show once the run ends
 * (rejecting when no matching try was held), and `releaseHeld(runId)` clears the slot.
 */
export const useHeldTry = (
  challenge: Challenge,
  /** The tries this tab shows as saved; the held try is saved after them. */
  savedTries: RefObject<SavedTry[]>,
  onRecordTries: (tries: SavedTry[]) => Promise<PersistOutcome>
) => {
  const slot = useRef<HeldSlot>({ status: 'idle' });

  const hold = (runId: number, input: PlayInput): Promise<HeldTry> => {
    const before = savedTries.current;
    const next = scoreRun(challenge, input).then(async (evaluation) => {
      const score = tryScoreOf(challenge, evaluation);
      const tries = [...before, { input, score }];
      return { score, tries, outcome: await onRecordTries(tries) };
    });
    // Reported when the run ends; until then a failed score must not count as unhandled.
    next.catch(() => {});
    slot.current = { status: 'pending', runId, result: next };
    return next;
  };

  /** Shows `result` at `runId`'s end: a try another tab ran, scored and saved. */
  const follow = (runId: number, result: Promise<HeldTry>) => {
    result.catch(() => {});
    slot.current = { status: 'pending', runId, result };
  };

  const held = useCallback(
    (runId: number): Promise<HeldTry> =>
      slot.current.status === 'pending' && slot.current.runId === runId
        ? slot.current.result
        : Promise.reject(new Error(`No try was held for run ${runId}.`)),
    []
  );

  const releaseHeld = useCallback((runId: number) => {
    if (slot.current.status === 'pending' && slot.current.runId === runId) {
      slot.current = { status: 'idle' };
    }
  }, []);

  return { hold, follow, held, releaseHeld };
};
