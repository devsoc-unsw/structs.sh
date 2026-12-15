import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { describeListRun, compareSteps, ListPage, restingList, step, type ListOperation, type ListShown } from '../support/list-runs';

/**
 * Delete at index on the linked list visualiser, stepped one Next step at a time from the start, at 5×, comparing
 * the code line and the whole drawing after every step (`describeList`'s notation, see `DescribedList` in
 * e2e/support/list-view.ts): `10[danger]` is a node turned red, `20[danger]⌒40` a curved arrow over to 40, `·` an
 * empty place (a row ends at its last drawn node), and `curr@place 2` curr under a place whose node has gone. Every step was read from today's build.
 *
 * The C shown: 3 `curr = list->head`, 6 `prev = curr`, 7 `curr = curr->next`, 12 `list->head = list->head->next`,
 * 14 `prev->next = curr->next`, 16 `free(curr)`. `prev` and `curr` take turns: line 6 moves prev onto curr's node
 * and turns that node red, line 7 moves curr one node on, lighting the node it stops at. Quirks: the last step
 * marks no new line, so line 16 stays marked; deleting the head never lights it, since curr doesn't move; and the
 * curved head arrow starts left of the word head, at (18.4, 131.6) (list-view.ts checks that spot).
 *
 * An index past the end is refused. 0a pins the message on the list 10 20 30 ("Index needs to be between 0 and
 * 2.", operation-input.spec.ts) and for index 0 on an empty list (editing-data.spec.ts); here, the message on one
 * node and for another index on an empty list, and that a refused delete starts no run and changes nothing drawn.
 */

const remove = (index: number): ListOperation => ({ command: 'delete', args: [index] });

