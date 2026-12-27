// Pure history builders, corrupt storage fixtures, and UI state comparisons
// for Checkpoint 3c.2 (localStorage persistence, mid-game/mid-run reload,
// cross-tab sync, QuotaExceededError save-failure alert, and 404/503 recovery).
// No Bombadil imports; unit tested in Node.
import type { Tried } from './crumbScores.ts';
import type { PersistWatch } from './persistWatch.ts';
import { chipOf } from './runChecks.ts';
import { STRIP_WIDTH, type SeenStrip } from './stripChecks.ts';
import { firstDifference } from './swapChecks.ts';

export const QUICKSORT_DATE = '2026-10-03';
export const YESTERDAY_DATE = '2026-10-02';
export const QUICKSORT_NUMBER = 12;
export const QUICKSORT_GOAL = 34;
export const QUICKSORT_START: readonly number[] = [8, 1, 6, 3, 2, 7, 4, 5];
export const QUICKSORT_FIXED: readonly number[] = [1, 4, 6];
/** Swap 2 <-> 7 from start: 34 comparisons (reaches goal). */
export const QUICKSORT_GOAL_ARR: readonly number[] = [8, 1, 5, 3, 2, 7, 4, 6];
/** Swap 5 <-> 7 from start: 36 comparisons (beats goal). */
export const QUICKSORT_HIGH_ARR: readonly number[] = [8, 1, 6, 3, 2, 5, 4, 7];

export const SAVE_FAILED_ALERT = 'Couldn’t save progress to this browser.';
export const SYNCED_MESSAGE = 'Updated from another tab.';
const GOAL_BADGE = 'Goal reached ⭐';
const GOAL_NUDGE = 'Goal reached! Swap and run again to go higher.';
const MAX_TRIES = 3;

export const NOTICE_TEXT: Readonly<Record<'unavailable' | 'unreachable', string>> = {
  unavailable: 'Today’s crumb isn’t ready yet. Check back soon.',
  unreachable: 'Can’t reach the crumbs server right now. Check your connection and try again.',
};

export type SavedPersistTry = { arrangement: readonly number[]; score: number };
export type SavedDaySpec = {
  date: string;
  number: number;
  template: 'quicksort-most-comparisons';
  goal: number;
  tries: readonly SavedPersistTry[];
};

export type SeenPersistSlot = { value: string; disabled: boolean };
export type SeenPersistPage =
  | { kind: 'notice'; text: string; canRetry: boolean }
  | {
      kind: 'crumb';
      slots: SeenPersistSlot[];
      chips: string[];
      triesLeft: string;
      scoreLabel: string | null;
      badge: string | null;
      streak: string | null;
      messages: string[];
      alerts: string[];
      sharePresent: boolean;
      runDisabled: boolean;
      skipDisabled: boolean;
      liveScore: string;
      strip: SeenStrip | null;
    };

export type ExpectedPersistView =
  | { kind: 'notice'; notice: 'unavailable' | 'unreachable' }
  | {
      kind: 'crumb';
      status: 'ready' | 'running' | 'scoring' | 'over';
      values: readonly number[];
      tries: readonly Tried[];
      streakDays: number;
      syncedNote: boolean;
      saveFailed: boolean;
      /** The comparisons the score card may show; null while a run plays, as they move. */
      live: readonly number[] | null;
    };

/** Yesterday's completed crumb (2026-10-02) so today starts with a 1-day streak. */
export function yesterdayCompletedEntry(): SavedDaySpec {
  return {
    date: YESTERDAY_DATE,
    number: 11,
    template: 'quicksort-most-comparisons',
    goal: 30,
    tries: [
      { arrangement: [4, 2, 6, 8, 1, 5, 3, 7], score: 32 },
      { arrangement: [4, 2, 6, 8, 1, 5, 3, 7], score: 32 },
      { arrangement: [4, 2, 6, 8, 1, 5, 3, 7], score: 32 },
    ],
  };
}

