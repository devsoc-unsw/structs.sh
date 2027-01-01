// @vitest-environment jsdom
import '@/test/setup';
import { useRef } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ListOperation } from '@/Services/crumbs/crumbs';
import { parseCrumb, type Crumb } from './crumb';
import type { SavedTry } from './history';
import type { PlayInput, PlayState } from './playMachine';
import { useHeldTry } from './useHeldTry';
import { useSavedTries } from './useSavedTries';

/**
 * B66: tries another tab saved reach this tab from storage alone (no BroadcastChannel). While tries
 * remain they only update the scores; once they use the last try, this tab freezes its editor on the
 * final try's input and shows that try's run ended on the stage, as a reload does, instead of drawing
 * its starting values with the counters at 0.
 */

const QUICKSORT_12 = parseCrumb({
  number: 12,
  template: 'quicksort-most-comparisons',
  values: [8, 1, 6, 3, 2, 7, 4, 5],
  fixed: [1, 4, 6],
  goal: 34,
  date: '2026-10-03',
});

const DRIFT_26 = parseCrumb({
  number: 26,
  template: 'linked-list-index-drift',
  start: [8, 3, 6, 1],
  target: [3, 6, 5, 1],
  goal: 6,
  date: '2026-11-26',
});

const arrangement = (values: number[]): PlayInput => ({ kind: 'arrangement', arrangement: values });
const operations = (ops: ListOperation[]): PlayInput => ({ kind: 'operations', operations: ops });

const QUICKSORT_TRIES: SavedTry[] = [
  { input: arrangement([8, 1, 5, 3, 2, 7, 4, 6]), score: 34 },
  { input: arrangement([5, 1, 8, 3, 2, 7, 4, 6]), score: 25 },
  { input: arrangement([6, 1, 8, 3, 2, 7, 4, 5]), score: 31 },
];
const DRIFT_FINAL_OPS: ListOperation[] = [
  { kind: 'delete', index: 0 },
  { kind: 'insert', value: 5, index: 2 },
];
const DRIFT_TRIES: SavedTry[] = [
  {
    input: operations([{ kind: 'delete', index: 0 }]),
    score: { kind: 'unsolved', reason: 'list is not the target' },
  },
  {
    input: operations([{ kind: 'delete', index: 1 }]),
    score: { kind: 'unsolved', reason: 'list is not the target' },
  },
  { input: operations(DRIFT_FINAL_OPS), score: 6 },
];

const READY: PlayState = { stage: 'ready', scores: [] };
const RUNNING: PlayState = {
  stage: 'running',
  scores: [],
  input: QUICKSORT_TRIES[0].input,
  runId: 1,
  focusSkip: false,
};
const SCORING: PlayState = {
  stage: 'scoring',
  scores: [],
  input: QUICKSORT_TRIES[0].input,
  runId: 1,
  returnFocus: false,
};

const show = (value: unknown) => JSON.stringify(value);
const scoresOf = (tries: SavedTry[]) => tries.map(({ score }) => score);
const QUICKSORT_FINAL_RUN = { values: [6, 1, 8, 3, 2, 7, 4, 5], operations: undefined };
const NOTHING = { restored: [], shownEnded: [], synced: [] };

