// persistChecks.ts (3c.2): pure history builders, corrupt storage fixtures,
// saved-try reader, and UI comparison checks for mid-game/mid-run reload,
// cross-tab sync, QuotaExceededError save-failure alert, and 404/503 recovery.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const {
  QUICKSORT_DATE,
  QUICKSORT_GOAL,
  QUICKSORT_GOAL_ARR,
  QUICKSORT_HIGH_ARR,
  QUICKSORT_START,
  controlsBlocked,
  corruptStorageValue,
  persistStateDifference,
  savedHistoryDifference,
  savedHistoryJson,
  yesterdayCompletedEntry,
} = await import('./persistChecks.ts');

describe('savedHistoryJson, corruptStorageValue and savedHistoryDifference', () => {
  it('validates exact persisted tries (arrangement, score, completed, bestScore, goalReached)', () => {
    const yesterday = yesterdayCompletedEntry();
    const raw1 = savedHistoryJson([yesterday]);
    assert.equal(savedHistoryDifference(raw1, QUICKSORT_DATE, []), null);

    const expected2 = [
      { arrangement: QUICKSORT_START, score: 30 },
      { arrangement: QUICKSORT_GOAL_ARR, score: 34 },
    ];
    const raw2 = savedHistoryJson([
      yesterday,
      {
        date: QUICKSORT_DATE,
        number: 12,
        template: 'quicksort-most-comparisons',
        goal: QUICKSORT_GOAL,
        tries: expected2,
      },
    ]);
    assert.equal(savedHistoryDifference(raw2, QUICKSORT_DATE, expected2), null);

    // Wrong saved score or arrangement must fail even when try count matches!
    const wrongScore = [
      { arrangement: QUICKSORT_START, score: 30 },
      { arrangement: QUICKSORT_GOAL_ARR, score: 35 },
    ];
    assert.match(savedHistoryDifference(raw2, QUICKSORT_DATE, wrongScore) ?? '', /saved tries/);

    const wrongArr = [
      { arrangement: QUICKSORT_START, score: 30 },
      { arrangement: QUICKSORT_HIGH_ARR, score: 34 },
    ];
    assert.match(savedHistoryDifference(raw2, QUICKSORT_DATE, wrongArr) ?? '', /saved tries/);
  });

  it('produces unparseable and malformed-schema corrupt storage values', () => {
    const c0 = corruptStorageValue(0);
    const c1 = corruptStorageValue(1);
    assert.throws(() => JSON.parse(c0));
    assert.doesNotThrow(() => JSON.parse(c1));
    assert.equal(savedHistoryDifference(c0, QUICKSORT_DATE, []), null);
    assert.equal(savedHistoryDifference(c1, QUICKSORT_DATE, []), null);
    assert.equal(savedHistoryDifference(null, QUICKSORT_DATE, []), null);
    assert.ok(savedHistoryDifference(c0, QUICKSORT_DATE, [{ arrangement: QUICKSORT_START, score: 30 }]) !== null);
  });
});

