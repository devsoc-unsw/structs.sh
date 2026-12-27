// runWatch.ts by keys (3a.7a): `moved` and `cleared` act only while ready, on
// the board, as swapWatch.ts does them. A `moved` that changes the values puts
// the stages back to 'before', as a click's swap does; `cleared` keeps the
// stages. In every other status, and whenever the board does not change, the
// watch is the same object. Wanted states are written out by hand from the
// quicksort fixture and the evaluator's numbers; inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { START_OF, deepFreeze, expectCall, expectSame, show } from './crumbsTestKit.mjs';
import {
  AWAY_RUN, CLEARED, LOADING_RUN, Q, RAN, SKIPPED, T30, free, moved, over, picked, ready, running, said, solved,
} from './keyTestKit.mjs';

const { runTransition } = await import('./runWatch.ts');

const next = (state, event, expected, why) => expectCall('runTransition', runTransition, [state, event], expected, why);
const same = (state, event, why) => expectSame('runTransition', runTransition, [state, event], why);
const RIGHT = moved(1);
const LEFT_ARROW = moved(-1);

describe('runTransition: moved and cleared in every status', () => {
  const s = said(6, 8);
  const T34 = solved(34, true);
  const Q_RIGHT_OF_3 = [8, 1, 6, 7, 2, 3, 4, 5];
  const Q_LEFT_OF_3 = [8, 1, 3, 6, 2, 7, 4, 5];
  const Q_LEFT_OF_7 = [8, 1, 6, 3, 2, 5, 4, 7];
  /** [name, state, event, the state after or null for the same object, why] */
  const TABLE = [
    ['away', AWAY_RUN, RIGHT, null, 'no board off /crumbs'],
    ['away', AWAY_RUN, CLEARED, null, 'no board off /crumbs'],
    ['loading', LOADING_RUN, LEFT_ARROW, null, 'no board yet'],
    ['loading', LOADING_RUN, CLEARED, null, 'no board yet'],
    ['ready, nothing picked', ready(free('quicksort', Q, s)), RIGHT, null, 'nothing is picked'],
    ['ready, nothing picked', ready(free('quicksort', Q, s)), LEFT_ARROW, null, 'nothing is picked'],
    ['ready, nothing picked', ready(free('quicksort', Q, s), [T30], 'after'), CLEARED, null, 'nothing is picked'],
    ['ready before, slot 3 picked', ready(picked('quicksort', Q, 3, s)), RIGHT, ready(picked('quicksort', Q_RIGHT_OF_3, 5, said(3, 7))), 'slot 3 goes over locked slot 4 to slot 5'],
    ['ready before, slot 3 picked', ready(picked('quicksort', Q, 3, s)), LEFT_ARROW, ready(picked('quicksort', Q_LEFT_OF_3, 2, said(3, 6))), 'slot 3 goes to slot 2'],
    ['ready before, slot 3 picked', ready(picked('quicksort', Q, 3, s)), CLEARED, ready(free('quicksort', Q, s)), 'Escape unpicks'],
    ['ready after, slot 3 picked', ready(picked('quicksort', Q, 3, s), [T30], 'after'), RIGHT, ready(picked('quicksort', Q_RIGHT_OF_3, 5, said(3, 7)), [T30], 'before'), 'a new arrangement puts the stages back to before'],
    ['ready after, slot 3 picked', ready(picked('quicksort', Q, 3, s), [T30], 'after'), LEFT_ARROW, ready(picked('quicksort', Q_LEFT_OF_3, 2, said(3, 6)), [T30], 'before'), 'a new arrangement puts the stages back to before'],
    ['ready after, slot 3 picked', ready(picked('quicksort', Q, 3, s), [T30], 'after'), CLEARED, ready(free('quicksort', Q, s), [T30], 'after'), 'Escape keeps the stages: the arrangement did not change'],
    ['ready after, slot 7 picked', ready(picked('quicksort', Q, 7, s), [T30, T34], 'after'), RIGHT, null, 'slot 7 is the last: nothing changes, the stages stay after'],
    ['ready after, slot 7 picked', ready(picked('quicksort', Q, 7, s), [T30, T34], 'after'), LEFT_ARROW, ready(picked('quicksort', Q_LEFT_OF_7, 5, said(5, 7)), [T30, T34], 'before'), 'slot 7 goes over locked slot 6 to slot 5'],
    ['ready after, slot 0 picked', ready(picked('quicksort', Q, 0, s), [T30], 'after'), LEFT_ARROW, null, 'slot 0 is the first'],
    ['running', running(free('quicksort', Q, s), [T30], true), RIGHT, null, 'the slots are frozen while running'],
    ['running', running(free('quicksort', Q, s), [], false), LEFT_ARROW, null, 'the slots are frozen while running'],
    ['running', running(free('quicksort', Q, s), [T30], true), CLEARED, null, 'nothing is picked while running'],
    ['over', over(free('quicksort', Q, s), [T30, T30, T30]), RIGHT, null, 'the slots are frozen once over'],
    ['over', over(free('quicksort', Q, s), [T30, T30, T30]), LEFT_ARROW, null, 'the slots are frozen once over'],
    ['over', over(free('quicksort', Q, s), [T30, T30, T30]), CLEARED, null, 'nothing is picked once over'],
  ];
  for (const [name, state, event, expected, why] of TABLE) {
    it(`${show(event)} in ${name}`, () => {
      if (expected === null) same(state, event, why);
      else next(state, event, expected, why);
    });
  }
});

describe('runTransition: a try on an arrangement made by keys', () => {
  it('an arrow, Escape, Run and Skip: the try scores the arrow\'s arrangement', () => {
    const walk = [
      [RIGHT, ready(picked('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], 2, said(8, 6)))],
      [CLEARED, ready(free('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], said(8, 6)))],
      [RAN, running(free('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], said(8, 6)))],
      [SKIPPED, ready(free('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], said(8, 6)), [solved(31, false)], 'after')],
    ];
    let state = deepFreeze(ready(picked('quicksort', Q, 0)));
    walk.forEach(([event, expected], k) => {
      state = deepFreeze(next(state, event, expected, `step ${k}: [6, 1, 8, 3, 2, 7, 4, 5] makes 31 comparisons`));
    });
  });
  it('Run with a slot picked by keys unpicks it, as with a click', () => {
    const state = runTransition(deepFreeze(ready(picked('quicksort', Q, 3, said(6, 8)), [T30], 'after')), deepFreeze(RIGHT));
    next(state, RAN, running(free('quicksort', [8, 1, 6, 7, 2, 3, 4, 5], said(3, 7)), [T30], false), 'the try runs the arrow\'s arrangement, nothing picked');
  });
  it('arrows back and forth keep the tries and leave the stages before', () => {
    const A = START_OF.avl;
    let state = deepFreeze(ready(picked('avl', A, 1), [solved(5, false)], 'after'));
    state = deepFreeze(runTransition(state, deepFreeze(RIGHT)));
    state = deepFreeze(runTransition(state, deepFreeze(LEFT_ARROW)));
    assert.deepEqual(state, ready(picked('avl', A, 1, said(1, 3)), [solved(5, false)], 'before'),
      `avl slot 1 right then left is back where it was, but the stages show the arrangement; got ${show(state)}`);
  });
});
