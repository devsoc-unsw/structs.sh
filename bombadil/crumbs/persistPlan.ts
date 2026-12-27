// Pure curated scenarios for Checkpoint 3c.2 (localStorage persistence,
// mid-game & mid-run reloads, streak preservation, StorageEvent &
// BroadcastChannel cross-tab sync, corrupt/full localStorage, and 404/503 API
// recovery). No Bombadil imports; unit tested in Node.
import {
  QUICKSORT_GOAL_ARR,
  QUICKSORT_HIGH_ARR,
  QUICKSORT_START,
  type SavedPersistTry,
} from './persistChecks.ts';

export const PERSIST_SCENARIOS = [
  'mid-reload',
  'storage-sync',
  'channel-sync',
  'storage-failures',
  'api-recovery',
] as const;

export type PersistScenario = (typeof PERSIST_SCENARIOS)[number];

export type PersistStep =
  | { type: 'seedYesterday' }
  | { type: 'seedFresh' }
  | { type: 'seedCorrupt'; cycle: number }
  | { type: 'swap'; from: number; to: number }
  | { type: 'run'; score: number; goal: boolean; expectSaved: boolean }
  | { type: 'holdAndSkip'; ms: number }
  | { type: 'reloadMidGame' }
  | { type: 'reloadMidRun' }
  | { type: 'syncStorage'; tries: readonly SavedPersistTry[] }
  | { type: 'broadcastRun'; key: string; arrangement: readonly number[]; score: number; goal: boolean }
  | { type: 'holdRunning'; ms: number }
  | { type: 'broadcastResult'; key: string; arrangement: readonly number[]; score: number }
  | { type: 'failWrites' }
  | { type: 'reloadClean' }
  | { type: 'loadReply'; reply: 'status-404' | 'status-503' }
  | { type: 'retryCrumb' }
  | { type: 'settle'; ms: number }
  | { type: 'nextScenario' };

export const scenarioAt = (index: number): PersistScenario =>
  PERSIST_SCENARIOS[index % PERSIST_SCENARIOS.length];

const TRY_START: SavedPersistTry = { arrangement: QUICKSORT_START, score: 30 };
const TRY_GOAL: SavedPersistTry = { arrangement: QUICKSORT_GOAL_ARR, score: 34 };
const TRY_HIGH: SavedPersistTry = { arrangement: QUICKSORT_HIGH_ARR, score: 36 };

/** Returns the ordered steps for one persistence / recovery scenario. */
export function scenarioSteps(scenario: PersistScenario, cycle: number): PersistStep[] {
  switch (scenario) {
    case 'mid-reload':
      return [
        { type: 'seedYesterday' },
        // Try 1: run start (30), skip to finish, then reload mid-game to verify restored try & 1-day streak.
        { type: 'run', score: 30, goal: false, expectSaved: true },
        { type: 'holdAndSkip', ms: 350 },
        { type: 'settle', ms: 150 },
        { type: 'reloadMidGame' },
        { type: 'settle', ms: 150 },
        // Try 2: swap 2 <-> 7 (34 ⭐), click Run (at 1x), wait until held try is persisted, reload MID-RUN!
        { type: 'swap', from: 2, to: 7 },
        { type: 'run', score: 34, goal: true, expectSaved: true },
        { type: 'reloadMidRun' },
        { type: 'settle', ms: 150 },
        // Try 3: run and skip to finish -> 2-day streak!
        { type: 'run', score: 34, goal: true, expectSaved: true },
        { type: 'holdAndSkip', ms: 350 },
        { type: 'settle', ms: 200 },
        { type: 'nextScenario' },
      ];
    case 'storage-sync':
      return [
        { type: 'seedFresh' },
        // Local swap first so mid-game StorageEvent sync must preserve the player's in-progress edit.
        { type: 'swap', from: 2, to: 7 },
        { type: 'syncStorage', tries: [TRY_START] },
        { type: 'settle', ms: 200 },
        { type: 'syncStorage', tries: [TRY_START, TRY_GOAL, TRY_HIGH] },
        { type: 'settle', ms: 200 },
        { type: 'nextScenario' },
      ];
    case 'channel-sync': {
      const key = `bombadil-tab-${cycle}`;
      return [
        { type: 'seedFresh' },
        { type: 'broadcastRun', key, arrangement: QUICKSORT_GOAL_ARR, score: 34, goal: true },
        { type: 'holdRunning', ms: 250 },
        { type: 'broadcastResult', key, arrangement: QUICKSORT_GOAL_ARR, score: 34 },
        { type: 'settle', ms: 250 },
        { type: 'nextScenario' },
      ];
    }
    case 'storage-failures':
      return [
        { type: 'seedCorrupt', cycle },
        { type: 'settle', ms: 150 },
        { type: 'failWrites' },
        { type: 'run', score: 30, goal: false, expectSaved: false },
        { type: 'holdAndSkip', ms: 350 },
        { type: 'settle', ms: 250 },
        { type: 'reloadClean' },
        { type: 'settle', ms: 150 },
        { type: 'nextScenario' },
      ];
    case 'api-recovery':
      return [
        { type: 'loadReply', reply: 'status-404' },
        { type: 'settle', ms: 200 },
        { type: 'retryCrumb' },
        { type: 'settle', ms: 200 },
        { type: 'loadReply', reply: 'status-503' },
        { type: 'settle', ms: 200 },
        { type: 'retryCrumb' },
        { type: 'settle', ms: 200 },
        { type: 'nextScenario' },
      ];
    default:
      return scenario satisfies never;
  }
}
