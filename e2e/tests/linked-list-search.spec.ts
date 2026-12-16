import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { codeRecording } from '../support/visualiser-code';
import { describeListRun, compareSteps, ListPage, restingList, step, type ListOperation, type ListShown } from '../support/list-runs';

/**
 * Search on the linked list visualiser, stepped one Next step at a time from the start, at 5×, comparing the code
 * line and the whole drawing after every step (`describeList`'s notation, see `DescribedList` in
 * e2e/support/list-view.ts): `10[danger]` is a node the search passed and turned red, `20[accent]` the node it
 * found, and a value drawn twice is told apart as `20#1` and `20#2`. Every step was read from today's build.
 *
 * The C shown: 2 `curr = list->head`, 3 the while condition `curr != NULL && curr->value != value`,
 * 4 `curr = curr->next`, 6 `return curr != NULL`. Unlike the other operations, search's last step marks a line of
 * its own (6). Quirk: a search of an empty list shows its code but has no steps ("No steps yet"), while append,
 * prepend and insert on an empty list take 3.
 */

const search = (value: number): ListOperation => ({ command: 'search', args: [value] });

test.describe('search on the linked list', () => {
  test.use({ viewport: WIDE });

  test('for a value that is there, curr walks to it, turning each node it passes red, and the node lights up', async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const ctx = describeListRun(values, search(20));
    const steps = await new ListPage(page, visualiser).stepThrough(values, search(20), 5, values, ctx);
    const expected: [ListShown, string][] = [
      [step(2, '→10', '10→20 20→30 30', { pointers: 'curr@10' }), 'curr = list->head: curr appears under the head'],
      [step(3, '→10', '10[danger]→20 20→30 30', { pointers: 'curr@10' }), '10 is not 20: it turns red'],
      [step(4, '→10', '10[danger]→20 20→30 30', { pointers: 'curr@20' }), 'curr moves one node, to 20'],
      [step(3, '→10', '10[danger]→20 20[accent]→30 30', { pointers: 'curr@20' }), '20 is found: it lights up'],
      [step(6, '→10', '10→20 20→30 30'), 'return: curr hides and every node goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('for the head value, curr appears under the head, the head lights up at once, and curr never moves', async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const ctx = describeListRun(values, search(10));
    const steps = await new ListPage(page, visualiser).stepThrough(values, search(10), 3, values, ctx);
    const expected: [ListShown, string][] = [
      [step(2, '→10', '10→20 20→30 30', { pointers: 'curr@10' }), 'curr = list->head: curr appears under the head'],
      [step(3, '→10', '10[accent]→20 20→30 30', { pointers: 'curr@10' }), 'the while condition finds 10 at once: the head lights up and curr stays under it'],
      [step(6, '→10', '10→20 20→30 30'), 'return: curr hides and the head goes plain, without line 4 ever being marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('for a value that repeats, it stops at the first copy and leaves the second plain', async ({ page, visualiser }) => {
    const values = [10, 20, 30, 20, 40];
    const ctx = describeListRun(values, search(20));
    const steps = await new ListPage(page, visualiser).stepThrough(values, search(20), 5, values, ctx);
    const expected: [ListShown, string][] = [
      [step(2, '→10', '10→20#1 20→30 30→20#2 20→40 40', { pointers: 'curr@10' }), 'curr appears under the head'],
      [step(3, '→10', '10[danger]→20#1 20→30 30→20#2 20→40 40', { pointers: 'curr@10' }), '10 turns red'],
      [step(4, '→10', '10[danger]→20#1 20→30 30→20#2 20→40 40', { pointers: 'curr@20#1' }), 'curr moves to the first 20'],
      [step(3, '→10', '10[danger]→20#1 20[accent]→30 30→20#2 20→40 40', { pointers: 'curr@20#1' }), 'the first 20 is found and lights up; the second is never reached'],
      [step(6, '→10', '10→20#1 20→30 30→20#2 20→40 40'), 'return: curr hides and every node goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('for a value that is not there, every node turns red and curr stays on the tail rather than stepping off the end', async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const ctx = describeListRun(values, search(99));
    const steps = await new ListPage(page, visualiser).stepThrough(values, search(99), 7, values, ctx);
    const expected: [ListShown, string][] = [
      [step(2, '→10', '10→20 20→30 30', { pointers: 'curr@10' }), 'curr appears under the head'],
      [step(3, '→10', '10[danger]→20 20→30 30', { pointers: 'curr@10' }), '10 turns red'],
      [step(4, '→10', '10[danger]→20 20→30 30', { pointers: 'curr@20' }), 'curr moves to 20'],
      [step(3, '→10', '10[danger]→20 20[danger]→30 30', { pointers: 'curr@20' }), '20 turns red'],
      [step(4, '→10', '10[danger]→20 20[danger]→30 30', { pointers: 'curr@30' }), 'curr moves to the tail'],
      [step(3, '→10', '10[danger]→20 20[danger]→30 30[danger]', { pointers: 'curr@30' }), 'the tail turns red; curr does not move past it'],
      [step(6, '→10', '10→20 20→30 30'), 'return: curr hides and every node goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('in an empty list it shows the code but has no steps', async ({ page, visualiser }) => {
    const list = new ListPage(page, visualiser);
    const operation = search(20);
    const ctx = describeListRun([], operation);
    await list.open([]);
    await list.run(operation, ctx);
    await list.expectEnded(0, [], `${ctx}: the run should show "No steps yet" and the empty list, with the word head and no head arrow`);
    expect(await visualiser.codeListing(), `${ctx}: the code panel should still show search's C code, as it does on the list 10 20 30`).toEqual(codeRecording('linked-lists').operations.search.code);
    expect(await visualiser.codeMarkers(), `${ctx}: with no steps, its code is listed with no line marked, by neither aria-current="step" nor data-current`).toEqual({ listed: true, aria: [], highlight: [] });
  });
});
