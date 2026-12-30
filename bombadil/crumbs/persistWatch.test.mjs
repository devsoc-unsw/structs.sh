// persistWatch.ts (3c.2): pure discriminated-union reducer tests covering
// reload restoration, exact expected saved tries, local edit preservation on
// mid-game StorageEvent sync, BroadcastChannel follow/result tracking, quota
// alert, and 404/503 recovery.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { QUICKSORT_GOAL_ARR, QUICKSORT_HIGH_ARR, QUICKSORT_START } = await import('./persistChecks.ts');
const {
  AWAY_PERSIST,
  expectedPersistView,
  persistWatchMove,
  persistWatchSaved,
  persistWatchTransition,
} = await import('./persistWatch.ts');

const run = (start, events) => events.reduce((s, e) => persistWatchTransition(deepFreeze(s), deepFreeze(e)), start);
const S30 = deepFreeze({ arrangement: QUICKSORT_START, score: 30 });
const S34 = deepFreeze({ arrangement: QUICKSORT_GOAL_ARR, score: 34 });
const S36 = deepFreeze({ arrangement: QUICKSORT_HIGH_ARR, score: 36 });

describe('persistWatchTransition: reload restoration, saved tries & streak', () => {
  it('tracks exact saved tries and preserves 1-day -> 2-day streak across mid-game and mid-run reloads', () => {
    const loaded = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '1:1' },
      { type: 'shownCrumb', restoredTries: [], restoredSaved: [], streakDays: 1, values: QUICKSORT_START },
    ]);
    assert.equal(loaded.status, 'ready');
    assert.deepEqual(persistWatchSaved(loaded), []);

    // Try 1 runs, saves S30 immediately, skips, scores.
    const running1 = persistWatchTransition(deepFreeze(loaded), { type: 'run', score: 30, goal: false, expectSaved: true });
    assert.equal(running1.status, 'running');
    assert.equal(running1.localRun, true);
    assert.deepEqual(persistWatchSaved(running1), [S30]);

    const afterT1 = run(running1, [{ type: 'skip' }, { type: 'animationDone' }, { type: 'scored' }]);
    assert.equal(afterT1.status, 'ready');
    assert.equal(afterT1.tries.length, 1);

    // Mid-game reload restores try 1 and streak 1.
    const reloaded1 = run(afterT1, [
      { type: 'arrived', arrival: '2:2' },
      { type: 'shownCrumb', restoredTries: [{ kind: 'solved', score: 30, goal: false }], restoredSaved: [S30], streakDays: 1, values: QUICKSORT_START },
    ]);
    assert.equal(reloaded1.tries.length, 1);
    assert.deepEqual(persistWatchSaved(reloaded1), [S30]);

    // Swap 2 <-> 7, start Try 2 (34 ⭐), reload MID-RUN -> restored [30, 34 ⭐]!
    const midRun = run(reloaded1, [
      { type: 'swap', a: 2, b: 7 },
      { type: 'run', score: 34, goal: true, expectSaved: true },
    ]);
    assert.deepEqual(persistWatchSaved(midRun), [S30, S34]);

    const reloadedMidRun = run(midRun, [
      { type: 'arrived', arrival: '3:3' },
      {
        type: 'shownCrumb',
        restoredTries: [{ kind: 'solved', score: 30, goal: false }, { kind: 'solved', score: 34, goal: true }],
        restoredSaved: [S30, S34],
        streakDays: 1,
        values: QUICKSORT_GOAL_ARR,
      },
    ]);
    assert.equal(reloadedMidRun.tries.length, 2);
    assert.deepEqual(reloadedMidRun.values, QUICKSORT_GOAL_ARR);

    // Try 3 completes -> status over, streak bumps 1 -> 2, savedTries has all 3!
    const over = run(reloadedMidRun, [
      { type: 'run', score: 34, goal: true, expectSaved: true },
      { type: 'scored' },
    ]);
    assert.equal(over.status, 'over');
    assert.equal(over.streakDays, 2);
    assert.deepEqual(persistWatchSaved(over), [S30, S34, S34]);
    assert.equal(persistWatchMove(over), '3:3:3');
  });
});

