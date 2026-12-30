import { describe, expect, it, vi } from 'vitest';
import {
  HISTORY_STORAGE_KEY,
  HISTORY_VERSION,
  currentStreak,
  loadHistory,
  persistCrumbTries,
  recordCrumbTries,
  savedTriesForCrumb,
  streakForCrumb,
  type CrumbHistory,
  type StorageLike,
} from './history';
import type { PlayInput, TryScore } from './playMachine';
import type { Crumb } from './crumb';

const QUICK_12: Crumb = {
  number: 12,
  template: 'quicksort-most-comparisons',
  values: [8, 1, 6, 3, 2, 7, 4, 5],
  fixed: [1, 4, 6],
  goal: 34,
  date: '2026-12-21',
};

const DRIFT_26: Crumb = {
  number: 26,
  template: 'linked-list-index-drift',
  start: [8, 3, 6, 1],
  target: [3, 6, 5, 1],
  goal: 6,
  date: '2026-12-22',
};

const OPERATIONS: PlayInput = {
  kind: 'operations',
  operations: [
    { kind: 'delete', index: 0 },
    { kind: 'insert', value: 5, index: 2 },
  ],
};

const arrangement = (values: number[]): PlayInput => ({ kind: 'arrangement', arrangement: values });
const tryOf = (score: TryScore, input: PlayInput = arrangement([8, 1, 6, 3, 2, 7, 4, 5])) => ({
  input,
  score,
});
const emptyHistory = (): CrumbHistory => ({ version: HISTORY_VERSION, results: {} });

const memoryStorage = () => {
  const items = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, String(value));
    },
  };
  return { items, storage };
};