/** Renders `useSavedTries` for `crumb` with `initial` tries stored; `store` stores others, `seen` says what it did. */
const renderSavedTries = (crumb: Crumb, initial: SavedTry[], play: PlayState = READY) => {
  const dispatch = vi.fn();
  const showEnded = vi.fn();
  const onRestoreInput = vi.fn();
  const { rerender } = renderHook(
    ({ storedTries, play: state }: { storedTries: SavedTry[]; play: PlayState }) => {
      const savedTries = useRef(storedTries);
      const { held, releaseHeld } = useHeldTry(crumb, savedTries, async () => true);
      return useSavedTries({
        crumb,
        play: state,
        dispatch,
        showEnded,
        savedTries,
        held,
        releaseHeld,
        storedTries,
        onRecordTries: async () => true,
        onTriesShown: () => {},
        onRestoreInput,
      });
    },
    { initialProps: { storedTries: initial, play } }
  );
  const store = (storedTries: SavedTry[], state: PlayState = play) =>
    rerender({ storedTries, play: state });
  /** The inputs restored to the editor, the runs shown ended, and the synced events dispatched, since the last `seen`. */
  const seen = () => {
    const done = {
      restored: onRestoreInput.mock.calls.map(([input]) => input),
      shownEnded: showEnded.mock.calls.map(([run]) => run),
      // A `scoring` render with no held try also dispatches `score-failed`, which is not about syncing.
      synced: dispatch.mock.calls
        .map(([event]) => event)
        .filter((event) => (event as { type: string }).type === 'synced'),
    };
    [dispatch, showEnded, onRestoreInput].forEach((spy) => spy.mockClear());
    return done;
  };
  return { store, seen };
};