describe('persistStateDifference', () => {
  const slotsOf = (values, frozen = false) =>
    values.map((v, i) => ({
      value: String(v),
      disabled: frozen || i === 1 || i === 4 || i === 6,
    }));

  const baseCrumb = (over = {}) =>
    deepFreeze({
      kind: 'crumb',
      slots: slotsOf(QUICKSORT_START),
      chips: ['–', '–', '–'],
      triesLeft: '3',
      scoreLabel: null,
      badge: null,
      streak: null,
      messages: [''],
      alerts: [],
      sharePresent: false,
      runDisabled: false,
      skipDisabled: true,
      liveScore: '0',
      strip: null,
      ...over,
    });

  it('validates 404 unavailable and 503 unreachable recovery notices', () => {
    const notice404 = deepFreeze({
      kind: 'notice',
      text: 'Today’s crumb isn’t ready yet. Check back soon.',
      canRetry: true,
    });
    assert.equal(persistStateDifference({ kind: 'notice', notice: 'unavailable' }, notice404, 1280), null);
    assert.ok(persistStateDifference({ kind: 'notice', notice: 'unreachable' }, notice404, 1280) !== null);
    assert.ok(persistStateDifference({ kind: 'notice', notice: 'unavailable' }, deepFreeze({ ...notice404, canRetry: false }), 1280) !== null);

    const notice503 = deepFreeze({
      kind: 'notice',
      text: 'Can’t reach the crumbs server right now. Check your connection and try again.',
      canRetry: true,
    });
    assert.equal(persistStateDifference({ kind: 'notice', notice: 'unreachable' }, notice503, 390), null);
    assert.ok(persistStateDifference({ kind: 'notice', notice: 'unavailable' }, baseCrumb(), 1280) !== null);
  });

  it('validates restored tries, streak progression, synced note, save-failure alert, and phone strip', () => {
    const t30 = { kind: 'solved', score: 30, goal: false };
    const t34 = { kind: 'solved', score: 34, goal: true };
    const t36 = { kind: 'solved', score: 36, goal: true };

    // Restored after mid-run reload: 2 tries [30, 34 ⭐], 1 day streak, goal nudge.
    const afterMidRun = baseCrumb({
      slots: slotsOf(QUICKSORT_GOAL_ARR),
      chips: ['30', '34 ⭐', '–'],
      triesLeft: '1',
      scoreLabel: 'Score 34',
      badge: 'Goal reached ⭐',
      streak: '1 day 🔥',
      messages: ['Goal reached! Swap and run again to go higher.'],
      liveScore: '34',
      strip: { value: '34', goal: '/ 34', mark: '⭐', comparison: null, left: '1 left' },
    });
    const expMidRun = deepFreeze({
      kind: 'crumb',
      status: 'ready',
      values: QUICKSORT_GOAL_ARR,
      tries: [t30, t34],
      streakDays: 1,
      syncedNote: false,
      saveFailed: false,
      live: [34],
    });
    assert.equal(persistStateDifference(expMidRun, afterMidRun, 390), null);

    // A comparisons count that was not restored is caught, though the strip agrees with it.
    const stale = deepFreeze({ ...afterMidRun, liveScore: '0', strip: { ...afterMidRun.strip, value: '0' } });
    assert.match(persistStateDifference(expMidRun, stale, 390) ?? '', /comparisons/);

    // Extra try granted after reload (triesLeft: '2' instead of '1') is caught!
    const extraTry = deepFreeze({ ...afterMidRun, triesLeft: '2' });
    assert.match(persistStateDifference(expMidRun, extraTry, 390) ?? '', /Tries left/, `expected Tries left diff, got ${show(extraTry)}`);

    // Cross-tab StorageEvent mid-game sync shows "Updated from another tab.".
    const syncedMid = baseCrumb({
      chips: ['30', '–', '–'],
      triesLeft: '2',
      scoreLabel: 'Score 30',
      messages: ['Updated from another tab.'],
    });
    assert.equal(
      persistStateDifference(
        deepFreeze({ kind: 'crumb', status: 'ready', values: QUICKSORT_START, tries: [t30], streakDays: 0, syncedNote: true, saveFailed: false, live: [0] }),
        syncedMid,
        1280,
      ),
      null,
    );

    // QuotaExceededError save-failure alert shown alongside scored try.
    const quotaFail = baseCrumb({
      chips: ['30', '–', '–'],
      triesLeft: '2',
      scoreLabel: 'Score 30',
      alerts: ['Couldn’t save progress to this browser.'],
      liveScore: '30',
    });
    const expQuota = deepFreeze({
      kind: 'crumb',
      status: 'ready',
      values: QUICKSORT_START,
      tries: [t30],
      streakDays: 0,
      syncedNote: false,
      saveFailed: true,
      live: [30],
    });
    assert.equal(persistStateDifference(expQuota, quotaFail, 1280), null);
    assert.ok(persistStateDifference(expQuota, deepFreeze({ ...quotaFail, alerts: [] }), 1280) !== null, 'missing save-failure alert must fail');

    // Completed game with 2-day streak and frozen slots.
    const ended = baseCrumb({
      slots: slotsOf(QUICKSORT_HIGH_ARR, true),
      chips: ['30', '34 ⭐', '36 ⭐'],
      triesLeft: '0',
      scoreLabel: 'Highest 36',
      badge: 'Goal reached ⭐',
      streak: '2 days 🔥',
      messages: ['', 'You reached the goal! Your highest score was 36.'],
      sharePresent: true,
      runDisabled: true,
    });
    const expEnded = deepFreeze({
      kind: 'crumb',
      status: 'over',
      values: QUICKSORT_HIGH_ARR,
      tries: [t30, t34, t36],
      streakDays: 2,
      syncedNote: false,
      saveFailed: false,
      live: [36],
    });
    assert.equal(persistStateDifference(expEnded, deepFreeze({ ...ended, liveScore: '36' }), 1280), null);
    assert.match(persistStateDifference(expEnded, ended, 1280) ?? '', /comparisons/);
    // A `live` listing several counts accepts any one of them, and nothing else.
    const synced = deepFreeze({ ...expEnded, live: [0, 36] });
    for (const [liveScore, right] of [['0', true], ['36', true], ['34', false], ['999', false], ['', false], ['0 (not shown)', false]]) {
      assert.equal(persistStateDifference(synced, deepFreeze({ ...ended, liveScore }), 1280) === null, right, `it shows ${show(liveScore)}`);
    }

    // While a run plays the count moves, but it is a number that is shown.
    const running = deepFreeze({ ...expMidRun, status: 'running', live: null });
    const playing = (liveScore) => baseCrumb({
      slots: slotsOf(QUICKSORT_GOAL_ARR, true), chips: ['30', '34 ⭐', liveScore], triesLeft: '1', scoreLabel: 'Score 34',
      badge: 'Goal reached ⭐', streak: '1 day 🔥', runDisabled: true, skipDisabled: false, liveScore,
    });
    assert.equal(persistStateDifference(running, playing('12'), 1280), null);
    for (const liveScore of ['', '12 (not shown)']) assert.match(persistStateDifference(running, playing(liveScore), 1280) ?? '', /comparisons/);

    // Missing board or notice (seen === null) must fail rather than pass silently.
    assert.match(
      persistStateDifference(expEnded, null, 1280) ?? '',
      /expected crumb \(over\), saw neither crumb nor notice/,
    );
    assert.match(
      persistStateDifference({ kind: 'notice', notice: 'unavailable' }, null, 390) ?? '',
      /expected unavailable notice, saw neither crumb nor notice/,
    );
  });
});

describe('controlsBlocked', () => {
  const ALL = deepFreeze({ leave: true, tryAgain: true, run: true, skip: true });
  it('needs a way out always, and Try again, Run or Skip where the game must go on', () => {
    const needs = { notice: 'tryAgain', ready: 'run', running: 'skip', scoring: null, over: null };
    for (const [status, needed] of Object.entries(needs)) {
      assert.equal(controlsBlocked(status, ALL), false, status);
      assert.equal(controlsBlocked(status, deepFreeze({ ...ALL, leave: false })), true, `${status}, no way out`);
      for (const part of ['tryAgain', 'run', 'skip']) {
        assert.equal(controlsBlocked(status, deepFreeze({ ...ALL, [part]: false })), part === needed, `${status} without ${part}`);
      }
    }
  });
  it('asks for nothing while loading or away', () => {
    const none = deepFreeze({ leave: false, tryAgain: false, run: false, skip: false });
    for (const status of ['loading', 'away']) assert.equal(controlsBlocked(status, none), false, status);
  });
});