test.describe('delete at index on the linked list', () => {
  test.use({ viewport: WIDE });

  test('the head: curr stays on it, the head arrow curves over it to the second node, it fades, then the rest close up', async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const ctx = describeListRun(values, remove(0));
    const steps = await new ListPage(page, visualiser).stepThrough(values, remove(0), 4, [20, 30], ctx);
    const expected: [ListShown, string][] = [
      [step(3, '→10', '10→20 20→30 30', { pointers: 'curr@10' }), 'curr = list->head: curr appears under the head; the head is not lit'],
      [step(12, '⌒20', '10→20 20→30 30', { pointers: 'curr@10' }), 'list->head = list->head->next: the head arrow curves over 10 to 20'],
      [step(16, '⌒20', '· 20→30 30', { pointers: 'curr@place 0' }), 'free(curr): 10 and its arrow fade out, curr stays where it was'],
      [step(16, '→20', '20→30 30'), 'the gap closes, the head arrow straightens, curr hides; line 16 stays marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test("a middle node: prev and curr walk to it, prev's arrow curves over it, it fades, then the gap closes", async ({ page, visualiser }) => {
    const values = [10, 20, 30, 40];
    const ctx = describeListRun(values, remove(2));
    const steps = await new ListPage(page, visualiser).stepThrough(values, remove(2), 8, [10, 20, 40], ctx);
    const expected: [ListShown, string][] = [
      [step(3, '→10', '10→20 20→30 30→40 40', { pointers: 'curr@10' }), 'curr appears under the head'],
      [step(6, '→10', '10[danger]→20 20→30 30→40 40', { pointers: 'curr@10 prev@10' }), 'prev = curr: prev appears under 10, which turns red'],
      [step(7, '→10', '10[danger]→20 20→30 30→40 40', { pointers: 'curr@20 prev@10' }), 'curr moves one node, to 20'],
      [step(6, '→10', '10[danger]→20 20[danger]→30 30→40 40', { pointers: 'curr@20 prev@20' }), 'prev moves one node, to 20, which turns red'],
      [step(7, '→10', '10[danger]→20 20[danger]→30 30[accent]→40 40', { pointers: 'curr@30 prev@20' }), 'curr moves to 30, the node to delete, which lights up'],
      [step(14, '→10', '10[danger]→20 20[danger]⌒40 30[accent]→40 40', { pointers: 'curr@30 prev@20' }), "prev->next = curr->next: prev's arrow curves over 30 to 40"],
      [step(16, '→10', '10[danger]→20 20[danger]⌒40 · 40', { pointers: 'curr@place 2 prev@20' }), 'free(curr): 30 and its arrow fade out'],
      [step(16, '→10', '10→20 20→40 40'), 'the gap closes, the arrow straightens, the pointers hide and every node goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test("the tail: prev and curr walk to it, prev's arrow disappears, it fades, then the pointers hide", async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const ctx = describeListRun(values, remove(2));
    const steps = await new ListPage(page, visualiser).stepThrough(values, remove(2), 8, [10, 20], ctx);
    const expected: [ListShown, string][] = [
      [step(3, '→10', '10→20 20→30 30', { pointers: 'curr@10' }), 'curr appears under the head'],
      [step(6, '→10', '10[danger]→20 20→30 30', { pointers: 'curr@10 prev@10' }), 'prev appears under 10, which turns red'],
      [step(7, '→10', '10[danger]→20 20→30 30', { pointers: 'curr@20 prev@10' }), 'curr moves to 20'],
      [step(6, '→10', '10[danger]→20 20[danger]→30 30', { pointers: 'curr@20 prev@20' }), 'prev moves to 20, which turns red'],
      [step(7, '→10', '10[danger]→20 20[danger]→30 30[accent]', { pointers: 'curr@30 prev@20' }), 'curr moves to the tail, which lights up'],
      [step(14, '→10', '10[danger]→20 20[danger] 30[accent]', { pointers: 'curr@30 prev@20' }), "prev->next = curr->next (NULL): prev's arrow disappears"],
      [step(16, '→10', '10[danger]→20 20[danger]', { pointers: 'curr@place 2 prev@20' }), 'free(curr): the tail fades out'],
      [step(16, '→10', '10→20 20'), 'the pointers hide and every node goes plain; line 16 stays marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('the only node: the head arrow disappears, the node fades, then curr hides', async ({ page, visualiser }) => {
    const values = [10];
    const ctx = describeListRun(values, remove(0));
    const steps = await new ListPage(page, visualiser).stepThrough(values, remove(0), 4, [], ctx);
    const expected: [ListShown, string][] = [
      [step(3, '→10', '10', { pointers: 'curr@10' }), 'curr appears under the only node'],
      [step(12, 'hidden', '10', { pointers: 'curr@10' }), 'list->head = list->head->next (NULL): the head arrow disappears'],
      [step(16, 'hidden', '', { pointers: 'curr@place 0' }), 'free(curr): the node fades out'],
      [step(16, 'hidden', ''), 'curr hides; line 16 stays marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  const refused: [number[], ListOperation, string][] = [
    [[10], remove(1), 'Index needs to be 0.'],
    [[], remove(2), 'The list is empty, so there is nothing to remove.'],
  ];
  for (const [values, operation, message] of refused) {
    test(`index ${operation.args[0]} on [${values.join(', ')}] is refused with "${message}" and starts no run`, async ({ page, visualiser }) => {
      const list = new ListPage(page, visualiser);
      const ctx = describeListRun(values, operation);
      await list.open(values);
      await visualiser.run(operation.command, ...operation.args);
      await expect.poll(() => visualiser.operationError(operation.command), { message: `${ctx}: should be refused with this message` }).toBe(message);
      expect(await visualiser.invalidBoxes(), `${ctx} is refused: the Index box should be marked invalid`).toEqual(['Index']);
      expect(
        { narration: await visualiser.narration(), ...(await list.playback.state(ctx)), drawing: await list.drawing.describedNow() },
        `${ctx} is refused: no operation runs (no narration, "No steps yet") and the drawing stays as it was`,
      ).toEqual({ narration: '', button: 'Play', step: 'No steps yet', drawing: restingList(values) });
    });
  }
});
