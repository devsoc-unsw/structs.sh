// Helpers shared by the crumbs unit tests (3a.1): frozen inputs, the e2e
// fixture crumbs each reply serves, and the reply names the contract lists.
// The fixtures are imported from e2e/support so the replies are checked against
// the crumbs the e2e suite already knows, not against a copy.
import assert from 'node:assert/strict';
import { CRUMBS_12 } from '../../e2e/support/crumbs-fixtures.ts';
import { DRIFT_26 } from '../../e2e/support/crumbs-list-fixtures.ts';
import { BUBBLE_21, INSERTION_22 } from '../../e2e/support/crumbs-sorting-fixtures.ts';
import { AVL_23, FORCED_24, UPSET_25 } from '../../e2e/support/crumbs-tree-fixtures.ts';

export const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
export const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
/** A plain deep copy, so a frozen fixture can be changed in a test. */
export const copy = (value) => JSON.parse(JSON.stringify(value));

/** Each dated crumb reply and the fixture crumb it serves (plus a date). */
export const FIXTURE_OF = {
  quicksort: CRUMBS_12.crumb,
  bubble: BUBBLE_21.crumb,
  insertion: INSERTION_22.crumb,
  avl: AVL_23.crumb,
  'forced-order': FORCED_24.crumb,
  upset: UPSET_25.crumb,
  'index-drift': DRIFT_26.crumb,
};
export const DATED = Object.keys(FIXTURE_OF);
export const CRUMB_NAMES = [...DATED, 'undated'];
/** Failed statuses and the notice each must show; none logs. */
export const FAILED = {
  'status-404': [404, 'unavailable'],
  'status-502': [502, 'unreachable'],
  'status-503': [503, 'unreachable'],
  'status-504': [504, 'unreachable'],
  'status-400': [400, 'error'],
  'status-429': [429, 'error'],
  'status-500': [500, 'error'],
};
/** 200 replies with no crumb: the `error` notice, and one console.error. */
export const BROKEN = [
  'html', 'empty', 'cut-off', 'null-body', 'list-body', 'unknown-template', 'no-values', 'empty-values',
  'text-value', 'fixed-outside', 'no-goal', 'bubble-no-passes', 'not-a-tree', 'other-tree-keys',
  'drift-with-values', 'blank-date', 'number-date',
];
export const ALL_NAMES = [...CRUMB_NAMES, ...Object.keys(FAILED), ...BROKEN];

export const NOTICE_TEXT = {
  unavailable: 'Today’s crumb isn’t ready yet. Check back soon.',
  unreachable: 'Can’t reach the crumbs server right now. Check your connection and try again.',
  error: 'Couldn’t load today’s crumb. Try again in a moment.',
};

/** Whether `value` holds a key `key` anywhere inside it. */
export const hasKeyDeep = (value, key) =>
  value !== null && typeof value === 'object' &&
  (Object.hasOwn(value, key) || Object.values(value).some((inner) => hasKeyDeep(inner, key)));

/** `fn(...args)` on deep-frozen args returns the first argument itself. */
export function expectSame(name, fn, args, why) {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.equal(actual, frozen[0], `${name}(${frozen.map(show).join(', ')}) should return its first argument, the same object, because ${why}; got ${show(actual)}${actual === frozen[0] ? '' : ' (a different object)'}`);
}
/** `fn(...args)` on deep-frozen args deep-equals `expected`. */
export function expectCall(name, fn, args, expected, why) {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.deepEqual(actual, expected, `${name}(${frozen.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
}

// Array crumbs (3a.2) ------------------------------------------------------------
/** The replies whose crumb is played by swapping numbers, and the slots each locks, by hand. */
export const LOCKED_OF = {
  quicksort: [1, 4, 6],
  undated: [1, 4, 6],
  bubble: [1, 4, 6],
  insertion: [1, 4],
  avl: [0, 5],
  'forced-order': [],
  upset: [0, 1, 5, 9, 11, 12],
};
export const ARRAY_NAMES = Object.keys(LOCKED_OF);
/** Each array reply's starting values, by hand (undated is quicksort's crumb). */
export const START_OF = {
  quicksort: [8, 1, 6, 3, 2, 7, 4, 5],
  undated: [8, 1, 6, 3, 2, 7, 4, 5],
  bubble: [6, 2, 8, 1, 5, 3, 7, 4],
  insertion: [5, 3, 8, 1, 7, 2, 6, 4],
  avl: [5, 1, 3, 8, 6, 7, 2, 4],
  'forced-order': [3, 6, 9, 1, 2, 5, 4, 7, 8, 10],
  upset: [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9],
};
/** Replies that serve no array crumb, and names no reply has. */
export const NOT_ARRAY_NAMES = ['index-drift', 'slow-index-drift', 'status-404', 'slow-status-500', 'html', 'cut-off', 'nope', 'slow-nope', '', 'Quicksort', '__proto__'];

/** A small seeded random number generator (mulberry32), so a random walk is the same every run. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** `values` with the free slots shuffled by `random`; locked slots stay put. */
export function shuffledFree(values, locked, random) {
  const free = values.map((_, i) => i).filter((i) => !locked.includes(i));
  const out = [...values];
  for (let k = free.length - 1; k > 0; k -= 1) {
    const j = Math.floor(random() * (k + 1));
    [out[free[k]], out[free[j]]] = [out[free[j]], out[free[k]]];
  }
  return out;
}
