import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { BstPage, checkRun, describeBstRun, step, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Delete on the binary search tree visualiser, stepped one Next step at a time from the start at 5×, comparing the
 * code line and the whole tree after every step (`describeTreeView`'s notation, see tree-notation.ts): `[outline]`
 * an accent outline, `[lit]` filled, `50→·1,1` an edge left pointing at the empty grid spot (column 1, depth 1)
 * where a freed node was. Every step was read from today's build, and is checked to draw nothing off today's layout
 * and to keep the tree on screen (`checkRun`).
 *
 * The C shown (with the stray `// DOD{...}` comment as line 4, pinned by the code panel tests): 3 `return node`, 6
 * `if (value < node->value)`, 7 `node->left = delete(...)`, 8 `else if (value > node->value)`, 9 `node->right =
 * delete(...)`, 10 `} else {`, 18 `new_root = tree_join(...)`, 20 `free(node)`, 22 `return new_root`. Each node the
 * walk passes is outlined (6 or 8) and the edge taken lights (7 or 9); the node to delete lights (10). It is freed
 * (20): it and its own edges disappear, and a leaf's parent edge goes with it, while a parent's edge to a node with
 * children stays lit, pointing at the empty spot. Then one step (22) re-lays out the tree and turns everything
 * plain. For two children, the in-order successor's edges are rejoined in one step (18): its parent's edge to it
 * goes, and it gets edges to the deleted node's left child and to its right subtree; it moves up only at the last
 * step. A missing value walks down to where it would be, then line 3 turns everything plain.
 *
 * Quirks: the re-layout shares the step that turns everything plain; the successor's edge moves share one step.
 */

const remove = (value: number): BstOperation => ({ command: 'delete', args: [value] });
/** 50 at the root, 30 and 70 under it, 20, 40, 60 and 80 under those. */
const FULL = bstOf([50, 30, 20, 40, 70, 60, 80]);
const AT_REST = restingTree(FULL);

/** Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against `expected` (`checkRun`). */
const checkDelete = async (bst: BstPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeBstRun(preorderOf(start), operation);
  const steps = await bst.stepThrough(start, operation, expected.length, after, ctx);
  return { steps, ctx, checks: checkRun(steps, expected, ctx) };
};

/** The steps of deleting 50 from FULL: 60, a leaf under 70, is the successor. */
const ROOT_OF_FULL: [TreeShown, string][] = [
  ...walk(AT_REST, [[10, { 50: 'lit' }, '50 is the value: it lights']]),
  [
    step(18, tree('20@0,2 30@1,1 40@2,2 50[lit]@3,0 60@4,2 70@5,1 80@6,2', '30→20 30→40 50→30 50→70 60→30 60→70 70→80')),
    'tree_join, all in one step: 70’s edge to 60 goes, and 60, still in place, gets edges to 30 and to 70',
  ],
  [step(20, tree('20@0,2 30@1,1 40@2,2 60@4,2 70@5,1 80@6,2', '30→20 30→40 60→30 60→70 70→80')), 'free(node): 50 and its edges disappear'],
  [step(22, restingTree(bstOf([60, 30, 20, 40, 70, 80]))), 'return new_root: 60 moves up to the root, the tree re-lays out, and everything turns plain, in one step'],
];

test.describe('delete on the binary search tree', () => {
  test.use({ viewport: WIDE });

  test('a left leaf: the walk lights down to 20, 20 lights and is freed with the edge to it, then the tree re-lays out', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), FULL, remove(20), bstOf([50, 30, 40, 70, 60, 80]), [
      ...walk(AT_REST, [
        [6, { 50: 'outline' }, '20 < 50: 50 is outlined'],
        [7, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [6, { 30: 'outline' }, '20 < 30: 30 is outlined'],
        [7, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [10, { 20: 'lit' }, '20 is the value: it lights'],
      ]),
      [step(20, tree('30[outline]@1,1 40@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '30→40 50→30[lit] 50→70 70→60 70→80')), 'free(node): 20 and 30’s edge to it disappear'],
      [step(22, restingTree(bstOf([50, 30, 40, 70, 60, 80]))), 'return new_root: the tree re-lays out (everything moves one column left) and turns plain, in one step'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a right leaf: the walk lights down to 80, 80 lights and is freed with the edge to it', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), FULL, remove(80), bstOf([50, 30, 20, 40, 70, 60]), [
      ...walk(AT_REST, [
        [8, { 50: 'outline' }, '80 > 50: 50 is outlined'],
        [9, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [8, { 70: 'outline' }, '80 > 70: 70 is outlined'],
        [9, { '70→80': 'lit' }, 'the edge to 80 lights'],
        [10, { 80: 'lit' }, '80 is the value: it lights'],
      ]),
      [step(20, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60@4,2 70[outline]@5,1', '30→20 30→40 50→30 50→70[lit] 70→60')), 'free(node): 80 and 70’s edge to it disappear'],
      [step(22, restingTree(bstOf([50, 30, 20, 40, 70, 60]))), 'return new_root: everything turns plain; nothing needs to move'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a node with only a left child: 30 is freed, 50’s edge stays pointing at its spot, then 20 moves up into its place', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), bstOf([50, 30, 20, 70]), remove(30), bstOf([50, 20, 70]), [
      ...walk(restingTree(bstOf([50, 30, 20, 70])), [
        [6, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [7, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [10, { 30: 'lit' }, '30 is the value: it lights'],
      ]),
      [step(20, tree('20@0,2 50[outline]@2,0 70@3,1', '50→·1,1[lit] 50→70')), 'free(node): 30 and its edge to 20 disappear; 50’s lit edge still points at where 30 was'],
      [step(22, restingTree(bstOf([50, 20, 70]))), 'return new_root: 20 moves up to 30’s depth, the edge rejoins, everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a node with only a right child: 70 is freed, then 80 moves up into its place', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), bstOf([50, 30, 70, 80]), remove(70), bstOf([50, 30, 80]), [
      ...walk(restingTree(bstOf([50, 30, 70, 80])), [
        [8, { 50: 'outline' }, '70 > 50: 50 is outlined'],
        [9, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [10, { 70: 'lit' }, '70 is the value: it lights'],
      ]),
      [step(20, tree('30@0,1 50[outline]@1,0 80@3,2', '50→30 50→·2,1[lit]')), 'free(node): 70 and its edge to 80 disappear; 50’s lit edge still points at where 70 was'],
      [step(22, restingTree(bstOf([50, 30, 80]))), 'return new_root: 80 moves up into 70’s place, everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a node with two children whose right child is the successor: 40 gets an edge to 20, 30 is freed, then 40 moves up', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), FULL, remove(30), bstOf([50, 40, 20, 70, 60, 80]), [
      ...walk(AT_REST, [
        [6, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [7, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [10, { 30: 'lit' }, '30 is the value: it lights'],
      ]),
      [step(18, tree('20@0,2 30[lit]@1,1 40@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '30→20 30→40 40→20 50→30[lit] 50→70 70→60 70→80')), 'tree_join: 40, the smallest in 30’s right subtree, gets an edge to 20'],
      [step(20, tree('20@0,2 40@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '40→20 50→·1,1[lit] 50→70 70→60 70→80')), 'free(node): 30 and its edges disappear; 50’s lit edge points at where 30 was'],
      [step(22, restingTree(bstOf([50, 40, 20, 70, 60, 80]))), 'return new_root: 40 moves up into 30’s place, everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root with two children, the successor a leaf: 60’s edges are rejoined in one step, then 60 moves up to the root', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), FULL, remove(50), bstOf([60, 30, 20, 40, 70, 80]), ROOT_OF_FULL);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root with two children, the successor with a right child: 70 takes 65, and 60 gets edges to 30 and 70, in one step', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 60, 65, 80]);
    const { checks } = await checkDelete(new BstPage(page, visualiser), start, remove(50), bstOf([60, 30, 70, 65, 80]), [
      ...walk(restingTree(start), [[10, { 50: 'lit' }, '50 is the value: it lights']]),
      [
        step(18, tree('30@0,1 50[lit]@1,0 60@2,2 65@3,3 70@4,1 80@5,2', '50→30 50→70 60→30 60→70 70→65 70→80')),
        'tree_join, all in one step: 70’s left edge moves to 65, 60’s right edge moves from 65 to 70, and 60 gets an edge to 30',
      ],
      [step(20, tree('30@0,1 60@2,2 65@3,3 70@4,1 80@5,2', '60→30 60→70 70→65 70→80')), 'free(node): 50 and its edges disappear'],
      [step(22, restingTree(bstOf([60, 30, 70, 65, 80]))), 'return new_root: 60 moves up to the root and 65 up under 70, everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root as the only node: it lights, disappears, and a last step draws nothing', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), bstOf([50]), remove(50), undefined, [
      [step(10, tree('50[lit]@0,0', '')), '50 is the value: it lights'],
      [step(20, tree('', '')), 'free(node): it disappears'],
      [step(22, tree('', '')), 'return new_root: nothing left to draw'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root with only a left child: it lights and is freed, then 30 moves up to the root', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), bstOf([50, 30, 20]), remove(50), bstOf([30, 20]), [
      ...walk(restingTree(bstOf([50, 30, 20])), [[10, { 50: 'lit' }, '50 is the value: it lights']]),
      [step(20, tree('20@0,2 30@1,1', '30→20')), 'free(node): 50 and its edge disappear'],
      [step(22, restingTree(bstOf([30, 20]))), 'return new_root: 30 and 20 move up a level, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root with only a right child: it lights and is freed, then 70 moves up to the root', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), bstOf([50, 70, 80]), remove(50), bstOf([70, 80]), [
      ...walk(restingTree(bstOf([50, 70, 80])), [[10, { 50: 'lit' }, '50 is the value: it lights']]),
      [step(20, tree('70@1,1 80@2,2', '70→80')), 'free(node): 50 and its edge disappear'],
      [step(22, restingTree(bstOf([70, 80]))), 'return new_root: 70 and 80 move up and left, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a missing value: the walk goes down to 40, where 45 would be, then line 3 turns everything plain', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), FULL, remove(45), FULL, [
      ...walk(AT_REST, [
        [6, { 50: 'outline' }, '45 < 50: 50 is outlined'],
        [7, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [8, { 30: 'outline' }, '45 > 30: 30 is outlined'],
        [9, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [8, { 40: 'outline' }, '45 > 40: 40 is outlined; 40 has no right child, so no edge lights'],
      ]),
      [step(3, AT_REST), 'node == NULL, return node: everything turns plain, and nothing moves'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a missing value on the left: the walk goes down to 20, where 15 would be, then line 3 turns everything plain', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), FULL, remove(15), FULL, [
      ...walk(AT_REST, [
        [6, { 50: 'outline' }, '15 < 50: 50 is outlined'],
        [7, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [6, { 30: 'outline' }, '15 < 30: 30 is outlined'],
        [7, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [6, { 20: 'outline' }, '15 < 20: 20 is outlined; 20 has no left child, so no edge lights'],
      ]),
      [step(3, AT_REST), 'node == NULL, return node: straight after line 6, everything turns plain, and nothing moves'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('an empty tree: one step on line 3, with nothing drawn', async ({ page, visualiser }) => {
    const { checks } = await checkDelete(new BstPage(page, visualiser), undefined, remove(10), undefined, [[step(3, tree('', '')), 'node == NULL, return node']]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test.describe('in the dark theme', () => {
    test.use({ colorScheme: 'dark' });

    test('the root with two children shows the same steps, in the dark palette', async ({ page, visualiser }) => {
      const bst = new BstPage(page, visualiser);
      const { checks } = await checkDelete(bst, FULL, remove(50), bstOf([60, 30, 20, 40, 70, 80]), ROOT_OF_FULL);
      for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
      expect(await bst.drawing.palette(), `${describeBstRun(preorderOf(FULL), remove(50))} in the dark theme, after the run: every node, number and edge is painted from the dark palette`).toBe('dark');
    });
  });
});
