// swapWatch.ts by keys (3a.7a): `moved` (Right 1, Left -1 on the picked slot)
// swaps the picked number with the next free slot that way, skipping locked
// ones, says `Swapped <picked value> and <other value>` and keeps the number
// picked in its new slot; with no free slot that way, or nothing picked, it is
// the same object. `cleared` (Escape) unpicks and keeps the values and what
// was said; with nothing picked it is the same object. Wanted states are
// written out by hand from the fixtures' crumbs, or come from a small model
// over LOCKED_OF, never from the code under test. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ARRAY_NAMES, LOCKED_OF, START_OF, deepFreeze, expectCall, expectSame, show } from './crumbsTestKit.mjs';
import { CLEARED, Q, free, moved, picked, said, swapped } from './keyTestKit.mjs';

const { swapTransition } = await import('./swapWatch.ts');

const next = (state, event, expected, why) => expectCall('swapTransition', swapTransition, [state, event], expected, why);
const same = (state, event, why) => expectSame('swapTransition', swapTransition, [state, event], why);
const RIGHT = moved(1);
const LEFT_ARROW = moved(-1);

describe('swapTransition: moved and cleared in every status', () => {
  const s = said(6, 8);
  /** [state, event, the state after or null for the same object, why] */
  const TABLE = [
    [{ status: 'away' }, RIGHT, null, 'no slots off /crumbs'],
    [{ status: 'away' }, LEFT_ARROW, null, 'no slots off /crumbs'],
    [{ status: 'away' }, CLEARED, null, 'no slots off /crumbs'],
    [{ status: 'loading' }, RIGHT, null, 'no crumb shown yet'],
    [{ status: 'loading' }, LEFT_ARROW, null, 'no crumb shown yet'],
    [{ status: 'loading' }, CLEARED, null, 'no crumb shown yet'],
    [free('quicksort', Q, s), RIGHT, null, 'nothing is picked, so an arrow moves nothing'],
    [free('quicksort', Q, s), LEFT_ARROW, null, 'nothing is picked, so an arrow moves nothing'],
    [free('quicksort', Q, s), CLEARED, null, 'nothing is picked, so Escape unpicks nothing'],
    [picked('quicksort', Q, 3, s), RIGHT, picked('quicksort', [8, 1, 6, 7, 2, 3, 4, 5], 5, said(3, 7)), 'slot 3 (3) goes right over locked slot 4 to slot 5 (7)'],
    [picked('quicksort', Q, 3, s), LEFT_ARROW, picked('quicksort', [8, 1, 3, 6, 2, 7, 4, 5], 2, said(3, 6)), 'slot 3 (3) goes left to its neighbour slot 2 (6)'],
    [picked('quicksort', Q, 3, s), CLEARED, free('quicksort', Q, s), 'Escape unpicks and keeps the values and the live line'],
    [picked('quicksort', Q, 0, s), RIGHT, picked('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], 2, said(8, 6)), 'slot 0 (8) goes right over locked slot 1 to slot 2 (6)'],
    [picked('quicksort', Q, 0, s), LEFT_ARROW, null, 'slot 0 is the first: no slot to its left'],
    [picked('quicksort', Q, 0, s), CLEARED, free('quicksort', Q, s), 'Escape unpicks the first slot too'],
    [picked('quicksort', Q, 7, s), RIGHT, null, 'slot 7 is the last: no slot to its right'],
    [picked('quicksort', Q, 7, s), LEFT_ARROW, picked('quicksort', [8, 1, 6, 3, 2, 5, 4, 7], 5, said(5, 7)), 'slot 7 (5) goes left over locked slot 6 to slot 5 (7)'],
    [picked('quicksort', Q, 7, s), CLEARED, free('quicksort', Q, s), 'Escape unpicks the last slot too'],
  ];
  for (const [state, event, expected, why] of TABLE) {
    it(`${show(event)} on ${state.status}${state.slot === undefined ? '' : ` slot ${state.slot}`}`, () => {
      if (expected === null) same(state, event, why);
      else next(state, event, expected, why);
    });
  }
});

describe('swapTransition: arrows at the ends and over locked slots', () => {
  it('avl: slot 0 is locked, so the first free slot has nowhere to go left', () => {
    const A = START_OF.avl; // [5, 1, 3, 8, 6, 7, 2, 4], slots 0 and 5 locked
    same(picked('avl', A, 1), LEFT_ARROW, 'slot 1 (1) has only locked slot 0 to its left');
    next(picked('avl', A, 1), RIGHT, picked('avl', [5, 3, 1, 8, 6, 7, 2, 4], 2, said(1, 3)), 'slot 1 (1) goes right to slot 2 (3)');
    next(picked('avl', A, 4), RIGHT, picked('avl', [5, 1, 3, 8, 2, 7, 6, 4], 6, said(6, 2)), 'slot 4 (6) goes right over locked slot 5 to slot 6 (2)');
    next(picked('avl', A, 6), LEFT_ARROW, picked('avl', [5, 1, 3, 8, 2, 7, 6, 4], 4, said(2, 6)), 'slot 6 (2) goes left over locked slot 5 to slot 4 (6)');
    same(picked('avl', A, 7), RIGHT, 'slot 7 is the last');
  });
  it('upset: two locked slots in a row are skipped, and two locked at the start leave nowhere to go', () => {
    const U = START_OF.upset; // [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9], slots 0, 1, 5, 9, 11, 12 locked
    next(picked('upset', U, 10), RIGHT, picked('upset', [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 9, 7, 4, 11], 13, said(11, 9)), 'slot 10 (11) goes right over locked 11 and 12 to slot 13 (9)');
    next(picked('upset', U, 13), LEFT_ARROW, picked('upset', [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 9, 7, 4, 11], 10, said(9, 11)), 'slot 13 (9) goes left over locked 12 and 11 to slot 10 (11)');
    same(picked('upset', U, 2), LEFT_ARROW, 'slot 2 has only locked slots 0 and 1 to its left');
    same(picked('upset', U, 13), RIGHT, 'slot 13 is the last');
    next(picked('upset', U, 8), RIGHT, picked('upset', [3, 2, 13, 6, 14, 1, 8, 10, 11, 12, 5, 7, 4, 9], 10, said(5, 11)), 'slot 8 (5) goes right over locked slot 9 to slot 10 (11)');
  });
  it('forced-order: nothing is locked, so only the two ends stop an arrow', () => {
    const F = START_OF['forced-order']; // [3, 6, 9, 1, 2, 5, 4, 7, 8, 10]
    same(picked('forced-order', F, 0), LEFT_ARROW, 'slot 0 is the first');
    same(picked('forced-order', F, 9), RIGHT, 'slot 9 is the last');
    next(picked('forced-order', F, 0), RIGHT, picked('forced-order', [6, 3, 9, 1, 2, 5, 4, 7, 8, 10], 1, said(3, 6)), 'slot 0 (3) goes to slot 1 (6)');
    next(picked('forced-order', F, 9), LEFT_ARROW, picked('forced-order', [3, 6, 9, 1, 2, 5, 4, 7, 10, 8], 8, said(10, 8)), 'slot 9 (10) goes to slot 8 (8)');
  });
  it('every free slot of every crumb, both ways, against a model over the locked slots', () => {
    for (const name of ARRAY_NAMES) {
      const values = START_OF[name];
      const isFree = (i) => i >= 0 && i < values.length && !LOCKED_OF[name].includes(i);
      for (let slot = 0; slot < values.length; slot += 1) {
        if (!isFree(slot)) continue;
        for (const direction of [1, -1]) {
          let to = slot + direction;
          while (to >= 0 && to < values.length && !isFree(to)) to += direction;
          const state = picked(name, values, slot, said(0, 0));
          if (!isFree(to)) same(state, moved(direction), `${name}: no free slot ${direction > 0 ? 'right' : 'left'} of slot ${slot}`);
          else next(state, moved(direction), picked(name, swapped(values, slot, to), to, said(values[slot], values[to])), `${name}: slot ${slot} goes to slot ${to}`);
        }
      }
    }
  });
});

describe('swapTransition: the number is carried by arrows', () => {
  it('quicksort 8 goes right to the end and back one, then a click on it unpicks it', () => {
    const steps = [
      [RIGHT, picked('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], 2, said(8, 6))],
      [RIGHT, picked('quicksort', [6, 1, 3, 8, 2, 7, 4, 5], 3, said(8, 3))],
      [RIGHT, picked('quicksort', [6, 1, 3, 7, 2, 8, 4, 5], 5, said(8, 7))],
      [RIGHT, picked('quicksort', [6, 1, 3, 7, 2, 5, 4, 8], 7, said(8, 5))],
      [RIGHT, null],
      [LEFT_ARROW, picked('quicksort', [6, 1, 3, 7, 2, 8, 4, 5], 5, said(8, 5))],
      [{ type: 'clicked', value: 8 }, free('quicksort', [6, 1, 3, 7, 2, 8, 4, 5], said(8, 5))],
    ];
    let state = deepFreeze(picked('quicksort', Q, 0));
    steps.forEach(([event, expected], k) => {
      if (expected === null) same(state, event, `step ${k}: 8 is in the last free slot`);
      else state = deepFreeze(next(state, event, expected, `step ${k}: 8 moves with the arrow and stays picked`));
    });
  });
  it('after an arrow, Escape unpicks and keeps what the arrow said', () => {
    const after = picked('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], 2, said(8, 6));
    next(after, CLEARED, free('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], said(8, 6)), 'the live line stays');
  });
  it('a click swap after Escape works on the arrangement the arrow left', () => {
    let state = swapTransition(deepFreeze(picked('quicksort', Q, 0)), deepFreeze(RIGHT));
    state = swapTransition(deepFreeze(state), deepFreeze(CLEARED));
    state = swapTransition(deepFreeze(state), deepFreeze({ type: 'clicked', value: 5 }));
    next(state, { type: 'clicked', value: 6 }, free('quicksort', [5, 1, 8, 3, 2, 7, 4, 6], said(5, 6)), 'slot 7 (5) and slot 0 (6) swap');
    assert.deepEqual(state.values, [6, 1, 8, 3, 2, 7, 4, 5], `picking 5 keeps the arrow's arrangement; got ${show(state.values)}`);
  });
});
