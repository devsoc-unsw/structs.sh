// The replies the crumbs fixture API (bombadil/fixtureApi.mjs) can give
// /crumbs (3a.1), and what the page must show for each. Pure, so the server
// (in Node) and the spec (in the browser) use the same list. A cookie names
// the reply for the next request; the server names the reply it really sent
// in a Server-Timing header and in the answer cookie (ANSWER_COOKIE), which
// is how the spec learns it.
//
// The crumbs are the e2e suite's fixture crumbs, each with its own date. The
// failed statuses carry the real server's `{"error": ...}` body. The 200
// replies that hold no crumb each have one fault only, on a valid crumb where
// they can. No reply ever holds the solver's `best`.
import type { CrumbResponse } from '../../e2e/support/crumbs-shapes.ts';
import { CRUMBS_12 } from '../../e2e/support/crumbs-fixtures.ts';
import { DRIFT_26 } from '../../e2e/support/crumbs-list-fixtures.ts';
import { BUBBLE_21, INSERTION_22 } from '../../e2e/support/crumbs-sorting-fixtures.ts';
import { AVL_23, FORCED_24, UPSET_25 } from '../../e2e/support/crumbs-tree-fixtures.ts';

export const REPLY_COOKIE = 'bombadil-crumbs';
export const SERVER_TIMING_NAME = 'reply';
export const DEFAULT_REPLY = 'quicksort';
export const SLOW_PREFIX = 'slow-';
export const SLOW_MS = 1500;
/** How long a slow reply's second half of the body comes after its headers. */
export const BODY_MS = 600;

/** A crumb as the server sends it: the API's shape with an optional date. */
export type ServedCrumb = CrumbResponse & { date?: string };
/** The notices /crumbs shows instead of a game. */
export type Notice = 'unavailable' | 'unreachable' | 'error';
/** What the page must show for a reply. */
export type ReplyView =
  | { kind: 'crumb'; crumb: ServedCrumb }
  /** logsError: the client logs one console.error for it. */
  | { kind: 'notice'; notice: Notice; logsError: boolean };
/** delayMs: before the headers; bodyDelayMs: then before the second half of the body (0: all at once). */
export type Reply = { status: number; contentType: string; body: string; delayMs: number; bodyDelayMs: number; view: ReplyView };

const JSON_TYPE = 'application/json; charset=utf-8';
const HTML_TYPE = 'text/html; charset=utf-8';

/** The fixture crumbs by reply name, each given its own date. */
const DATED: Record<string, ServedCrumb> = {
  quicksort: { ...CRUMBS_12.crumb, date: '2026-10-03' } as ServedCrumb,
  bubble: { ...BUBBLE_21.crumb, date: '2026-10-04' } as ServedCrumb,
  insertion: { ...INSERTION_22.crumb, date: '2026-10-05' } as ServedCrumb,
  avl: { ...AVL_23.crumb, date: '2026-10-06' } as ServedCrumb,
  'forced-order': { ...FORCED_24.crumb, date: '2026-10-07' } as ServedCrumb,
  upset: { ...UPSET_25.crumb, date: '2026-10-08' } as ServedCrumb,
  'index-drift': { ...DRIFT_26.crumb, date: '2026-10-09' } as ServedCrumb,
};
const { date: _quicksortDate, ...undated } = DATED.quicksort;
const CRUMBS: Record<string, ServedCrumb> = { ...DATED, undated: undated as ServedCrumb };

const FAILED: Record<string, [number, Notice, string]> = {
  'status-404': [404, 'unavailable', 'No crumb for today yet.'],
  'status-502': [502, 'unreachable', 'Bad gateway.'],
  'status-503': [503, 'unreachable', 'The crumbs service is unavailable.'],
  'status-504': [504, 'unreachable', 'The gateway timed out.'],
  'status-400': [400, 'error', 'Bad request.'],
  'status-429': [429, 'error', 'Too many requests.'],
  'status-500': [500, 'error', 'Internal server error.'],
};

/** A crumb with `key` set to `value`, or taken away when `value` is undefined. */
function changed(crumb: ServedCrumb, key: string, value?: unknown): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...crumb };
  if (value === undefined) delete copy[key];
  else copy[key] = value;
  return copy;
}

const quicksort = DATED.quicksort as Extract<ServedCrumb, { template: 'quicksort-most-comparisons' }>;
const forced = DATED['forced-order'] as Extract<ServedCrumb, { template: 'bst-forced-order' }>;
const drift = DATED['index-drift'] as Extract<ServedCrumb, { template: 'linked-list-index-drift' }>;
const wholeBody = JSON.stringify(quicksort);