describe('persistWatchTransition: cross-tab sync, quota alert, and 404/503 recovery', () => {
  it('preserves local edit on mid-game StorageEvent sync, freezes on ended, and tracks BroadcastChannel follow/result', () => {
    const edited = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '10:1' },
      { type: 'shownCrumb', restoredTries: [], restoredSaved: [], streakDays: 0, values: QUICKSORT_START },
      { type: 'swap', a: 2, b: 7 },
    ]);
    const synced1 = persistWatchTransition(deepFreeze(edited), {
      type: 'externalSync',
      tries: [{ kind: 'solved', score: 30, goal: false }],
      savedTries: [S30],
      values: QUICKSORT_START,
    });
    assert.equal(synced1.status, 'ready');
    assert.equal(synced1.syncedNote, true);
    // Mid-game sync must preserve local edit QUICKSORT_GOAL_ARR!
    assert.deepEqual(synced1.values, QUICKSORT_GOAL_ARR);

    const syncedOver = persistWatchTransition(deepFreeze(synced1), {
      type: 'externalSync',
      tries: [{ kind: 'solved', score: 30, goal: false }, { kind: 'solved', score: 34, goal: true }, { kind: 'solved', score: 36, goal: true }],
      savedTries: [S30, S34, S36],
      values: QUICKSORT_HIGH_ARR,
    });
    assert.equal(syncedOver.status, 'over');
    assert.deepEqual(syncedOver.values, QUICKSORT_HIGH_ARR);

    // BroadcastChannel follow is NOT localRun and does NOT expect localStorage writes.
    const fresh = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '11:1' },
      { type: 'shownCrumb', restoredTries: [], restoredSaved: [], streakDays: 0, values: QUICKSORT_START },
    ]);
    const following = persistWatchTransition(deepFreeze(fresh), { type: 'followed', values: QUICKSORT_GOAL_ARR, score: 34, goal: true });
    assert.equal(following.status, 'running');
    assert.equal(following.localRun, false);
    assert.deepEqual(persistWatchSaved(following), []);
    const sentResult = persistWatchTransition(deepFreeze(following), { type: 'channelResultSent' });
    assert.equal(sentResult.channelResultSent, true);
    const done = persistWatchTransition(deepFreeze(sentResult), { type: 'scored' });
    assert.equal(done.status, 'ready');
    assert.equal(done.tries.length, 1);
  });

  it('tracks QuotaExceededError save-failure alert and 404/503 notice -> Try again recovery', () => {
    const ready = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '20:1' },
      { type: 'shownCrumb', restoredTries: [], restoredSaved: [], streakDays: 0, values: QUICKSORT_START },
    ]);
    const failedSave = run(ready, [
      { type: 'setStorageFailing', failing: true },
      { type: 'run', score: 30, goal: false, expectSaved: false },
      { type: 'scored' },
    ]);
    assert.equal(failedSave.status, 'ready');
    assert.equal(failedSave.saveFailed, true);
    assert.deepEqual(persistWatchSaved(failedSave), []);

    const notice404 = run(AWAY_PERSIST, [
      { type: 'arrived', arrival: '30:1' },
      { type: 'shownNotice', notice: 'unavailable' },
    ]);
    assert.deepEqual(expectedPersistView(notice404), { kind: 'notice', notice: 'unavailable' });

    const retrying = persistWatchTransition(deepFreeze(notice404), { type: 'retrying' });
    assert.equal(retrying.status, 'loading');
    const recovered = persistWatchTransition(deepFreeze(retrying), {
      type: 'shownCrumb',
      restoredTries: [],
      restoredSaved: [],
      streakDays: 0,
      values: QUICKSORT_START,
    });
    assert.equal(recovered.status, 'ready');
    assert.equal(expectedPersistView(recovered)?.kind, 'crumb');
  });
});

describe('expectedPersistView: the comparisons count of the run on the stages', () => {
  const T30 = { kind: 'solved', score: 30, goal: false };
  const T34 = { kind: 'solved', score: 34, goal: true };
  const T36 = { kind: 'solved', score: 36, goal: true };
  const loaded = (tries, saved, values) => run(AWAY_PERSIST, [
    { type: 'arrived', arrival: '1:1' },
    { type: 'shownCrumb', restoredTries: tries, restoredSaved: saved, streakDays: 0, values },
  ]);
  const live = (watch) => expectedPersistView(deepFreeze(watch)).live;
  const SWAP = { type: 'swap', a: 2, b: 7 };
  const RUN = { type: 'run', score: 34, goal: true, expectSaved: true };

  it('is the last try restored, or 0 with none', () => {
    assert.deepEqual(live(loaded([], [], QUICKSORT_START)), [0]);
    assert.deepEqual(live(loaded([T30], [S30], QUICKSORT_START)), [30]);
    assert.deepEqual(live(loaded([T30, T36, T34], [S30, S36, S34], QUICKSORT_GOAL_ARR)), [34], 'the last, not the highest');
  });
  it('is 0 after a swap, not fixed while running, and the try once scored', () => {
    const swapped = run(loaded([T30], [S30], QUICKSORT_START), [SWAP]);
    assert.deepEqual(live(swapped), [0]);
    const running = run(swapped, [RUN]);
    assert.equal(live(running), null);
    assert.equal(live(run(running, [{ type: 'animationDone' }])), null);
    assert.deepEqual(live(run(running, [{ type: 'scored' }])), [34]);
    assert.deepEqual(live(run(loaded([T30, T30], [S30, S30], QUICKSORT_GOAL_ARR), [RUN, { type: 'scored' }])), [34], 'the last try');
  });
  it('another tab leaves it alone in the middle of a game, and shows only the last try once that tab ends the game (B66)', () => {
    const sync = (tries, savedTries) => ({ type: 'externalSync', tries, savedTries, values: QUICKSORT_HIGH_ARR });
    assert.deepEqual(live(run(loaded([T30], [S30], QUICKSORT_START), [sync([T30, T34], [S30, S34])])), [30], 'mid-game sync keeps the last local try');
    for (const before of [[], [T30], [T30, T34]]) {
      const saved = [S30, S34].slice(0, before.length);
      assert.deepEqual(
        live(run(loaded(before, saved, QUICKSORT_START), [sync([T30, T34, T36], [S30, S34, S36])])),
        [36],
        `${before.length} tries, then another tab ends the game at 36: the stage shows the finished last try, 36 and never 0`,
      );
    }
  });
});
