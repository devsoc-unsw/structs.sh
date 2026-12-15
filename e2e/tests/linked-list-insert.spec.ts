import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { describeListRun, compareSteps, ListPage, restingList, step, type ListOperation, type ListShown } from '../support/list-runs';

/**
 * Insert at index on the linked list visualiser, stepped one Next step at a time from the start, at 5×, comparing
 * the code line and the whole drawing after every step (`describeList`'s notation, see `DescribedList` in
 * e2e/support/list-view.ts). `below` is a node drawn below the row: `gap 2` is under the space before row place 2,
 * between the second and third nodes. Every step was read from today's build.
 *
 * The C shown: 2 `new_node = create_new_node(value)`, 4 `new_node->next = list->head`, 8 `list->head = new_node`,
 * 9 `return`, 13 `curr = list->head`, 16 `curr = curr->next`, 19 `new_node->next = curr->next`,
 * 20 `curr->next = new_node`. Quirk: inserting past the head ends with a step that marks no new line, so line 20
 * stays marked; inserting at index 0 ends on line 9. Inserting at the length never marks line 19.
 *
 * An index past the length is refused. 0a pins the message on the list 10 20 30 ("Index needs to be between
 * 0 and 3.", operation-input.spec.ts); here, the message on an empty list and on one node, and that a refused
 * insert starts no run and leaves the drawing as it was.
 */

const insert = (value: number, index: number): ListOperation => ({ command: 'insert', args: [value, index] });

test.describe('insert at index on the linked list', () => {
  test.use({ viewport: WIDE });

  test('at index 0 on an empty list the node appears lit, the head arrow appears, then it goes plain: 3 steps', async ({ page, visualiser }) => {
    const operation = insert(5, 0);
    const ctx = describeListRun([], operation);
    const steps = await new ListPage(page, visualiser).stepThrough([], operation, 3, [5], ctx);
    const expected: [ListShown, string][] = [
      [step(2, 'hidden', '5[accent]'), 'the new node appears lit in the first place on the row'],
      [step(8, '→5', '5[accent]'), 'list->head = new_node: the head arrow appears, pointing at it'],
      [step(9, '→5', '5'), 'return: the node goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('at index 0 on a 3-node list the node appears lit in front, points to the old head, takes the head arrow, then slides into place', async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const operation = insert(5, 0);
    const ctx = describeListRun(values, operation);
    const steps = await new ListPage(page, visualiser).stepThrough(values, operation, 4, [5, 10, 20, 30], ctx);
    const expected: [ListShown, string][] = [
      [step(2, '→10', '10→20 20→30 30', { below: 'gap 0: 5[accent]' }), 'the new node appears lit below the row, in front of the head'],
      [step(4, '→10', '10→20 20→30 30', { below: 'gap 0: 5[accent]→10' }), 'new_node->next = list->head: its arrow points up to 10'],
      [step(8, '→5', '10→20 20→30 30', { below: 'gap 0: 5[accent]→10' }), 'list->head = new_node: the head arrow swings down to it'],
      [step(9, '→5', '5→10 10→20 20→30 30'), 'return: everything slides into place and the node goes plain'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('in the middle the node appears below the gap, curr walks to the node before it, the links are made, then it slides up into the row', async ({ page, visualiser }) => {
    const values = [10, 20, 30, 40];
    const operation = insert(15, 2);
    const ctx = describeListRun(values, operation);
    const steps = await new ListPage(page, visualiser).stepThrough(values, operation, 6, [10, 20, 15, 30, 40], ctx);
    const row = '10→20 20→30 30→40 40';
    const expected: [ListShown, string][] = [
      [step(2, '→10', row, { below: 'gap 2: 15[accent]' }), 'the new node appears lit below the gap between 20 and 30, with no arrow'],
      [step(13, '→10', row, { below: 'gap 2: 15[accent]', pointers: 'curr@10' }), 'curr = list->head: curr appears under the head'],
      [step(16, '→10', row, { below: 'gap 2: 15[accent]', pointers: 'curr@20' }), 'curr moves one node, to 20, the node before the gap'],
      [step(19, '→10', row, { below: 'gap 2: 15[accent]→30', pointers: 'curr@20' }), "new_node->next = curr->next: the new node's arrow points ahead, up to 30"],
      [step(20, '→10', '10→20 20→15 30→40 40', { below: 'gap 2: 15[accent]→30', pointers: 'curr@20' }), "curr->next = new_node: 20's arrow bends down to the new node"],
      [step(20, '→10', '10→20 20→15 15→30 30→40 40'), 'the new node slides up into the row, curr hides and the node goes plain; line 20 stays marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  test('at the length the node appears on the row past the tail and is linked as an append is', async ({ page, visualiser }) => {
    const values = [10, 20, 30];
    const operation = insert(40, 3);
    const ctx = describeListRun(values, operation);
    const steps = await new ListPage(page, visualiser).stepThrough(values, operation, 6, [10, 20, 30, 40], ctx);
    const unlinked = '10→20 20→30 30 40[accent]';
    const expected: [ListShown, string][] = [
      [step(2, '→10', unlinked), 'the new node appears lit on the row, past the tail'],
      [step(13, '→10', unlinked, { pointers: 'curr@10' }), 'curr appears under the head'],
      [step(16, '→10', unlinked, { pointers: 'curr@20' }), 'curr moves one node, to 20'],
      [step(16, '→10', unlinked, { pointers: 'curr@30' }), 'curr moves one node, to the tail'],
      [step(20, '→10', '10→20 20→30 30→40 40[accent]', { pointers: 'curr@30' }), "curr->next = new_node: the tail's arrow reaches the new node; line 19 is never marked"],
      [step(20, '→10', '10→20 20→30 30→40 40'), 'curr hides and the node goes plain; line 20 stays marked'],
    ];
    for (const { actual, expected: want, message } of compareSteps(steps, expected, ctx)) expect(actual, message).toEqual(want);
  });

  const refused: [number[], ListOperation, string][] = [
    [[], insert(5, 1), 'Index needs to be 0.'],
    [[10], insert(5, 2), 'Index needs to be between 0 and 1.'],
  ];
  for (const [values, operation, message] of refused) {
    test(`past the length of [${values.join(', ')}] is refused with "${message}" and starts no run`, async ({ page, visualiser }) => {
      const list = new ListPage(page, visualiser);
      const ctx = describeListRun(values, operation);
      await list.open(values);
      await visualiser.run(operation.command, ...operation.args);
      await expect.poll(() => visualiser.operationError(operation.command), { message: `${ctx}: should be refused with this message` }).toBe(message);
      expect(await visualiser.invalidBoxes(), `${ctx} is refused: only the Index box should be marked invalid`).toEqual(['Index']);
      expect(
        { narration: await visualiser.narration(), ...(await list.playback.state(ctx)), drawing: await list.drawing.describedNow() },
        `${ctx} is refused: no operation runs (no narration, "No steps yet") and the drawing stays as it was`,
      ).toEqual({ narration: '', button: 'Play', step: 'No steps yet', drawing: restingList(values) });
    });
  }
});
