import { bestScore, MAX_TRIES, reachesGoal } from './playMachine';
import { isTemplate, type Crumb, type Template } from './crumb';
import {
  dayNumber,
  extendsExisting,
  isFiniteNumber,
  isIsoDate,
  isPlainObject,
  isSavedTry,
  isValidTryForCrumb,
  previousIsoDate,
  sameTries,
  type SavedTry,
} from './historyValidation';

export { extendsExisting, isIsoDate, sameTries, type SavedTry } from './historyValidation';

/** Bumped when the saved format changes, so older saves are dropped instead of misread. */
export const HISTORY_VERSION = 1 as const;

export const HISTORY_STORAGE_KEY = 'crumbs.history';

/** Everything saved about one day's crumb. */
// eslint-disable-next-line structs/one-stage-value -- completed (all tries used) and goalReached (best score hits goal) are independent facts, not stages
type SavedCrumbResult = {
  date: string;
  number: number;
  template: Template;
  goal: number;
  tries: SavedTry[];
  completed: boolean;
  bestScore: number | null;
  goalReached: boolean;
};

export type CrumbHistory = {
  version: typeof HISTORY_VERSION;
  results: Record<string, SavedCrumbResult>;
};

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** Outcome of trying to persist a crumb's tries into storage. */
export type PersistOutcome =
  | { status: 'saved'; history: CrumbHistory; tries: SavedTry[] }
  | { status: 'synced'; history: CrumbHistory; tries: SavedTry[] }
  | { status: 'failed'; history: CrumbHistory; tries: SavedTry[] };

const emptyHistory = (): CrumbHistory => ({ version: HISTORY_VERSION, results: {} });

const defaultStorage = (): StorageLike | null => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

const summarizeResult = (
  crumb: { date: string; number: number; template: Template; goal: number },
  tries: SavedTry[]
): SavedCrumbResult => {
  const capped = tries.slice(0, MAX_TRIES);
  const solved = capped.map(({ score }) => score).filter(isFiniteNumber);
  const best = bestScore(solved, crumb.template);
  return {
    date: crumb.date,
    number: crumb.number,
    template: crumb.template,
    goal: crumb.goal,
    tries: capped,
    completed: capped.length >= MAX_TRIES,
    bestScore: best ?? null,
    goalReached: best !== undefined && reachesGoal(crumb, best),
  };
};

const parseSavedResult = (value: unknown): SavedCrumbResult | null => {
  if (!isPlainObject(value)) return null;
  if (
    typeof value.date !== 'string' ||
    !isIsoDate(value.date) ||
    !isFiniteNumber(value.number) ||
    !isTemplate(value.template) ||
    !isFiniteNumber(value.goal) ||
    !Array.isArray(value.tries) ||
    value.tries.length > MAX_TRIES ||
    !value.tries.every(isSavedTry)
  ) {
    return null;
  }
  const expectedKind = value.template === 'linked-list-index-drift' ? 'operations' : 'arrangement';
  if (!value.tries.every((saved) => saved.input.kind === expectedKind)) return null;
  const { date, number, template, goal } = value;
  return summarizeResult({ date, number, template, goal }, value.tries);
};

