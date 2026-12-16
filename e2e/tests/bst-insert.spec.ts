import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { BstPage, checkRun, describeBstRun, firstShown, mark, step, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Insert on the binary search tree visualiser, stepped one Next step at a time from the start at 5×, comparing the
 * code line and the whole tree after every step (`describeTreeView`'s notation, see tree-notation.ts): each node as
 * `<value>@<column>,<depth>` with its colour (`[outline]` accent outline, `[lit]` filled, `[red]` danger outline),
 * and each edge as `<from>→<to>`, `[lit]` when lit; `20→↙` is an edge pointing at the stub spot below and left of
 * 20, where today's build points a missing child's edge. Every step was read from today's build. Every step is also
 * checked to draw nothing off today's layout and to keep the tree on screen (`checkRun`).
 *
 * The C shown: 3 `return create_new_node(value)`, 5 `if (value < node->value)`, 6 `node->left = insert(...)`, 7
 * `else if (value > node->value)`, 8 `node->right = insert(...)`, 9 `return node`. Each node the walk passes gets
 * an accent outline (line 5 or 7), then the edge it takes lights (line 6 or 8). At the bottom the edge to the
 * missing child lights while it still points at the stub; then the new node appears lit and the tree re-lays out in
 * the same step (line 3), and a last step turns everything plain (line 9).
 *
 * A value already there: the walk ends on it, outlined red with no line of its own (the line before stays
 * marked), then two steps on line 9 turn everything plain, the second changing nothing. Quirk: when the value is
 * the root's, its red step marks no line at all (written as line 0).
 */

const insert = (value: number): BstOperation => ({ command: 'insert', args: [value] });
/** 50 at the root, 30 and 70 under it, 20, 40, 60 and 80 under those. */
const FULL = bstOf([50, 30, 20, 40, 70, 60, 80]);
const AT_REST = restingTree(FULL);

/**
 * Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against
 * `expected` (`checkRun`). The steps expected on line 0 are the run's only steps allowed to mark no code line.
 */
const checkInsert = async (bst: BstPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeBstRun(preorderOf(start), operation);
  const unmarkedSteps = expected.flatMap(([shown], index) => (shown.line === 0 ? [index + 1] : []));
  const steps = await bst.stepThrough(start, operation, expected.length, after, ctx, { unmarkedSteps });
  return { steps, ctx, checks: checkRun(steps, expected, ctx) };
};

test.describe('insert on the binary search tree', () => {
  test.use({ viewport: WIDE });

  test('into an empty tree: the node appears lit, then turns plain', async ({ page, visualiser }) => {
    const { checks } = await checkInsert(new BstPage(page, visualiser), undefined, insert(50), bstOf([50]), [
      [step(3, tree('50[lit]@0,0', '')), 'return create_new_node(value): the root appears, filled'],
      [step(3, tree('50@0,0', '')), 'it turns plain; line 3 stays marked'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('as the root’s left child: the root is outlined, its edge lights to the stub, then 30 appears lit and the tree re-lays out', async ({ page, visualiser }) => {
    const { checks } = await checkInsert(new BstPage(page, visualiser), bstOf([50]), insert(30), bstOf([50, 30]), [
      [step(5, tree('50[outline]@0,0', '')), 'value < node->value at 50: 50 is outlined'],
      [step(6, tree('50[outline]@0,0', '50→↙[lit]')), 'node->left = insert(...): 50’s left edge appears lit, pointing at the stub below and left'],
      [step(3, tree('30[lit]@0,1 50[outline]@1,0', '50→30[lit]')), 'create_new_node: 30 appears lit and the tree re-lays out, 50 moving right of it'],
      [step(9, tree('30@0,1 50@1,0', '50→30')), 'return node: everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('as the root’s right child: the root is outlined, its edge lights to the stub, then 70 appears lit', async ({ page, visualiser }) => {
    const { checks } = await checkInsert(new BstPage(page, visualiser), bstOf([50]), insert(70), bstOf([50, 70]), [
      [step(7, tree('50[outline]@0,0', '')), 'value > node->value at 50: 50 is outlined'],
      [step(8, tree('50[outline]@0,0', '50→↘[lit]')), 'node->right = insert(...): 50’s right edge appears lit, pointing at the stub below and right'],
      [step(3, tree('50[outline]@0,0 70[lit]@1,1', '50→70[lit]')), 'create_new_node: 70 appears lit below and right of 50'],
      [step(9, tree('50@0,0 70@1,1', '50→70')), 'return node: everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('deep on the left: each node passed is outlined and each edge taken lights, then 15 appears under 20 and everything shifts right', async ({ page, visualiser }) => {
    const { steps, ctx, checks } = await checkInsert(new BstPage(page, visualiser), FULL, insert(15), bstOf([50, 30, 20, 40, 70, 60, 80, 15]), [
      ...walk(AT_REST, [
        [5, { 50: 'outline' }, '15 < 50: 50 is outlined'],
        [6, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [5, { 30: 'outline' }, '15 < 30: 30 is outlined'],
        [6, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [5, { 20: 'outline' }, '15 < 20: 20 is outlined'],
      ]),
      [
        step(6, tree('20[outline]@0,2 30[outline]@1,1 40@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '20→↙[lit] 30→20[lit] 30→40 50→30[lit] 50→70 70→60 70→80')),
        '20’s left edge appears lit, pointing at the stub',
      ],
      [
        step(3, tree('15[lit]@0,3 20[outline]@1,2 30[outline]@2,1 40@3,2 50[outline]@4,0 60@5,2 70@6,1 80@7,2', '20→15[lit] 30→20[lit] 30→40 50→30[lit] 50→70 70→60 70→80')),
        '15 appears lit under 20, and every node moves one column right',
      ],
      [step(9, restingTree(bstOf([50, 30, 20, 40, 70, 60, 80, 15]))), 'everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
    expect(firstShown(steps, 'outline'), `${ctx}: the nodes outlined, in the order the walk passes them`).toEqual(['50', '30', '20']);
  });

  test('deep on the right: the walk goes right twice, then 85 appears under 80 and nothing else moves', async ({ page, visualiser }) => {
    const { checks } = await checkInsert(new BstPage(page, visualiser), FULL, insert(85), bstOf([50, 30, 20, 40, 70, 60, 80, 85]), [
      ...walk(AT_REST, [
        [7, { 50: 'outline' }, '85 > 50: 50 is outlined'],
        [8, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [7, { 70: 'outline' }, '85 > 70: 70 is outlined'],
        [8, { '70→80': 'lit' }, 'the edge to 80 lights'],
        [7, { 80: 'outline' }, '85 > 80: 80 is outlined'],
      ]),
      [
        step(8, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60@4,2 70[outline]@5,1 80[outline]@6,2', '30→20 30→40 50→30 50→70[lit] 70→60 70→80[lit] 80→↘[lit]')),
        '80’s right edge appears lit, pointing at the stub',
      ],
      [
        step(3, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60@4,2 70[outline]@5,1 80[outline]@6,2 85[lit]@7,3', '30→20 30→40 50→30 50→70[lit] 70→60 70→80[lit] 80→85[lit]')),
        '85 appears lit under 80',
      ],
      [step(9, restingTree(bstOf([50, 30, 20, 40, 70, 60, 80, 85]))), 'everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left, right, then left: 35 appears as 40’s left child, and the nodes right of it shift', async ({ page, visualiser }) => {
    const { checks } = await checkInsert(new BstPage(page, visualiser), FULL, insert(35), bstOf([50, 30, 20, 40, 70, 60, 80, 35]), [
      ...walk(AT_REST, [
        [5, { 50: 'outline' }, '35 < 50: 50 is outlined'],
        [6, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [7, { 30: 'outline' }, '35 > 30: 30 is outlined'],
        [8, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [5, { 40: 'outline' }, '35 < 40: 40 is outlined'],
      ]),
      [
        step(6, tree('20@0,2 30[outline]@1,1 40[outline]@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '30→20 30→40[lit] 40→↙[lit] 50→30[lit] 50→70 70→60 70→80')),
        '40’s left edge appears lit, pointing at the stub',
      ],
      [
        step(3, tree('20@0,2 30[outline]@1,1 35[lit]@2,3 40[outline]@3,2 50[outline]@4,0 60@5,2 70@6,1 80@7,2', '30→20 30→40[lit] 40→35[lit] 50→30[lit] 50→70 70→60 70→80')),
        '35 appears lit under 40; 40 and everything right of it move one column right',
      ],
      [step(9, restingTree(bstOf([50, 30, 20, 40, 70, 60, 80, 35]))), 'everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a value already there, deep: the walk ends on 40 outlined red, then two steps turn everything plain and nothing is added', async ({ page, visualiser }) => {
    const { checks } = await checkInsert(new BstPage(page, visualiser), FULL, insert(40), FULL, [
      ...walk(AT_REST, [
        [5, { 50: 'outline' }, '40 < 50: 50 is outlined'],
        [6, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [7, { 30: 'outline' }, '40 > 30: 30 is outlined'],
        [8, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [8, { 40: 'red' }, '40 == 40: 40 is outlined red; the step marks no line of its own, so line 8 stays marked'],
      ]),
      [step(9, AT_REST), 'return node: everything turns plain'],
      [step(9, AT_REST), 'a second step on line 9 changes nothing drawn'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a value already there, reached from the left: the walk ends on 20 outlined red with line 6 still marked, then two steps on line 9', async ({ page, visualiser }) => {
    const { checks } = await checkInsert(new BstPage(page, visualiser), FULL, insert(20), FULL, [
      ...walk(AT_REST, [
        [5, { 50: 'outline' }, '20 < 50: 50 is outlined'],
        [6, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [5, { 30: 'outline' }, '20 < 30: 30 is outlined'],
        [6, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [6, { 20: 'red' }, '20 == 20: 20 is outlined red; the step marks no line of its own, so line 6 stays marked'],
      ]),
      [step(9, AT_REST), 'return node: everything turns plain'],
      [step(9, AT_REST), 'a second step on line 9 changes nothing drawn'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root’s value: the root is outlined red at a step that marks no code line, then two steps on line 9', async ({ page, visualiser }) => {
    const { checks } = await checkInsert(new BstPage(page, visualiser), FULL, insert(50), FULL, [
      [step(0, mark(AT_REST, { 50: 'red' })), '50 == 50: the root is outlined red, and no code line is marked'],
      [step(9, AT_REST), 'return node: it turns plain'],
      [step(9, AT_REST), 'a second step on line 9 changes nothing drawn'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});
