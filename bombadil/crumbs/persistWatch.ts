// Pure discriminated-union state machine for Checkpoint 3c.2 (persistence,
// mid-game/mid-run reload restoration, cross-tab sync, storage failure alert,
// and 404/503 API recovery). Tracks exact expected localStorage tries, local
// vs followed runs, and BroadcastChannel result delivery. Unit tested in Node.
import type { Tried } from './crumbScores.ts';
import type { ExpectedPersistView, SavedPersistTry } from './persistChecks.ts';

const MAX_TRIES = 3;

type Board = {
  arrival: string;
  values: readonly number[];
  tries: readonly Tried[];
  savedTries: readonly SavedPersistTry[];
  streakDays: number;
  saveFailed: boolean;
  moves: number;
  runs: number;
};
type Run = Board & {
  runId: string;
  pendingTry: Extract<Tried, { kind: 'solved' }>;
  channelResultSent: boolean;
  storageFailing: boolean;
};

/** live: the comparisons the score card may show, of the run on the stages. */
export type PersistWatch =
  | { status: 'away' }
  | { status: 'loading'; arrival: string; moves: number }
  | { status: 'notice'; arrival: string; notice: 'unavailable' | 'unreachable'; moves: number }
  | (Board & { status: 'ready'; syncedNote: boolean; storageFailing: boolean; live: readonly number[] })
  | (Run & { status: 'running'; localRun: boolean; skipped: boolean })
  | (Run & { status: 'scoring' })
  | (Board & { status: 'over'; live: readonly number[] });

export type PersistWatchEvent =
  | { type: 'left' }
  | { type: 'arrived'; arrival: string }
  | { type: 'retrying' }
  | { type: 'shownNotice'; notice: 'unavailable' | 'unreachable' }
  | {
      type: 'shownCrumb';
      restoredTries: readonly Tried[];
      restoredSaved: readonly SavedPersistTry[];
      streakDays: number;
      values: readonly number[];
    }
  | { type: 'swap'; a: number; b: number }
  | { type: 'setStorageFailing'; failing: boolean }
  | { type: 'run'; score: number; goal: boolean; expectSaved: boolean }
  | { type: 'followed'; values: readonly number[]; score: number; goal: boolean }
  | { type: 'channelResultSent' }
  | { type: 'skip' }
  | { type: 'animationDone' }
  | { type: 'scored' }
  | { type: 'externalSync'; tries: readonly Tried[]; savedTries: readonly SavedPersistTry[]; values: readonly number[] };

export const AWAY_PERSIST: PersistWatch = { status: 'away' };

