import { describe, expect, it } from 'vitest';
import type { Challenge } from './challenge';
import { type DailyHistory, HISTORY_VERSION, type SavedTry } from './history';
import { historyReducer, initHistoryState } from './historyState';

const challenge: Challenge = {
  template: 'quicksort-most-comparisons',
  number: 1,
  date: '2026-11-28',
  values: [3, 1, 2],
  fixed: [],
  goal: 5,
};

const savedTry: SavedTry = {
  input: { kind: 'arrangement', arrangement: [1, 2, 3] },
  score: 12,
};

const historyWith = (tries: SavedTry[]): DailyHistory => ({
  version: HISTORY_VERSION,
  results:
    tries.length > 0
      ? {
          '2026-11-28': {
            date: '2026-11-28',
            number: 1,
            template: challenge.template,
            goal: challenge.goal,
            tries,
            completed: false,
            bestScore: 12,
            goalReached: true,
          },
        }
      : {},
});

describe('historyReducer', () => {
  it('refreshes pending externalSync across recorded and shown when storage cleared during an active save', () => {
    const emptyHistory = historyWith([]);
    const initial = {
      history: emptyHistory,
      persisted: [],
      externalSync: { status: 'idle' as const },
    };

    const recorded = historyReducer(initial, { type: 'recorded', tries: [savedTry] });
    expect(recorded.persisted, 'local save records [savedTry] in persisted').toEqual([savedTry]);
    expect(recorded.externalSync, 'no external sync when none was pending').toEqual({
      status: 'idle',
    });

    const clearedByOtherTab = historyReducer(recorded, {
      type: 'storage-changed',
      history: emptyHistory,
      tries: [],
    });
    expect(
      clearedByOtherTab.externalSync,
      'external storage clear marks pending sync with []'
    ).toEqual({ status: 'pending', tries: [] });

    const savedAfterClear = historyReducer(clearedByOtherTab, {
      type: 'recorded',
      tries: [savedTry],
    });
    expect(
      savedAfterClear.externalSync,
      'local recorded completion refreshes pending externalSync so it does not wipe the saved try'
    ).toEqual({ status: 'pending', tries: [savedTry] });

    const shownAfterSave = historyReducer(savedAfterClear, {
      type: 'shown',
      history: historyWith([savedTry]),
      tries: [savedTry],
    });
    expect(
      shownAfterSave.externalSync,
      'shown refreshes pending externalSync with latest tries read from storage'
    ).toEqual({ status: 'pending', tries: [savedTry] });
  });

  it('keeps pending empty externalSync if storage stays cleared when shown runs', () => {
    const initial = initHistoryState(challenge);
    const cleared = historyReducer(initial, {
      type: 'storage-changed',
      history: historyWith([]),
      tries: [],
    });
    const saved = historyReducer(cleared, { type: 'recorded', tries: [savedTry] });
    const laterClear = historyReducer(saved, {
      type: 'storage-changed',
      history: historyWith([]),
      tries: [],
    });
    const shownWhileEmpty = historyReducer(laterClear, {
      type: 'shown',
      history: historyWith([]),
      tries: [],
    });
    expect(
      shownWhileEmpty.externalSync,
      'shown with empty storage after external clear preserves pending []'
    ).toEqual({ status: 'pending', tries: [] });
  });

  it('resets pending externalSync back to idle on ack-external-sync', () => {
    const pending = historyReducer(initHistoryState(challenge), {
      type: 'storage-changed',
      history: historyWith([savedTry]),
      tries: [savedTry],
    });
    const acked = historyReducer(pending, { type: 'ack-external-sync' });
    expect(acked.externalSync, 'ack-external-sync clears pending sync to idle').toEqual({
      status: 'idle',
    });
    expect(
      historyReducer(acked, { type: 'ack-external-sync' }),
      'ack-external-sync when already idle is a no-op'
    ).toBe(acked);
  });
});
