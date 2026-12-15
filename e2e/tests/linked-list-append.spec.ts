import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { describeListRun, compareSteps, ListPage, LONG_LIST, rowOf, step, type ListOperation, type ListShown } from '../support/list-runs';

/**
 * Append on the linked list visualiser, stepped one Next step at a time from the start, at 5×. After every step
 * the code line marked and the whole drawing are compared, in `describeList`'s notation (`DescribedList` in
 * e2e/support/list-view.ts): `head` is where the head arrow points (`→10`, or `hidden`), `row` the nodes left to
 * right with their colour role in brackets unless plain (`40[accent]`) and their arrow (`10→20`; none when
 * hidden), and `pointers` the node `curr` sits under. Every step was read from today's build.
 *
 * The C shown: 2 `new_tail = create_new_node(value)`, 4 `list->head = new_tail`, 5 `return`, 8 `curr = list->head`,
 * 10 `curr = curr->next`, 13 `curr->next = new_tail` (with no semicolon, a quirk pinned by the code panel tests).
 * Quirk: the last step of an append to a list that isn't empty marks no new line, so line 13 stays marked.
 */

const APPEND_40: ListOperation = { command: 'append', args: [40] };

test.describe('append on the linked list', () => {
  test.use({ viewport: WIDE });

  test('on an empty list the node appears lit, the head arrow appears, then the node goes plain: 3 steps', async ({ page, visualiser }) => {
    const ctx = describeListRun([], APPEND_40);
    const steps = await new ListPage(page, visualiser).stepThrough([], APPEND_40, 3, [40], ctx);
    const expected: [ListShown, string][] = [
      [step(2, 'hidden', '40[accent]'), 'the new node appears lit at the front; no head arrow yet'],
      [step(4, '→40', '40[accent]'), 'list->head = new_tail: the head arrow appears, pointing at it'],
      [step(5, '→40', '40'), 'return: the node goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('on a 3-node list the node appears lit past the tail, curr walks to the tail, the tail links to it, then curr hides', async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const ctx = describeListRun(values, APPEND_40);
    const steps = await new ListPage(page, visualiser).stepThrough(values, APPEND_40, 6, [10, 20, 30, 40], ctx);
    const expected: [ListShown, string][] = [
      [step(2, '→10', '10→20 20→30 30 40[accent]'), 'the new node appears lit past the tail, unlinked; curr not shown yet'],
      [step(8, '→10', '10→20 20→30 30 40[accent]', { pointers: 'curr@10' }), 'curr = list->head: curr appears under the head'],
      [step(10, '→10', '10→20 20→30 30 40[accent]', { pointers: 'curr@20' }), 'curr moves one node, to 20'],
      [step(10, '→10', '10→20 20→30 30 40[accent]', { pointers: 'curr@30' }), 'curr moves one node, to the tail'],
      [step(13, '→10', '10→20 20→30 30→40 40[accent]', { pointers: 'curr@30' }), "curr->next = new_tail: the tail's arrow reaches the new node"],
      [step(13, '→10', '10→20 20→30 30→40 40'), 'the last step hides curr and returns the node to plain; line 13 stays marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('on a 20-node list curr walks one node per step from the head to the tail', async ({ page, visualiser }) => {
    const ctx = describeListRun(LONG_LIST, APPEND_40, ' (20 nodes)');
    const steps = await new ListPage(page, visualiser).stepThrough(LONG_LIST, APPEND_40, 23, [...LONG_LIST, 40], ctx);
    const unlinked = `${rowOf(LONG_LIST)} 40[accent]`;
    const walk: [ListShown, string][] = LONG_LIST.map((value, index) => [
      step(index === 0 ? 8 : 10, '→42', unlinked, { pointers: `curr@${value}` }),
      index === 0 ? 'curr = list->head: curr appears under the head' : `curr moves one node, to ${value} (node ${index})`,
    ]);
    const expected: [ListShown, string][] = [
      [step(2, '→42', unlinked), 'the new node appears lit past the tail'],
      ...walk,
      [step(13, '→42', `${rowOf(LONG_LIST).replace(/ 35$/, ' 35→40')} 40[accent]`, { pointers: 'curr@35' }), "the tail's arrow reaches the new node"],
      [step(13, '→42', rowOf([...LONG_LIST, 40])), 'curr hides and the node goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });
});