/** Builds a valid v1 `crumbs.history` JSON string matching client/src/crumbs/history.ts. */
export function savedHistoryJson(days: readonly SavedDaySpec[]): string {
  const results: Record<string, unknown> = {};
  for (const day of days) {
    const capped = day.tries.slice(0, MAX_TRIES);
    const best = capped.length === 0 ? null : Math.max(...capped.map((t) => t.score));
    results[day.date] = {
      date: day.date,
      number: day.number,
      template: day.template,
      goal: day.goal,
      tries: capped.map((t) => ({
        input: { kind: 'arrangement', arrangement: [...t.arrangement] },
        score: t.score,
      })),
      completed: capped.length >= MAX_TRIES,
      bestScore: best,
      goalReached: best !== null && best >= day.goal,
    };
  }
  return JSON.stringify({ version: 1, results });
}

/** Alternates between unparseable JSON and malformed-schema JSON for corrupt-storage testing. */
export function corruptStorageValue(cycle: number): string {
  if (cycle % 2 === 0) return '{corrupt-crumbs-history';
  return JSON.stringify({
    version: 1,
    results: {
      [QUICKSORT_DATE]: {
        date: QUICKSORT_DATE,
        number: QUICKSORT_NUMBER,
        template: 'quicksort-most-comparisons',
        goal: QUICKSORT_GOAL,
        tries: 'not-an-array',
      },
    },
  });
}

/** Compares `localStorage['crumbs.history']` for `date` against exact expected tries (arrangement, score, summary); null when matching. */
export function savedHistoryDifference(
  rawJson: string | null,
  date: string,
  expectedTries: readonly SavedPersistTry[],
): string | null {
  if (expectedTries.length === 0) {
    if (rawJson === null) return null;
    try {
      const parsed = JSON.parse(rawJson) as { version?: unknown; results?: Record<string, { tries?: unknown }> };
      const entry = parsed?.version === 1 && parsed.results && typeof parsed.results === 'object' ? parsed.results[date] : undefined;
      if (entry === undefined) return null;
      return !Array.isArray(entry.tries) || entry.tries.length === 0
        ? null
        : `expected no saved tries for ${date}, found ${JSON.stringify(entry.tries)}`;
    } catch {
      return null;
    }
  }
  if (rawJson === null) return `expected ${expectedTries.length} saved tries for ${date}, found null`;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return `crumbs.history is invalid JSON while expecting ${expectedTries.length} saved tries`;
  }
  const obj = parsed as { version?: unknown; results?: Record<string, Record<string, unknown>> };
  if (!obj || typeof obj !== 'object' || obj.version !== 1 || !obj.results || typeof obj.results !== 'object') {
    return `crumbs.history has unexpected shape`;
  }
  const entry = obj.results[date];
  if (!entry || typeof entry !== 'object') return `crumbs.history missing entry for ${date}`;
  const wantTries = expectedTries.map((t) => ({
    input: { kind: 'arrangement', arrangement: [...t.arrangement] },
    score: t.score,
  }));
  const best = Math.max(...expectedTries.map((t) => t.score));
  return firstDifference([
    ['saved tries', entry.tries, wantTries],
    ['saved completed', entry.completed, expectedTries.length >= MAX_TRIES],
    ['saved bestScore', entry.bestScore, best],
    ['saved goalReached', entry.goalReached, best >= QUICKSORT_GOAL],
  ]);
}

function highestSolved(tries: readonly Tried[]): Extract<Tried, { kind: 'solved' }> | null {
  let best: Extract<Tried, { kind: 'solved' }> | null = null;
  for (const t of tries) if (t.kind === 'solved' && (best === null || t.score > best.score)) best = t;
  return best;
}

const streakLabelOf = (days: number): string | null =>
  days <= 0 ? null : `${days} ${days === 1 ? 'day' : 'days'} 🔥`;

