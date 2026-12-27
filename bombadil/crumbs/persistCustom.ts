// Custom actions for Checkpoint 3c.2 (localStorage seeding/corruption,
// QuotaExceededError injection, cross-tab StorageEvent & BroadcastChannel
// delivery, and follower duplicate-write detection) plus the spec's
// independent sessionStorage ledger.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { REPLY_COOKIE } from './crumbReplies.ts';
import type { Tried } from './crumbScores.ts';
import { storage } from './crumbsClicks.ts';
import { HISTORY_KEY } from './crumbsCustom.ts';
import { QUICKSORT_DATE, QUICKSORT_GOAL, QUICKSORT_NUMBER, QUICKSORT_START, savedHistoryJson, type SavedPersistTry } from './persistChecks.ts';

export const PERSIST_LEDGER_KEY = 'bombadil.persist.ledger';
export const PERSIST_SIGNAL_KEY = 'bombadil.persist.signal';
const FOLLOWER_WRITES_KEY = 'bombadil.persist.followerWrites';

export type PersistLedger = {
  streakDays: number;
  tries: Tried[];
  savedTries: SavedPersistTry[];
  values: number[];
};

export type PersistSignal =
  | { seq: number; type: 'externalSync'; tries: Tried[]; savedTries: SavedPersistTry[]; values: number[] }
  | { seq: number; type: 'followed'; values: number[]; score: number; goal: boolean }
  | { seq: number; type: 'channelResultSent' }
  | { seq: number; type: 'setStorageFailing'; failing: boolean };

let signalSeq = 0;
let followerSpyInstalled = false;

function writeLedger(win: Window, ledger: PersistLedger): void {
  storage(win)?.setItem(PERSIST_LEDGER_KEY, JSON.stringify(ledger));
}

export function readLedger(win: Window): PersistLedger {
  const raw = storage(win)?.getItem(PERSIST_LEDGER_KEY);
  if (raw) {
    try {
      const p = JSON.parse(raw) as Partial<PersistLedger>;
      if (typeof p.streakDays === 'number' && Array.isArray(p.tries) && Array.isArray(p.savedTries) && Array.isArray(p.values)) {
        return {
          streakDays: p.streakDays,
          tries: p.tries as Tried[],
          savedTries: p.savedTries as SavedPersistTry[],
          values: p.values as number[],
        };
      }
    } catch {
      // fall through
    }
  }
  return { streakDays: 0, tries: [], savedTries: [], values: [...QUICKSORT_START] };
}

export function updateLedger(win: Window, next: PersistLedger): void {
  writeLedger(win, next);
}

function writeSignal(win: Window, signal: PersistSignal): void {
  storage(win)?.setItem(PERSIST_SIGNAL_KEY, JSON.stringify(signal));
}

export function readSignal(win: Window): PersistSignal | null {
  const raw = storage(win)?.getItem(PERSIST_SIGNAL_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PersistSignal;
  } catch {
    return null;
  }
}

export function readFollowerWrites(win: Window): number {
  const n = Number(storage(win)?.getItem(FOLLOWER_WRITES_KEY) ?? '0');
  return Number.isFinite(n) ? n : 0;
}

/** Sets the fixture reply cookie, seeds localStorage['crumbs.history'], and resets the spec's ledger. */
export const seedPersistStorage = registerCustomAction(
  'seedPersistStorage',
  async (doc: Document, win: Window, payload: string) => {
    const { reply, rawHistory, streakDays } = JSON.parse(payload) as {
      reply: string;
      rawHistory: string | null;
      streakDays: number;
    };
    doc.cookie = `${REPLY_COOKIE}=${reply}; path=/; SameSite=Lax`;
    if (rawHistory === null) win.localStorage.removeItem(HISTORY_KEY);
    else win.localStorage.setItem(HISTORY_KEY, rawHistory);
    writeLedger(win, { streakDays, tries: [], savedTries: [], values: [...QUICKSORT_START] });
    storage(win)?.removeItem(PERSIST_SIGNAL_KEY);
    storage(win)?.setItem(FOLLOWER_WRITES_KEY, '0');
  },
);