/** 200 bodies that are no crumb, each with one fault. */
const BROKEN: Record<string, { body: string; contentType?: string }> = {
  html: { body: '<!doctype html><html><head><title>structs.sh</title></head><body><div id="root"></div></body></html>', contentType: HTML_TYPE },
  empty: { body: '' },
  'cut-off': { body: wholeBody.slice(0, Math.floor(wholeBody.length / 2)) },
  'null-body': { body: 'null' },
  'list-body': { body: '[]' },
  'unknown-template': { body: JSON.stringify(changed(quicksort, 'template', 'heapsort-most-swaps')) },
  'no-values': { body: JSON.stringify(changed(quicksort, 'values')) },
  'empty-values': { body: JSON.stringify(changed(quicksort, 'values', [])) },
  'text-value': { body: JSON.stringify(changed(quicksort, 'values', quicksort.values.map((v, i) => (i === 2 ? String(v) : v)))) },
  'fixed-outside': { body: JSON.stringify(changed(quicksort, 'fixed', [...quicksort.fixed.slice(0, -1), quicksort.values.length])) },
  'no-goal': { body: JSON.stringify(changed(quicksort, 'goal')) },
  'bubble-no-passes': { body: JSON.stringify(changed(DATED.bubble, 'targetPasses')) },
  // 9 comes right after 3, so 1 can no longer follow it.
  'not-a-tree': { body: JSON.stringify(changed(forced, 'targetTree', [6, 3, 9, 1, 2, 5, 4, 7, 8, 10])) },
  'other-tree-keys': { body: JSON.stringify(changed(forced, 'targetTree', forced.targetTree.map((key) => key + 1))) },
  'drift-with-values': { body: JSON.stringify(changed(drift, 'values', [...drift.start])) },
  'blank-date': { body: JSON.stringify(changed(quicksort, 'date', ' ')) },
  'number-date': { body: JSON.stringify(changed(quicksort, 'date', 20261003)) },
};

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const quick = (status: number, contentType: string, body: string, view: ReplyView): Reply => ({ status, contentType, body, delayMs: 0, bodyDelayMs: 0, view });

/** Every named reply, answered at once. `slow-<name>` comes from replyNamed. */
export const REPLIES: Readonly<Record<string, Reply>> = deepFreeze({
  ...Object.fromEntries(Object.entries(CRUMBS).map(([name, crumb]) => [name, quick(200, JSON_TYPE, JSON.stringify(crumb), { kind: 'crumb', crumb })])),
  ...Object.fromEntries(Object.entries(FAILED).map(([name, [status, notice, error]]) =>
    [name, quick(status, JSON_TYPE, JSON.stringify({ error }), { kind: 'notice', notice, logsError: false })])),
  ...Object.fromEntries(Object.entries(BROKEN).map(([name, { body, contentType }]) =>
    [name, quick(200, contentType ?? JSON_TYPE, body, { kind: 'notice', notice: 'error', logsError: true })])),
});

/**
 * The reply a name asks for: `slow-<name>` is <name> with its headers and the
 * first half of its body after SLOW_MS, the rest BODY_MS later. Null for an
 * unknown name.
 */
export function replyNamed(name: string): Reply | null {
  if (Object.hasOwn(REPLIES, name)) return REPLIES[name];
  const base = name.startsWith(SLOW_PREFIX) ? name.slice(SLOW_PREFIX.length) : null;
  return base !== null && Object.hasOwn(REPLIES, base) ? { ...REPLIES[base], delayMs: SLOW_MS, bodyDelayMs: BODY_MS } : null;
}

/** The value of the cookie `name` in a Cookie header (or document.cookie), or null. */
export function cookieValue(cookieHeader: string | undefined, name: string): string | null {
  for (const part of (cookieHeader ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at >= 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

/** The name a Cookie header asks for, or DEFAULT_REPLY with no cookie, no header or an unknown name. */
export function replyNameOf(cookieHeader: string | undefined): string {
  const name = cookieValue(cookieHeader, REPLY_COOKIE);
  return name !== null && replyNamed(name) !== null ? name : DEFAULT_REPLY;
}

/**
 * The cookie the server sets with every answer, so the spec learns of each
 * as soon as its headers come. Resource timing would miss some: Chrome
 * leaves a `no-store` answer out of it until its body is read, and the
 * client has no need to read a failed one's.
 */
export const ANSWER_COOKIE = 'bombadil-crumbs-answer';

/**
 * The cookie naming the browser the server counts for. The server gives a
 * browser without one a new name with its first answer, so browsers sharing
 * one fixture API (runs side by side) are counted apart.
 */
export const CLIENT_COOKIE = 'bombadil-crumbs-client';

/**
 * The last answer, as the server notes it for this browser. `seq` counts the
 * requests it had received from the browser when this one came, abandoned
 * ones included; `receivedAt` is when it came (ms since 1970); `logged`
 * counts the answers sent so far whose reply makes the client log an error
 * (less those whose client left before the rest of the body), and
 * `abandoned` the requests whose client left before a slow answer ended.
 */
export type AnswerNote = { seq: number; receivedAt: number; logged: number; abandoned: number; name: string };

/** The answer cookie's value for a note. */
export const answerCookieValue = ({ seq, receivedAt, logged, abandoned, name }: AnswerNote): string =>
  [seq, receivedAt, logged, abandoned, name].join('.');

/** The note in a Cookie header (or document.cookie), or null when there is none or it does not parse. */
export function answerNoteOf(cookieHeader: string | undefined): AnswerNote | null {
  const parts = cookieValue(cookieHeader, ANSWER_COOKIE)?.split('.') ?? [];
  if (parts.length !== 5) return null;
  const [seq, receivedAt, logged, abandoned] = parts.slice(0, 4).map(Number);
  const name = parts[4];
  if (![seq, receivedAt, logged, abandoned].every(Number.isSafeInteger) || replyNamed(name) === null) return null;
  return { seq, receivedAt, logged, abandoned, name };
}
