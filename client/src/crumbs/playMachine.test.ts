import { describe, expect, it } from 'vitest';
import {
  initialPlayState,
  latestMiss,
  MAX_TRIES,
  playReducer,
  PlayState,
  shownScore,
} from './playMachine';
import { messageFor } from './playMessages';
import { Crumb } from './crumb';
import { tryScoreOf } from './templates';

const arrangementInput = (arrangement: number[]) => ({ kind: 'arrangement' as const, arrangement });

const completeTry = (state: PlayState, runId: number, arrangement: number[], score: number) => {
  const running = playReducer(state, {
    type: 'run',
    input: arrangementInput(arrangement),
    runId,
    focusSkip: false,
  });
  const scoring = playReducer(running, { type: 'animation-completed', runId, skipFocused: false });
  return playReducer(scoring, { type: 'scored', score });
};

describe('playReducer', () => {
  it('moves through ready -> running -> scoring -> ready across tries and ends on the third score', () => {
    const first = playReducer(initialPlayState, {
      type: 'run',
      input: arrangementInput([3, 1, 2]),
      runId: 1,
      focusSkip: true,
    });
    expect(
      first,
      'run from ready should enter running carrying tagged input, runId, and focusSkip'
    ).toEqual({
      stage: 'running',
      scores: [],
      input: { kind: 'arrangement', arrangement: [3, 1, 2] },
      runId: 1,
      focusSkip: true,
    });

    const scoring = playReducer(first, {
      type: 'animation-completed',
      runId: 1,
      skipFocused: false,
    });
    expect(
      scoring,
      'matching animation-completed (skipFocused false) should enter scoring with the same tagged input and runId, returnFocus false'
    ).toEqual({
      stage: 'scoring',
      scores: [],
      input: { kind: 'arrangement', arrangement: [3, 1, 2] },
      runId: 1,
      returnFocus: false,
    });

    const afterTry1 = playReducer(scoring, { type: 'scored', score: 30 });
    expect(afterTry1, 'first score should return to ready with scores [30]').toEqual({
      stage: 'ready',
      scores: [30],
    });

    const afterTry2 = completeTry(afterTry1, 2, [2, 1, 3], 34);
    expect(afterTry2, 'second score should return to ready with scores [30, 34]').toEqual({
      stage: 'ready',
      scores: [30, 34],
    });

    const afterTry3 = completeTry(afterTry2, 3, [1, 2, 3], 36);
    expect(
      afterTry3,
      `try ${MAX_TRIES} score should enter ended with share idle and scores [30, 34, 36]`
    ).toEqual({
      stage: 'ended',
      scores: [30, 34, 36],
      share: 'idle',
    });
  });

  it('ignores stale animation completions whose runId does not match the active run', () => {
    const running = playReducer(initialPlayState, {
      type: 'run',
      input: arrangementInput([3, 1, 2]),
      runId: 2,
      focusSkip: false,
    });
    [false, true].forEach((skipFocused) => {
      const stale = playReducer(running, { type: 'animation-completed', runId: 1, skipFocused });
      expect(
        stale,
        `animation-completed (runId 1, skipFocused ${skipFocused}) during runId 2 must return the same running state object`
      ).toBe(running);
    });
  });

  it.each([false, true])(
    'carries skipFocused %s from animation-completed into scoring as returnFocus, without mutating its inputs',
    (skipFocused) => {
      const running = Object.freeze(
        playReducer(initialPlayState, {
          type: 'run',
          input: arrangementInput([2, 1]),
          runId: 7,
          focusSkip: true,
        })
      );
      const event = Object.freeze({ type: 'animation-completed' as const, runId: 7, skipFocused });
      const scoring = playReducer(running, event);
      expect(
        scoring,
        `animation-completed (runId 7, skipFocused ${skipFocused}) on running runId 7: expected scoring with returnFocus ${skipFocused}, got ${JSON.stringify(scoring)}`
      ).toEqual({
        stage: 'scoring',
        scores: [],
        input: { kind: 'arrangement', arrangement: [2, 1] },
        runId: 7,
        returnFocus: skipFocused,
      });

      const again = playReducer(scoring, { type: 'animation-completed', runId: 7, skipFocused });
      expect(
        again,
        `a second animation-completed (runId 7, skipFocused ${skipFocused}) while scoring must return the same scoring object`
      ).toBe(scoring);

      const scored = playReducer(scoring, { type: 'scored', score: 12 });
      expect(
        scored,
        `scored 12 from scoring (returnFocus ${skipFocused}): expected ready with scores [12] and nothing else, got ${JSON.stringify(scored)}`
      ).toEqual({ stage: 'ready', scores: [12] });
    }
  );

  it.each([false, true])(
    'ignores animation-completed (skipFocused %s) outside running and returns the same object',
    (skipFocused) => {
      const ended = completeTry(
        completeTry(completeTry(initialPlayState, 1, [1, 2], 10), 2, [1, 2], 20),
        3,
        [1, 2],
        30
      );
      const states: PlayState[] = [
        initialPlayState,
        { stage: 'score-failed', scores: [] },
        { stage: 'synced', scores: [5] },
        ended,
      ];
      states.forEach((state) => {
        const next = playReducer(state, { type: 'animation-completed', runId: 1, skipFocused });
        expect(
          next,
          `animation-completed (runId 1, skipFocused ${skipFocused}) in stage ${state.stage}: expected the same state object, got ${JSON.stringify(next)}`
        ).toBe(state);
      });
    }
  );

  it('enters score-failed on scoring error without spending a try, and allows retrying', () => {
    const running = playReducer(initialPlayState, {
      type: 'run',
      input: arrangementInput([3, 1, 2]),
      runId: 1,
      focusSkip: false,
    });
    const scoring = playReducer(running, {
      type: 'animation-completed',
      runId: 1,
      skipFocused: false,
    });
    const failed = playReducer(scoring, { type: 'score-failed' });
    expect(failed, 'score-failed from scoring should preserve existing scores').toEqual({
      stage: 'score-failed',
      scores: [],
    });

    const retried = playReducer(failed, {
      type: 'run',
      input: arrangementInput([3, 1, 2]),
      runId: 2,
      focusSkip: false,
    });
    expect(retried, 'run from score-failed should start a new running try').toEqual({
      stage: 'running',
      scores: [],
      input: { kind: 'arrangement', arrangement: [3, 1, 2] },
      runId: 2,
      focusSkip: false,
    });
  });

  it('ignores illegal transitions in every stage and only records share outcomes when ended', () => {
    expect(
      playReducer(initialPlayState, { type: 'share-copied' }),
      'share-copied before ended must be a no-op'
    ).toBe(initialPlayState);
    expect(
      playReducer(initialPlayState, { type: 'scored', score: 10 }),
      'scored while ready must be a no-op'
    ).toBe(initialPlayState);

    const running = playReducer(initialPlayState, {
      type: 'run',
      input: arrangementInput([1, 2]),
      runId: 1,
      focusSkip: false,
    });
    expect(
      playReducer(running, {
        type: 'run',
        input: arrangementInput([2, 1]),
        runId: 2,
        focusSkip: false,
      }),
      'run while already running must be a no-op'
    ).toBe(running);

    const ended = completeTry(
      completeTry(completeTry(initialPlayState, 1, [1, 2], 10), 2, [1, 2], 20),
      3,
      [1, 2],
      30
    );
    expect(
      playReducer(ended, {
        type: 'run',
        input: arrangementInput([2, 1]),
        runId: 4,
        focusSkip: false,
      }),
      'run after ended must be a no-op'
    ).toBe(ended);

    const copied = playReducer(ended, { type: 'share-copied' });
    expect(copied, 'share-copied when ended should set share to copied').toEqual({
      stage: 'ended',
      scores: [10, 20, 30],
      share: 'copied',
    });

    const failed = playReducer(copied, { type: 'share-failed' });
    expect(failed, 'share-failed when ended should set share to failed').toEqual({
      stage: 'ended',
      scores: [10, 20, 30],
      share: 'failed',
    });
  });

  it('consumes a try as unsolved on a singleton 0-0 insertion-vs-merge tie', () => {
    const singleton: Crumb = {
      number: 99,
      date: '2026-04-20',
      template: 'insertion-beats-merge',
      values: [42],
      fixed: [],
      goal: 1,
    };
    const score = tryScoreOf(singleton, {
      template: 'insertion-beats-merge',
      solved: false,
      score: null,
      insertionComparisons: 0,
      mergeComparisons: 0,
      inversions: 0,
    });
    const running = playReducer(initialPlayState, {
      type: 'run',
      input: arrangementInput([42]),
      runId: 1,
      focusSkip: false,
    });
    const scoring = playReducer(running, {
      type: 'animation-completed',
      runId: 1,
      skipFocused: false,
    });
    const afterTie = playReducer(scoring, { type: 'scored', score });

    expect(afterTie.stage, 'unsolved tie should return to ready with 1 try spent').toBe('ready');
    expect(afterTie.scores, 'unsolved tie must consume a try').toHaveLength(1);
    expect(shownScore(afterTie), 'unsolved tie must not display a numeric score').toBeUndefined();
    expect(latestMiss(afterTie), 'unsolved tie should explain the 0-0 tie').toContain('0');
  });

  it('reconciles to saved scores on synced, allows continuing under MAX_TRIES, and ends at MAX_TRIES', () => {
    const crumb: Crumb = {
      number: 12,
      date: '2026-12-21',
      template: 'quicksort-most-comparisons',
      values: [8, 1, 6, 3, 2, 7, 4, 5],
      fixed: [1, 4, 6],
      goal: 34,
    };
    const syncedOne = playReducer(initialPlayState, { type: 'synced', scores: [34] });
    expect(syncedOne, 'syncing 1 saved try should enter synced with that score').toEqual({
      stage: 'synced',
      scores: [34],
    });
    expect(messageFor(syncedOne, crumb), 'synced stage should explain another tab updated').toBe(
      'Updated from another tab.'
    );

    const resumed = playReducer(syncedOne, {
      type: 'run',
      input: arrangementInput([8, 1, 6, 3, 2, 7, 4, 5]),
      runId: 5,
      focusSkip: false,
    });
    expect(resumed.stage, 'player should still be able to run a try from synced').toBe('running');

    const syncedDone = playReducer(syncedOne, { type: 'synced', scores: [34, 29, 31] });
    expect(syncedDone, 'syncing MAX_TRIES saved tries should enter ended').toEqual({
      stage: 'ended',
      scores: [34, 29, 31],
      share: 'idle',
    });
  });
});