/** Simulates another tab updating crumbs.history and firing a real browser StorageEvent. */
export const syncOtherTabStorage = registerCustomAction(
  'syncOtherTabStorage',
  async (_doc: Document, win: Window, payload: string) => {
    const { rawHistory, tries, savedTries, values } = JSON.parse(payload) as {
      rawHistory: string;
      tries: Tried[];
      savedTries: SavedPersistTry[];
      values: number[];
    };
    const oldValue = win.localStorage.getItem(HISTORY_KEY);
    win.localStorage.setItem(HISTORY_KEY, rawHistory);
    win.dispatchEvent(
      new StorageEvent('storage', {
        key: HISTORY_KEY,
        oldValue,
        newValue: rawHistory,
        storageArea: win.localStorage,
        url: win.location.href,
      }),
    );
    const cur = readLedger(win);
    writeLedger(win, {
      streakDays: tries.length >= 3 ? cur.streakDays + 1 : cur.streakDays,
      tries,
      savedTries,
      values: tries.length >= 3 ? values : cur.values,
    });
    signalSeq += 1;
    writeSignal(win, { seq: signalSeq, type: 'externalSync', tries, savedTries, values });
  },
);

/** Simulates another tab starting a run over BroadcastChannel('crumbs') and spies on follower localStorage writes. */
export const broadcastOtherTabRun = registerCustomAction(
  'broadcastOtherTabRun',
  async (_doc: Document, win: Window, payload: string) => {
    const { key, arrangement, score, goal } = JSON.parse(payload) as {
      key: string;
      arrangement: number[];
      score: number;
      goal: boolean;
    };
    storage(win)?.setItem(FOLLOWER_WRITES_KEY, '0');
    if (!followerSpyInstalled) {
      followerSpyInstalled = true;
      const proto = Object.getPrototypeOf(win.localStorage) as Storage;
      const origSetItem = proto.setItem;
      proto.setItem = function spySetItem(this: Storage, k: string, v: string): void {
        if (this === win.localStorage && k === HISTORY_KEY) {
          const prev = readFollowerWrites(win);
          storage(win)?.setItem(FOLLOWER_WRITES_KEY, String(prev + 1));
        }
        origSetItem.call(this, k, v);
      };
    }
    const ch = new BroadcastChannel('crumbs');
    ch.postMessage({
      type: 'run',
      key,
      input: { kind: 'arrangement', arrangement },
      scores: [],
      speed: 5,
      date: QUICKSORT_DATE,
    });
    ch.close();
    signalSeq += 1;
    writeSignal(win, { seq: signalSeq, type: 'followed', values: arrangement, score, goal });
  },
);

/**
 * Simulates another tab finishing and delivering its BroadcastChannel result
 * WITHOUT writing localStorage (so an ignored `result` message cannot be
 * masked by the 3s resultFromStorage fallback, and any client localStorage
 * write is caught by `noFollowerSave`).
 */
export const broadcastOtherTabResult = registerCustomAction(
  'broadcastOtherTabResult',
  async (_doc: Document, win: Window, payload: string) => {
    const { key, arrangement, score } = JSON.parse(payload) as {
      key: string;
      arrangement: number[];
      score: number;
    };
    const rawHistory = savedHistoryJson([
      {
        date: QUICKSORT_DATE,
        number: QUICKSORT_NUMBER,
        template: 'quicksort-most-comparisons',
        goal: QUICKSORT_GOAL,
        tries: [{ arrangement, score }],
      },
    ]);
    const history = JSON.parse(rawHistory) as { results: Record<string, { tries: unknown[] }> };
    const tries = history.results[QUICKSORT_DATE]?.tries ?? [];
    const ch = new BroadcastChannel('crumbs');
    ch.postMessage({ type: 'playback', key, change: { action: 'finish' }, date: QUICKSORT_DATE });
    ch.postMessage({
      type: 'result',
      key,
      result: { score, tries, outcome: { status: 'saved', history, tries } },
      date: QUICKSORT_DATE,
    });
    ch.close();
    signalSeq += 1;
    writeSignal(win, { seq: signalSeq, type: 'channelResultSent' });
  },
);

/** Injects QuotaExceededError for localStorage['crumbs.history'] on the current document only (resets on Reload). */
export const failStorageWrites = registerCustomAction(
  'failStorageWrites',
  async (_doc: Document, win: Window) => {
    const proto = Object.getPrototypeOf(win.localStorage) as Storage;
    const origSetItem = proto.setItem;
    proto.setItem = function patchedSetItem(this: Storage, key: string, value: string): void {
      if (this === win.localStorage && key === HISTORY_KEY) {
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      }
      origSetItem.call(this, key, value);
    };
    signalSeq += 1;
    writeSignal(win, { seq: signalSeq, type: 'setStorageFailing', failing: true });
  },
);