describe('corrupt history, restored-input validation, and saving', () => {
  it('derives completed from validated tries and drops entries over MAX_TRIES', () => {
    const { storage } = memoryStorage();
    storage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        results: {
          '2026-12-21': {
            date: '2026-12-21',
            number: 12,
            template: 'quicksort-most-comparisons',
            goal: 34,
            tries: [],
            completed: true,
            bestScore: 99,
            goalReached: true,
          },
          '2026-12-22': {
            date: '2026-12-22',
            number: 13,
            template: 'quicksort-most-comparisons',
            goal: 34,
            tries: [tryOf(30), tryOf(31), tryOf(32), tryOf(33)],
            completed: true,
            bestScore: 33,
            goalReached: false,
          },
        },
      })
    );
    const loaded = loadHistory(storage);
    const day21 = loaded.results['2026-12-21'];
    const call =
      'loadHistory(2026-12-21 saved with 0 tries but completed: true, bestScore 99; 2026-12-22 saved with 4 tries)';
    expect(
      day21?.completed,
      `${call}: 2026-12-21 has no tries, so completed must be false, got ${JSON.stringify(day21)}`
    ).toBe(false);
    expect(
      day21?.bestScore,
      `${call}: 2026-12-21 has no tries, so bestScore must be null, got ${JSON.stringify(day21)}`
    ).toBe(null);
    const streak = currentStreak(loaded, '2026-12-21');
    expect(
      streak,
      `${call}: currentStreak on 2026-12-21 must be 0 (no finished day), got ${streak}`
    ).toBe(0);
    expect(
      loaded.results['2026-12-22'],
      `${call}: 2026-12-22 has 4 tries (more than MAX_TRIES 3), so it must be dropped, got ${JSON.stringify(loaded.results['2026-12-22'])}`
    ).toBe(undefined);
  });

  it.each([
    {
      label: 'locked slot 1 no longer holds 1 (8 and 1 swapped)',
      crumb: QUICK_12,
      saved: QUICK_12,
      input: arrangement([1, 8, 6, 3, 2, 7, 4, 5]),
    },
    {
      label: 'the values do not match (8 twice, 6 missing)',
      crumb: QUICK_12,
      saved: QUICK_12,
      input: arrangement([8, 1, 8, 3, 2, 7, 4, 5]),
    },
    {
      label: 'the saved day was for crumb #12 but the fetched one is #99',
      crumb: { ...QUICK_12, number: 99 },
      saved: QUICK_12,
      input: arrangement([8, 1, 6, 3, 2, 7, 4, 5]),
    },
    {
      label: 'delete(9) is out of range for the 4-node start list',
      crumb: DRIFT_26,
      saved: DRIFT_26,
      input: { kind: 'operations', operations: [{ kind: 'delete', index: 9 }] } satisfies PlayInput,
    },
  ])('does not restore a saved try when $label', ({ label, crumb, saved, input }) => {
    const history = recordCrumbTries(emptyHistory(), saved, [tryOf(30, input)]);
    const restored = savedTriesForCrumb(history, crumb);
    expect(
      restored,
      `savedTriesForCrumb(#${saved.number} saved with input ${JSON.stringify(input)}, fetched #${crumb.number}) [${label}]: expected no tries restored, got ${JSON.stringify(restored)}`
    ).toEqual([]);
  });

  it('restores a saved DRIFT_26 try whose operations are valid', () => {
    const valid = recordCrumbTries(emptyHistory(), DRIFT_26, [tryOf(5, OPERATIONS)]);
    const restored = savedTriesForCrumb(valid, DRIFT_26);
    expect(
      restored,
      `savedTriesForCrumb(DRIFT_26 saved with ${JSON.stringify(OPERATIONS)}): expected the one try back, got ${JSON.stringify(restored)}`
    ).toHaveLength(1);
  });

  it('keeps both dates when another tab starts a save during the first write', async () => {
    let tail = Promise.resolve();
    const locks = {
      request: (_key: string, write: () => boolean) => {
        const next = tail.then(write);
        tail = next.then(() => {});
        return next;
      },
    };
    vi.stubGlobal('navigator', { locks });
    try {
      const { storage } = memoryStorage();
      const tries = [tryOf(30), tryOf(34), tryOf(31)];
      const tomorrow = { ...QUICK_12, number: 13, date: '2026-12-22' };
      let second: Promise<boolean> | undefined;
      const first = await persistCrumbTries(QUICK_12, tries, {
        getItem: storage.getItem,
        setItem(key, value) {
          second = persistCrumbTries(tomorrow, tries, storage);
          storage.setItem(key, value);
        },
      });
      expect([first, await second], 'both writes during the day change succeeded').toEqual([
        true,
        true,
      ]);
      expect(
        Object.keys(loadHistory(storage).results).sort(),
        'a second tab saving the 22nd while the 21st is written should preserve both days'
      ).toEqual(['2026-12-21', '2026-12-22']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('saves a day without erasing another day saved since', async () => {
    const { storage } = memoryStorage();
    const day22 = { ...QUICK_12, number: 13, date: '2026-12-22' };
    const saves = [
      await persistCrumbTries(day22, [tryOf(30), tryOf(34), tryOf(31)], storage),
      await persistCrumbTries(QUICK_12, [tryOf(30)], storage),
      await persistCrumbTries(QUICK_12, [tryOf(30), tryOf(34)], storage),
    ];
    const { results } = loadHistory(storage);
    const scores = Object.fromEntries(
      Object.entries(results).map(([date, { tries }]) => [date, tries.map(({ score }) => score)])
    );
    expect(
      { saves, scores },
      'persistCrumbTries(2026-12-22, 3 tries), then 2026-12-21 with 1 try and with 2: each should be saved, keeping the other day'
    ).toEqual({
      saves: [true, true, true],
      scores: { '2026-12-21': [30, 34], '2026-12-22': [30, 34, 31] },
    });
  });

  it('excludes today from streakForCrumb when saved tries fail validation for today', () => {
    const movedFixed = arrangement([1, 8, 6, 3, 2, 7, 4, 5]);
    const day20 = { ...QUICK_12, number: 11, date: '2026-12-20' };
    const validYesterday = recordCrumbTries(emptyHistory(), day20, [
      tryOf(30),
      tryOf(34),
      tryOf(31),
    ]);
    const withInvalidToday = recordCrumbTries(validYesterday, QUICK_12, [
      tryOf(30, movedFixed),
      tryOf(34, movedFixed),
      tryOf(31, movedFixed),
    ]);
    expect(
      savedTriesForCrumb(withInvalidToday, QUICK_12),
      'savedTriesForCrumb(2026-12-20 finished, 2026-12-21 saved with locked slot 1 moved; QUICK_12): the invalid tries for today must not restore'
    ).toEqual([]);
    expect(
      streakForCrumb(withInvalidToday, QUICK_12),
      'streakForCrumb(2026-12-20 finished, 2026-12-21 saved with locked slot 1 moved; QUICK_12): today is invalid, so expected 1 (yesterday only), not 2'
    ).toBe(1);

    const onlyInvalidToday = recordCrumbTries(emptyHistory(), QUICK_12, [
      tryOf(30, movedFixed),
      tryOf(34, movedFixed),
      tryOf(31, movedFixed),
    ]);
    expect(
      streakForCrumb(onlyInvalidToday, QUICK_12),
      'streakForCrumb(only 2026-12-21, saved with locked slot 1 moved; QUICK_12): expected 0'
    ).toBe(0);
  });

  it('says a try was not saved, and keeps the saved ones, when setItem throws', async () => {
    const { items, storage } = memoryStorage();
    await persistCrumbTries(QUICK_12, [tryOf(30), tryOf(34)], storage);
    const fullStorage: StorageLike = {
      getItem: (key) => items.get(key) ?? null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const call =
      'persistCrumbTries(QUICK_12, 3 tries, storage whose setItem throws) after 2 tries were saved';
    expect(
      await persistCrumbTries(QUICK_12, [tryOf(30), tryOf(34), tryOf(31)], fullStorage),
      `${call}: should return false`
    ).toBe(false);
    expect(
      savedTriesForCrumb(loadHistory(storage), QUICK_12).map(({ score }) => score),
      `${call}: the 2 tries saved before should still be there`
    ).toEqual([30, 34]);
  });
});