describe('useSavedTries: tries another tab saved, seen from storage (B66)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clears a failed-save warning only when the same tries reach storage', async () => {
    // The first two tries have different inputs but the same score.
    const [first, second, last] = DRIFT_TRIES;
    const savedTries = { current: DRIFT_TRIES.slice(0, 2) };
    const scoring: PlayState = {
      ...SCORING,
      input: last.input,
      scores: scoresOf(savedTries.current),
    };
    const ended: PlayState = { stage: 'ended', scores: scoresOf(DRIFT_TRIES), share: 'idle' };
    const releaseHeld = vi.fn();
    const held = async () => ({ score: last.score, tries: DRIFT_TRIES, saved: false });
    const dispatch = vi.fn();
    const { result, rerender } = renderHook(
      ({ play, storedTries }: { play: PlayState; storedTries: SavedTry[] }) =>
        useSavedTries({
          crumb: DRIFT_26,
          play,
          storedTries,
          savedTries,
          held,
          dispatch,
          releaseHeld,
          showEnded: vi.fn(),
          onTriesShown: vi.fn(),
          onRecordTries: async () => false,
          onRestoreInput: vi.fn(),
        }),
      { initialProps: { play: scoring as PlayState, storedTries: savedTries.current } }
    );
    await act(async () => {});
    const expectWarning = (storedTries: SavedTry[], difference: string) => {
      rerender({ play: ended, storedTries });
      expect(result.current.saveFailed, `drift #26, ${difference}: save warning stays`).toBe(true);
    };
    expectWarning([second, second, last], 'only the first input differs');
    expectWarning([first, first, last], 'only the second input differs');
    expectWarning([first, second, first], 'only the last try differs');
    expectWarning([last, second, first], 'same tries in reverse order');
    rerender({ play: ended, storedTries: structuredClone(DRIFT_TRIES) });
    expect(
      result.current.saveFailed,
      'another tab saved all three tries in order: warning clears'
    ).toBe(false);
    expect(dispatch.mock.calls, 'identical save should not replay the try').toHaveLength(1);
  });

  it.each([
    { from: 0, to: 1 },
    { from: 1, to: 2 },
    { from: 0, to: 2 },
  ])('mid-game, $from -> $to tries: only syncs the scores', ({ from, to }) => {
    const { store, seen } = renderSavedTries(QUICKSORT_12, QUICKSORT_TRIES.slice(0, from));
    expect(seen(), `quicksort #12 opened with ${from} tries: test setup: nothing synced`).toEqual(
      NOTHING
    );
    const tries = QUICKSORT_TRIES.slice(0, to);
    store(tries);
    expect(
      seen(),
      `quicksort #12 with ${from} tries stored, another tab stores ${to} (scores ${show(scoresOf(tries))}): tries remain, so only the scores sync; the local editor and stage are left alone`
    ).toEqual({ ...NOTHING, synced: [{ type: 'synced', scores: scoresOf(tries) }] });
  });

  it.each([{ from: 0 }, { from: 1 }, { from: 2 }])(
    'final try, $from -> 3 tries (array crumb): restores the final arrangement and shows its run ended',
    ({ from }) => {
      const { store, seen } = renderSavedTries(QUICKSORT_12, QUICKSORT_TRIES.slice(0, from));
      seen();
      store(QUICKSORT_TRIES);
      const final = QUICKSORT_TRIES[2].input;
      expect(
        seen(),
        `quicksort #12 with ${from} tries stored, another tab stores all 3 (final ${show(final)}, scores ${show(scoresOf(QUICKSORT_TRIES))}): the editor freezes on the final arrangement and the stage shows its run ended, as after a reload (not its starting values with Comparisons 0)`
      ).toEqual({
        restored: [final],
        shownEnded: [QUICKSORT_FINAL_RUN],
        synced: [{ type: 'synced', scores: scoresOf(QUICKSORT_TRIES) }],
      });
    }
  );

  it('final try (linked-list-index-drift crumb): restores the final operations and shows their run on the start list ended', () => {
    const { store, seen } = renderSavedTries(DRIFT_26, DRIFT_TRIES.slice(0, 1));
    seen();
    store(DRIFT_TRIES);
    const final = DRIFT_TRIES[2].input;
    expect(
      seen(),
      `index drift #26 (start [8, 3, 6, 1]) with 1 try stored, another tab stores all 3 (final ${show(final)}): the Operation builder freezes on the final operations and the stage shows them run ended on the start list`
    ).toEqual({
      restored: [final],
      shownEnded: [{ values: [8, 3, 6, 1], operations: DRIFT_FINAL_OPS }],
      synced: [{ type: 'synced', scores: scoresOf(DRIFT_TRIES) }],
    });
  });

  it('already at 3 tries: the same 3 stored again (a new array), or opened with all 3, shows nothing more', () => {
    const synced = renderSavedTries(QUICKSORT_12, QUICKSORT_TRIES.slice(0, 2));
    synced.store(QUICKSORT_TRIES);
    const ctx = 'quicksort #12 synced from 2 to 3 tries';
    expect(
      synced.seen().shownEnded,
      `${ctx}: test setup: the final run is shown ended once`
    ).toEqual([QUICKSORT_FINAL_RUN]);
    synced.store([...QUICKSORT_TRIES]);
    expect(synced.seen(), `${ctx}, then the same 3 stored again as a new array`).toEqual(NOTHING);

    const opened = renderSavedTries(QUICKSORT_12, QUICKSORT_TRIES);
    expect(
      opened.seen(),
      'quicksort #12 opened with all 3 tries stored: the reload restores the final run itself, not the sync'
    ).toEqual(NOTHING);
  });

  it.each([
    { label: 'running', busy: RUNNING },
    { label: 'scoring', busy: SCORING },
  ])(
    'while a run is $label: waits until it ends, then shows the final run ended',
    ({ label, busy }) => {
      // A `scoring` render asks for the held try of run 1, which these tests never held: that is logged.
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { store, seen } = renderSavedTries(QUICKSORT_12, QUICKSORT_TRIES.slice(0, 2), busy);
      seen();
      store(QUICKSORT_TRIES, busy);
      const ctx = `quicksort #12 with 2 tries stored and play.stage "${label}", another tab stores the 3rd`;
      expect(seen(), `${ctx}: nothing syncs while "${label}"`).toEqual(NOTHING);
      store(QUICKSORT_TRIES, READY);
      expect(seen(), `${ctx}, then play.stage becomes "ready": the final try syncs now`).toEqual({
        restored: [QUICKSORT_TRIES[2].input],
        shownEnded: [QUICKSORT_FINAL_RUN],
        synced: [{ type: 'synced', scores: scoresOf(QUICKSORT_TRIES) }],
      });
    }
  );
});