/** Compares the expected persistence/recovery view against the DOM snapshot; null when matching. */
export function persistStateDifference(
  expected: ExpectedPersistView,
  seen: SeenPersistPage | null,
  viewportWidth: number,
): string | null {
  if (seen === null) {
    return expected.kind === 'notice'
      ? `expected ${expected.notice} notice, saw neither crumb nor notice`
      : `expected crumb (${expected.status}), saw neither crumb nor notice`;
  }
  if (expected.kind === 'notice') {
    if (seen.kind !== 'notice') return `expected ${expected.notice} notice, saw crumb`;
    return firstDifference([
      ['notice text', seen.text, NOTICE_TEXT[expected.notice]],
      ['Try again clickable', seen.canRetry, true],
    ]);
  }
  if (seen.kind !== 'crumb') return `expected crumb (${expected.status}), saw notice ${JSON.stringify(seen.text)}`;

  const active = expected.status === 'running' || expected.status === 'scoring';
  const over = expected.status === 'over';
  const frozen = expected.status !== 'ready';
  const wantSlots: SeenPersistSlot[] = expected.values.map((v, i) => ({
    value: String(v),
    disabled: frozen || QUICKSORT_FIXED.includes(i),
  }));

  const isLiveRight = expected.live === null ? /^\d+$/.test(seen.liveScore) : expected.live.map(String).includes(seen.liveScore);
  const live = active ? [seen.liveScore] : [];
  const filled = [...expected.tries.map(chipOf), ...live];
  const wantChips = [...filled, ...Array.from({ length: Math.max(0, MAX_TRIES - filled.length) }, () => '–')];
  const last = expected.tries.at(-1);
  const best = highestSolved(expected.tries);
  const goalReached = over ? best?.goal === true : last?.kind === 'solved' && last.goal;
  const wantScore = over
    ? best === null ? null : `Highest ${best.score}`
    : last?.kind === 'solved' ? `Score ${last.score}` : null;
  const wantEndMsg =
    best === null
      ? 'Out of tries.'
      : `${best.goal ? 'You reached the goal!' : 'Out of tries.'} Your highest score was ${best.score}.`;
  const wantMessages = over
    ? ['', wantEndMsg]
    : [expected.status !== 'ready' ? '' : expected.syncedNote ? SYNCED_MESSAGE : goalReached ? GOAL_NUDGE : ''];
  const wantAlerts = expected.saveFailed ? [SAVE_FAILED_ALERT] : [];

  const diff = firstDifference([
    ['slots', seen.slots, wantSlots],
    ['try chips', seen.chips, wantChips],
    ['Tries left', seen.triesLeft, String(over ? 0 : MAX_TRIES - expected.tries.length)],
    ['Score', seen.scoreLabel, wantScore],
    ['comparisons', seen.liveScore, isLiveRight ? seen.liveScore : expected.live?.join(' or ') ?? 'a number'],
    ['Goal reached badge', seen.badge, goalReached ? GOAL_BADGE : null],
    ['streak', seen.streak, streakLabelOf(expected.streakDays)],
    ['messages', seen.messages, wantMessages],
    ['alerts', seen.alerts, wantAlerts],
    ['Share present', seen.sharePresent, over],
    ['Run disabled', seen.runDisabled, frozen],
    ['Skip disabled', seen.skipDisabled, expected.status !== 'running'],
  ]);
  if (diff !== null) return diff;

  if (viewportWidth > STRIP_WIDTH) {
    return seen.strip === null ? null : `phone strip shown at ${viewportWidth}px`;
  }
  if (seen.strip === null) return `phone strip missing at ${viewportWidth}px`;
  return firstDifference([
    ['strip value', seen.strip.value, seen.liveScore],
    ['strip goal', seen.strip.goal, `/ ${QUICKSORT_GOAL}`],
    ['strip mark', seen.strip.mark, goalReached ? '⭐' : ''],
    ['strip left', seen.strip.left, `${over ? 0 : MAX_TRIES - expected.tries.length} left`],
  ]);
}

/** What the page lets a player click: a way out of the page, Try again, Run and Skip. */
export type PersistControls = { leave: boolean; tryAgain: boolean; run: boolean; skip: boolean };

/** Whether something needed to go on, or to leave, cannot be clicked. */
export function controlsBlocked(status: PersistWatch['status'], can: PersistControls): boolean {
  switch (status) {
    case 'away':
    case 'loading':
      return false;
    case 'notice':
      return !can.leave || !can.tryAgain;
    case 'ready':
      return !can.leave || !can.run;
    case 'running':
      return !can.leave || !can.skip;
    case 'scoring':
    case 'over':
      return !can.leave;
    default:
      return status satisfies never;
  }
}