const readStoredEntries = (store: StorageLike): SavedCrumbResult[] => {
  let parsed: unknown;
  try {
    const raw = store.getItem(HISTORY_STORAGE_KEY);
    if (raw === null) return [];
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (
    !isPlainObject(parsed) ||
    parsed.version !== HISTORY_VERSION ||
    !isPlainObject(parsed.results)
  )
    return [];
  return Object.values(parsed.results)
    .map(parseSavedResult)
    .filter((result): result is SavedCrumbResult => result !== null);
};

const dedupeEntries = (entries: SavedCrumbResult[]): Record<string, SavedCrumbResult> => {
  const results: Record<string, SavedCrumbResult> = {};
  entries.forEach((result) => {
    const existing = results[result.date];
    if (!existing || result.tries.length >= existing.tries.length) results[result.date] = result;
  });
  return results;
};

/** The saved history, or an empty one when nothing valid is saved. Malformed days are skipped. */
export function loadHistory(storage?: StorageLike | null): CrumbHistory {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return emptyHistory();
  return { version: HISTORY_VERSION, results: dedupeEntries(readStoredEntries(store)) };
}

/** Saves `history`, returning false when storage is unavailable, full, or blocked. */
export function saveHistory(history: CrumbHistory, storage?: StorageLike | null): boolean {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

/** Validated saved tries matching `crumb`'s date, identity, and input constraints. */
export function savedTriesForCrumb(history: CrumbHistory, crumb: Crumb): SavedTry[] {
  if (!isIsoDate(crumb.date)) return [];
  const saved = Object.values(history.results).find((result) => result.date === crumb.date);
  if (
    !saved ||
    saved.number !== crumb.number ||
    saved.template !== crumb.template ||
    saved.goal !== crumb.goal ||
    saved.tries.length > MAX_TRIES ||
    !saved.tries.every((entry) => isValidTryForCrumb(crumb, entry))
  ) {
    return [];
  }
  return [...saved.tries];
}

/** A copy of `history` with the crumb's day set to `tries`. */
export function recordCrumbTries(
  history: CrumbHistory,
  crumb: Crumb,
  tries: SavedTry[]
): CrumbHistory {
  if (!isIsoDate(crumb.date)) return history;
  return {
    version: HISTORY_VERSION,
    results: {
      ...history.results,
      [crumb.date]: summarizeResult(
        {
          date: crumb.date,
          number: crumb.number,
          template: crumb.template,
          goal: crumb.goal,
        },
        tries
      ),
    },
  };
}

/** Merges `tries` for `crumb` into the latest stored history without losing other days or overwriting divergent same-day progress. */
const persistCrumbTriesWithStatus = (
  crumb: Crumb,
  tries: SavedTry[],
  storage?: StorageLike | null
): PersistOutcome => {
  const latest = loadHistory(storage);
  if (!isIsoDate(crumb.date)) return { status: 'saved', history: latest, tries };
  const existingTries = savedTriesForCrumb(latest, crumb);
  if (existingTries.length > 0 && !extendsExisting(existingTries, tries)) {
    return {
      status: sameTries(existingTries, tries) ? 'saved' : 'synced',
      history: latest,
      tries: existingTries,
    };
  }
  const next = recordCrumbTries(latest, crumb, tries);
  if (!saveHistory(next, storage)) {
    return { status: 'failed', history: latest, tries: existingTries };
  }
  return { status: 'saved', history: next, tries: next.results[crumb.date]?.tries ?? tries };
};

/** Serializes cross-tab history writes with Web Locks when available and reports whether the write saved, reconciled, or failed. */
export async function persistCrumbTriesLocked(
  crumb: Crumb,
  tries: SavedTry[],
  storage?: StorageLike | null
): Promise<PersistOutcome> {
  const run = () => persistCrumbTriesWithStatus(crumb, tries, storage);
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks?.request) return run();
  try {
    return await locks.request(HISTORY_STORAGE_KEY, run);
  } catch {
    return run();
  }
}

const completedDays = (history: CrumbHistory) =>
  new Set(
    Object.values(history.results)
      .filter((entry) => entry.completed && isIsoDate(entry.date))
      .map((entry) => dayNumber(entry.date))
  );

const runEndingAt = (days: Set<number>, last: number) => {
  let length = 0;
  while (days.has(last - length)) length += 1;
  return length;
};

/** Days in a row finished up to today, or up to yesterday while today is still open. */
export function currentStreak(history: CrumbHistory, todayDate: string | undefined): number {
  if (!isIsoDate(todayDate)) return 0;
  const days = completedDays(history);
  const today = dayNumber(todayDate);
  if (days.has(today)) return runEndingAt(days, today);
  const yesterday = dayNumber(previousIsoDate(todayDate));
  return days.has(yesterday) ? runEndingAt(days, yesterday) : 0;
}

/** Streak for `crumb`'s date, ignoring today's stored entry if it fails validation for `crumb`. */
export function streakForCrumb(history: CrumbHistory, crumb: Crumb): number {
  if (!isIsoDate(crumb.date)) return 0;
  const hasEntryForToday = Object.values(history.results).some(
    (entry) => entry.date === crumb.date
  );
  if (!hasEntryForToday || savedTriesForCrumb(history, crumb).length > 0) {
    return currentStreak(history, crumb.date);
  }
  const filtered: Record<string, SavedCrumbResult> = {};
  Object.entries(history.results).forEach(([key, entry]) => {
    if (entry.date !== crumb.date) filtered[key] = entry;
  });
  return currentStreak({ version: HISTORY_VERSION, results: filtered }, crumb.date);
}

/** The most days in a row ever finished. */
export function longestStreak(history: CrumbHistory): number {
  const days = completedDays(history);
  let longest = 0;
  days.forEach((day) => {
    if (days.has(day + 1)) return;
    longest = Math.max(longest, runEndingAt(days, day));
  });
  return longest;
}
