import { test, expect } from '../support/test';
import { DebuggerPage, type PointerLabel } from '../support/debugger-page';

// Line numbers refer to e2e/programs/linked_list.c.

const show = (pointers: PointerLabel[]) =>
  `[${pointers.map(({ name, node }) => `${name} beside ${node === null ? 'no node' : `node ${node}`}`).join(', ')}]`;

test.describe('linked list visualisation', () => {
  test('a node appears once it is linked into the list', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('linked_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(18); // after the first prepend

    await expect.poll(() => debuggerPage.visualisedLabels()).toEqual(expect.arrayContaining(['3', 'list']));
  });

  test('every node of a built list is drawn', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('linked_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(20); // int done = 1;

    await expect
      .poll(() => debuggerPage.visualisedLabels())
      .toEqual(expect.arrayContaining(['1', '2', '3', 'list']));
  });

  // What the user saw: a node vanished for one step after prepend returned,
  // then came back on the next line. GDB never shows that.
  test('a node once drawn stays drawn while stepping through the program', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('linked_list.c');
    await debuggerPage.startSession();

    const steps = await debuggerPage.drawingAtEachStep();
    // Node values are the numbers; the other labels are pointer names. 0 is a node not set yet.
    const values = steps.map(({ labels }) => labels.filter((label) => /^-?\d+$/.test(label) && label !== '0'));
    const vanished = steps.flatMap(({ line }, index) =>
      [...new Set(values.slice(0, index).flat())]
        .filter((value) => !values[index].includes(value))
        .map((value) => `step ${index + 1} (line ${line}): node ${value} no longer drawn`),
    );
    const perStep = steps.map(({ line, labels }, index) => `step ${index + 1} (line ${line}): [${labels.join(', ')}]`);

    expect(
      vanished,
      `linked_list.c stepped to the end: nodes drawn at one step and missing at a later one. Labels drawn at each step:\n${perStep.join('\n')}\n`,
    ).toEqual([]);
    expect(
      [...new Set(values.flat())].sort(),
      'linked_list.c stepped to the end: node values drawn at some step',
    ).toEqual(['1', '2', '3']);
  });

  // Pointer names are drawn under the node they point at, for the pointer
  // variables of the function the step is in. They showed on the dev server
  // but never in the production build users use.
  test('the variable holding a list is labelled beside its first node', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('linked_list.c');
    await debuggerPage.startSession();

    await debuggerPage.stepUntilLine(18); // after list = prepend(list, 3);
    const afterFirst = await debuggerPage.settledPointerLabels();
    expect(
      show(afterFirst),
      `linked_list.c line 18, after \`list = prepend(list, 3);\`: pointer labels and the node each is beside ` +
        `(labels drawn: [${(await debuggerPage.settledVisibleLabels()).join(', ')}])`,
    ).toBe('[list beside node 3]');

    await debuggerPage.stepUntilLine(20); // int done = 1; the list is 1 -> 2 -> 3
    const afterAll = await debuggerPage.settledPointerLabels();
    expect(
      show(afterAll),
      `linked_list.c line 20, the list built as 1 -> 2 -> 3: pointer labels and the node each is beside ` +
        `(labels drawn: [${(await debuggerPage.settledVisibleLabels()).join(', ')}])`,
    ).toBe('[list beside node 1]');
  });

  test("a function's pointer variables are labelled beside the nodes they point at", async ({ debuggerPage }) => {
    await debuggerPage.openProgram('linked_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(18); // back in main after the first prepend
    await debuggerPage.stepUntilLine(11); // second prepend(list, 2): n->next = head;

    const pointers = await debuggerPage.settledPointerLabels();
    expect(
      show(pointers),
      `linked_list.c line 11 in the second call, prepend(list, 2), after n->value = 2: head points at node 3 ` +
        `and n at the new node 2; pointer labels and the node each is beside ` +
        `(labels drawn: [${(await debuggerPage.settledVisibleLabels()).join(', ')}])`,
    ).toBe('[head beside node 3, n beside node 2]');
  });

  test('a NULL pointer gets no label, and the other pointers still do', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('linked_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(11); // first prepend(list, 3), head == NULL: n->next = head;

    const pointers = await debuggerPage.settledPointerLabels();
    expect(
      show(pointers),
      `linked_list.c line 11 in the first call, prepend(NULL, 3), after n->value = 3: head is NULL and n points ` +
        `at the new node 3; pointer labels and the node each is beside ` +
        `(labels drawn: [${(await debuggerPage.settledVisibleLabels()).join(', ')}])`,
    ).toBe('[n beside node 3]');
  });

  // Line numbers refer to e2e/programs/freed_next.c. What the user saw: from
  // free(gone) on, nothing in the drawing changed until the last node pointing
  // at the freed one was set again, with an error in the console at each step.
  test('the drawing keeps up while nodes still point at a freed one', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('freed_next.c');
    await debuggerPage.startSession();
    const nodesAt = async (line: number) => {
      await debuggerPage.stepUntilLine(line);
      return DebuggerPage.nodeValues(await debuggerPage.settledVisibleLabels()).sort();
    };

    expect(await nodesAt(22), 'freed_next.c line 22, before free(gone): nodes drawn').toEqual(['1', '2', '3', '7']);
    expect
      .soft(await nodesAt(23), 'freed_next.c line 23, after free(gone): node 2 gone, nodes 1 and 7 still point at it')
      .toEqual(['1', '3', '7']);
    expect
      .soft(await nodesAt(24), 'freed_next.c line 24, after other->value = 8: the 7 is now drawn as 8')
      .toEqual(['1', '3', '8']);
    expect
      .soft(show(await debuggerPage.settledPointerLabels()), 'freed_next.c line 24: pointer labels; gone points at the freed node')
      .toBe('[list beside node 1, other beside node 8, rest beside node 3]');
    expect
      .soft(await nodesAt(28), 'freed_next.c line 28, malloc reused the freed memory and its value was set to 5, its next not yet')
      .toEqual(['1', '3', '5', '8']);
    expect
      .soft(debuggerPage.consoleErrors(), 'freed_next.c stepped to line 28: errors the page logged or threw')
      .toEqual([]);
  });

  // Line numbers refer to e2e/programs/shared_next.c. What the user saw:
  // circles over each other once several nodes pointed at the same one.
  test('nodes sharing a next are drawn clear of each other and of other lists', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('shared_next.c');
    await debuggerPage.startSession();
    const steps: [line: number, nodes: string[], what: string][] = [
      [20, ['1', '2', '5', '8', '9'], '1 and 2 -> 5, beside 8 -> 9'],
      [21, ['1', '2', '3', '5', '8', '9'], '1, 2 and 3 -> 5, beside 8 -> 9'],
      [23, ['1', '2', '3', '4', '5', '6', '8', '9'], '4 and 6 -> 2, then 1, 2 and 3 -> 5, beside 8 -> 9'],
    ];
    for (const [line, nodes, what] of steps) {
      await debuggerPage.stepUntilLine(line);
      const drawn = await debuggerPage.settledCircles();
      expect(drawn.nodes, `shared_next.c line ${line} (${what}): nodes drawn`).toEqual(nodes);
      expect
        .soft(drawn.touching, `shared_next.c line ${line} (${what}): nodes drawn on each other`)
        .toEqual([]);
    }
  });

  // Line numbers refer to e2e/programs/circular_list.c. The drawing used to
  // stay at the step before the list was closed.
  test('a circular list keeps being drawn while a pointer goes round it', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('circular_list.c');
    await debuggerPage.startSession();
    const steps: [line: number, curr: string | null, arrowsBack: number, what: string][] = [
      [21, null, 0, '1 -> 2 -> 3 not closed yet, beside 8'],
      [23, '2', 1, '1 -> 2 -> 3 -> 1, curr on 2'],
      [24, '3', 1, 'curr on 3'],
      [25, '1', 1, 'curr back on 1'],
      [26, '1', 2, '8 pointing at itself'],
    ];
    for (const [line, curr, arrowsBack, what] of steps) {
      await debuggerPage.stepUntilLine(line);
      const where = `circular_list.c line ${line} (${what})`;
      const labels = await debuggerPage.settledPointerLabels();
      expect(labels.find(({ name }) => name === 'curr')?.node ?? null, `${where}: node with curr`).toBe(curr);
      const drawn = await debuggerPage.settledCircles();
      expect(drawn.nodes, `${where}: nodes drawn`).toEqual(['1', '2', '3', '8']);
      expect.soft(drawn.touching, `${where}: nodes drawn on each other`).toEqual([]);
      expect(await debuggerPage.settledArrowsBack(), `${where}: arrows going back over a list`).toBe(arrowsBack);
    }
    expect(debuggerPage.consoleErrors(), 'circular_list.c: errors logged').toEqual([]);
  });

  test('long values fit their nodes', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('long_values.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(27);
    const drawn = await debuggerPage.settledCircles();
    expect
      .soft(drawn.nodes, 'long_values.c line 27: ints written in full, 1.0 / 3 rounded to fit')
      .toEqual(['-2147483647', '0.333333', '1000', '5123456', '999999']);
    expect.soft(drawn.cutOff, 'long_values.c line 27: values wider than their circle').toEqual([]);
    expect
      .soft(drawn.onHover, 'long_values.c line 27: hovering a small value shows it in full')
      .toEqual(['-2147483647', '0.3333333333333333', '1000', '5123456', '999999']);
  });

  test('a node holding 0 shows 0', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('zero_value.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(19);
    expect((await debuggerPage.settledCircles()).nodes, 'zero_value.c line 19: the list is -3, 0, 7').toEqual(['-3', '0', '7']);
    await debuggerPage.stepUntilLine(20);
    expect((await debuggerPage.settledCircles()).nodes, 'zero_value.c line 20: -3 was set to 0').toEqual(['0', '0', '7']);
  });
});