export function persistWatchTransition(watch: PersistWatch, event: PersistWatchEvent): PersistWatch {
  switch (event.type) {
    case 'left':
      return AWAY_PERSIST;
    case 'arrived':
      if ('arrival' in watch && watch.arrival === event.arrival) return watch;
      return { status: 'loading', arrival: event.arrival, moves: 0 };
    case 'retrying':
      if (watch.status !== 'notice') return watch;
      return { status: 'loading', arrival: watch.arrival, moves: watch.moves + 1 };
    case 'shownNotice':
      if (watch.status !== 'loading') return watch;
      return { status: 'notice', arrival: watch.arrival, notice: event.notice, moves: watch.moves + 1 };
    case 'shownCrumb': {
      if (watch.status !== 'loading') return watch;
      const capped = event.restoredTries.slice(0, MAX_TRIES);
      const savedTries = event.restoredSaved.slice(0, MAX_TRIES);
      const last = capped.at(-1);
      // The last try's run comes back with the page.
      const live = [last?.kind === 'solved' ? last.score : 0];
      if (capped.length >= MAX_TRIES) {
        return {
          status: 'over',
          arrival: watch.arrival,
          values: [...event.values],
          tries: capped,
          savedTries,
          streakDays: event.streakDays,
          saveFailed: false,
          live,
          moves: watch.moves + 1,
          runs: 0,
        };
      }
      return {
        status: 'ready',
        arrival: watch.arrival,
        values: [...event.values],
        tries: capped,
        savedTries,
        streakDays: event.streakDays,
        syncedNote: false,
        saveFailed: false,
        storageFailing: false,
        live,
        moves: watch.moves + 1,
        runs: 0,
      };
    }
    case 'swap': {
      if (watch.status !== 'ready') return watch;
      if (event.a === event.b || event.a < 0 || event.b < 0 || event.a >= watch.values.length || event.b >= watch.values.length) {
        return watch;
      }
      const next = [...watch.values];
      [next[event.a], next[event.b]] = [next[event.b], next[event.a]];
      return { ...watch, values: next, live: [0], moves: watch.moves + 1 };
    }
    case 'setStorageFailing':
      return watch.status === 'ready' ? { ...watch, storageFailing: event.failing } : watch;
    case 'run': {
      if (watch.status !== 'ready') return watch;
      const runs = watch.runs + 1;
      const savedTries = event.expectSaved
        ? [...watch.savedTries, { arrangement: [...watch.values], score: event.score }].slice(0, MAX_TRIES)
        : watch.savedTries;
      return {
        status: 'running',
        arrival: watch.arrival,
        runId: `${watch.arrival}:${runs}`,
        localRun: true,
        values: watch.values,
        tries: watch.tries,
        savedTries,
        streakDays: watch.streakDays,
        pendingTry: { kind: 'solved', score: event.score, goal: event.goal },
        skipped: false,
        channelResultSent: false,
        storageFailing: watch.storageFailing,
        saveFailed: watch.saveFailed,
        moves: watch.moves + 1,
        runs,
      };
    }
    case 'followed': {
      if (watch.status !== 'ready') return watch;
      const runs = watch.runs + 1;
      return {
        status: 'running',
        arrival: watch.arrival,
        runId: `${watch.arrival}:${runs}`,
        localRun: false,
        values: [...event.values],
        tries: watch.tries,
        savedTries: watch.savedTries,
        streakDays: watch.streakDays,
        pendingTry: { kind: 'solved', score: event.score, goal: event.goal },
        skipped: false,
        channelResultSent: false,
        storageFailing: false,
        saveFailed: false,
        moves: watch.moves + 1,
        runs,
      };
    }
    case 'channelResultSent':
      if (watch.status !== 'running' && watch.status !== 'scoring') return watch;
      return { ...watch, channelResultSent: true, moves: watch.moves + 1 };
    case 'skip':
      if (watch.status !== 'running' || watch.skipped) return watch;
      return { ...watch, skipped: true, moves: watch.moves + 1 };
    case 'animationDone':
      if (watch.status !== 'running') return watch;
      return {
        status: 'scoring',
        arrival: watch.arrival,
        runId: watch.runId,
        values: watch.values,
        tries: watch.tries,
        savedTries: watch.savedTries,
        streakDays: watch.streakDays,
        pendingTry: watch.pendingTry,
        channelResultSent: watch.channelResultSent,
        storageFailing: watch.storageFailing,
        saveFailed: watch.saveFailed,
        moves: watch.moves + 1,
        runs: watch.runs,
      };
    case 'scored': {
      if (watch.status !== 'scoring' && watch.status !== 'running') return watch;
      const tries = [...watch.tries, watch.pendingTry];
      const saveFailed = watch.storageFailing;
      if (tries.length >= MAX_TRIES) {
        return {
          status: 'over',
          arrival: watch.arrival,
          values: watch.values,
          tries,
          savedTries: watch.savedTries,
          streakDays: !saveFailed ? watch.streakDays + 1 : watch.streakDays,
          saveFailed,
          live: [watch.pendingTry.score],
          moves: watch.moves + 1,
          runs: watch.runs,
        };
      }
      return {
        status: 'ready',
        arrival: watch.arrival,
        values: watch.values,
        tries,
        savedTries: watch.savedTries,
        streakDays: watch.streakDays,
        syncedNote: false,
        saveFailed,
        live: [watch.pendingTry.score],
        storageFailing: watch.storageFailing,
        moves: watch.moves + 1,
        runs: watch.runs,
      };
    }
    case 'externalSync': {
      if (watch.status !== 'ready') return watch;
      const capped = event.tries.slice(0, MAX_TRIES);
      const savedTries = event.savedTries.slice(0, MAX_TRIES);
      if (capped.length >= MAX_TRIES) {
        return {
          status: 'over',
          arrival: watch.arrival,
          values: [...event.values],
          tries: capped,
          savedTries,
          streakDays: watch.streakDays + 1,
          saveFailed: false,
          // It shows 0, not the last try's score (B66).
          live: [0, savedTries[MAX_TRIES - 1].score],
          moves: watch.moves + 1,
          runs: watch.runs,
        };
      }
      // Mid-game StorageEvent sync preserves the player's local in-progress arrangement.
      return { ...watch, tries: capped, savedTries, syncedNote: true, saveFailed: false, moves: watch.moves + 1 };
    }
    default:
      return event satisfies never;
  }
}

export const persistWatchArrival = (w: PersistWatch): string | null => ('arrival' in w ? w.arrival : null);
export const persistWatchMove = (w: PersistWatch): string | null => ('moves' in w ? `${w.arrival}:${w.moves}` : null);
export const persistWatchSaved = (w: PersistWatch): readonly SavedPersistTry[] => ('savedTries' in w ? w.savedTries : []);

export function expectedPersistView(w: PersistWatch): ExpectedPersistView | null {
  switch (w.status) {
    case 'away':
    case 'loading':
      return null;
    case 'notice':
      return { kind: 'notice', notice: w.notice };
    case 'ready':
      return { kind: 'crumb', status: 'ready', values: w.values, tries: w.tries, streakDays: w.streakDays, syncedNote: w.syncedNote, saveFailed: w.saveFailed, live: w.live };
    case 'running':
    case 'scoring':
    case 'over':
      return {
        kind: 'crumb', status: w.status, values: w.values, tries: w.tries, streakDays: w.streakDays, syncedNote: false, saveFailed: w.saveFailed,
        // While a run plays its count moves.
        live: w.status === 'over' ? w.live : null,
      };
    default:
      return w satisfies never;
  }
}
