import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { describeListRun, compareSteps, ListPage, LONG_LIST, rowOf, step, type ListOperation, type ListShown } from '../support/list-runs';

/**
 * Prepend on the linked list visualiser, stepped one Next step at a time from the start, at 5×, comparing the code
 * line and the whole drawing after every step (`describeList`'s notation, see `DescribedList` in
 * e2e/support/list-view.ts). `below` is a node drawn below the row: `gap 0` is under the space before the first
 * place, where a prepended node first appears. Every step was read from today's build.
 *
 * The C shown: 2 `new_head = create_new_node(value)`, 3 `new_head->next = list->head`, 4 `list->head = new_head`.
 * Quirk: the last step, which slides every node into place (or, on an empty list, turns the node plain), marks
 * no new line, so line 4 stays marked. On an empty list line 3 is never marked.
 */

const PREPEND_5: ListOperation = { command: 'prepend', args: [5] };
/** 1 is not in LONG_LIST, so the new node's value is drawn once. */
const PREPEND_1: ListOperation = { command: 'prepend', args: [1] };

test.describe('prepend on the linked list', () => {
  test.use({ viewport: WIDE });

  test('on an empty list the node appears lit on the row, the head arrow appears, then the node goes plain: 3 steps', async ({ page, visualiser }) => {
    const ctx = describeListRun([], PREPEND_5);
    const steps = await new ListPage(page, visualiser).stepThrough([], PREPEND_5, 3, [5], ctx);
    const expected: [ListShown, string][] = [
      [step(2, 'hidden', '5[accent]'), 'the new node appears lit in the first place on the row; no head arrow yet'],
      [step(4, '→5', '5[accent]'), 'list->head = new_head: the head arrow appears, pointing at it'],
      [step(4, '→5', '5'), 'the node goes plain; line 4 stays marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('on a 3-node list the node appears lit in front, points to the old head, the head arrow swings to it, then everything slides into place', async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const ctx = describeListRun(values, PREPEND_5);
    const steps = await new ListPage(page, visualiser).stepThrough(values, PREPEND_5, 4, [5, 10, 20, 30], ctx);
    const expected: [ListShown, string][] = [
      [step(2, '→10', '10→20 20→30 30', { below: 'gap 0: 5[accent]' }), 'the new node appears lit below the row, in front of the head, with no arrow'],
      [step(3, '→10', '10→20 20→30 30', { below: 'gap 0: 5[accent]→10' }), 'new_head->next = list->head: its arrow points up to the old head, 10'],
      [step(4, '→5', '10→20 20→30 30', { below: 'gap 0: 5[accent]→10' }), 'list->head = new_head: the head arrow swings down to the new node'],
      [step(4, '→5', '5→10 10→20 20→30 30'), 'everything slides into place on the row and the node goes plain; line 4 stays marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('on a 20-node list it takes the same 4 steps, and only the last moves the other nodes', async ({ page, visualiser }) => {
    const ctx = describeListRun(LONG_LIST, PREPEND_1, ' (20 nodes)');
    const steps = await new ListPage(page, visualiser).stepThrough(LONG_LIST, PREPEND_1, 4, [1, ...LONG_LIST], ctx);
    const expected: [ListShown, string][] = [
      [step(2, '→42', rowOf(LONG_LIST), { below: 'gap 0: 1[accent]' }), 'the new node appears lit below the row, in front of the head'],
      [step(3, '→42', rowOf(LONG_LIST), { below: 'gap 0: 1[accent]→42' }), 'its arrow points up to the old head, 42'],
      [step(4, '→1', rowOf(LONG_LIST), { below: 'gap 0: 1[accent]→42' }), 'the head arrow swings down to the new node'],
      [step(4, '→1', rowOf([1, ...LONG_LIST])), 'all 21 nodes slide into place and the new one goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });
});
