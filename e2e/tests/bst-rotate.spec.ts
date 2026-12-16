import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { BstPage, checkRun, describeBstRun, step, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Rotate left and rotate right on the binary search tree visualiser, stepped one Next step at a time from the
 * start at 5×, comparing the code line and the whole tree after every step (`describeTreeView`'s notation, see
 * tree-notation.ts: `[outline]` an accent outline, `[lit]` filled). Every step was read from today's build, and is
 * checked to draw nothing off today's layout and to keep the tree on screen (`checkRun`).
 *
 * The C shown for rotate left (rotate right mirrors it): 2 `if (value == node->value)`, 3 `new_root =
 * node->right`, 4 `node->right = new_root->left`, 5 `new_root->left = node`, 6 `return new_root`, 7 `else if
 * (value < node->value)`, 8 `node->left = rotate_left(...)`, 9 `else if (value > node->value)`, 10 `node->right =
 * rotate_left(...)`. The walk to the node outlines each node passed (7 or 9) and lights the edge taken (8 or 10);
 * the node lights (2), then its child (3). Each rotation is pinned at the root, and at an inner node on each side
 * (reached by line 8, and by line 10), each with and without an inner subtree, and deep on a walk that turns (left
 * then right for rotate left, right then left for rotate right), whose parent's lit edge is the one relinked. Line 4 moves the node's edge from its child to the child's inner subtree,
 * or hides it when there is none; line 5 draws the child's edge up to the node, while the child's old edge to the
 * inner subtree stays. Line 6 re-lays out the tree and turns everything plain in one step. Nothing moves until then.
 *
 * A missing value, a node without the child the rotation needs, or an empty tree shows the code but has no steps.
 */

const left = (value: number): BstOperation => ({ command: 'rotateLeft', args: [value] });
const right = (value: number): BstOperation => ({ command: 'rotateRight', args: [value] });
/** 50 at the root, 30 and 70 under it, 20, 40, 60 and 80 under those. */
const FULL = bstOf([50, 30, 20, 40, 70, 60, 80]);
const AT_REST = restingTree(FULL);

/** Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against `expected` (`checkRun`). */
const checkRotate = async (bst: BstPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeBstRun(preorderOf(start), operation);
  const steps = await bst.stepThrough(start, operation, expected.length, after, ctx);
  return { steps, ctx, checks: checkRun(steps, expected, ctx) };
};

test.describe('rotate left on the binary search tree', () => {
  test.use({ viewport: WIDE });

  test('at the root, with an inner subtree: 50’s edge moves to 60, 70’s edge reaches up to 50, then 70 becomes the root', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, left(50), bstOf([70, 50, 30, 20, 40, 60, 80]), [
      ...walk(AT_REST, [
        [2, { 50: 'lit' }, 'value == node->value: 50 lights'],
        [3, { 70: 'lit' }, 'new_root = node->right: 70 lights'],
      ]),
      [step(4, tree('20@0,2 30@1,1 40@2,2 50[lit]@3,0 60@4,2 70[lit]@5,1 80@6,2', '30→20 30→40 50→30 50→60 70→60 70→80')), 'node->right = new_root->left: 50’s right edge moves from 70 to 60; 70’s edge to 60 stays'],
      [step(5, tree('20@0,2 30@1,1 40@2,2 50[lit]@3,0 60@4,2 70[lit]@5,1 80@6,2', '30→20 30→40 50→30 50→60 70→50 70→80')), 'new_root->left = node: 70’s left edge moves from 60 up to 50'],
      [step(6, restingTree(bstOf([70, 50, 30, 20, 40, 60, 80]))), 'return new_root: the tree re-lays out with 70 at the root, and everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at the root, without an inner subtree: 50’s edge to 70 is hidden, then 70’s edge reaches up to 50', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 80]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, left(50), bstOf([70, 50, 30, 80]), [
      ...walk(restingTree(start), [
        [2, { 50: 'lit' }, '50 lights'],
        [3, { 70: 'lit' }, '70 lights'],
      ]),
      [step(4, tree('30@0,1 50[lit]@1,0 70[lit]@2,1 80@3,2', '50→30 70→80')), 'node->right = new_root->left (NULL): 50’s edge to 70 is hidden'],
      [step(5, tree('30@0,1 50[lit]@1,0 70[lit]@2,1 80@3,2', '50→30 70→50 70→80')), 'new_root->left = node: an edge from 70 up to 50 appears'],
      [step(6, restingTree(bstOf([70, 50, 30, 80]))), 'return new_root: 70 moves up to the root, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node, without an inner subtree: the walk to 30 is lit, then 40 takes 30’s place', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, left(30), bstOf([50, 40, 30, 20, 70, 60, 80]), [
      ...walk(AT_REST, [
        [7, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [8, { '50→30': 'lit' }, 'node->left = rotate_left(...): the edge to 30 lights'],
        [2, { 30: 'lit' }, '30 lights'],
        [3, { 40: 'lit' }, '40 lights'],
      ]),
      [step(4, tree('20@0,2 30[lit]@1,1 40[lit]@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '30→20 50→30[lit] 50→70 70→60 70→80')), '30’s edge to 40 is hidden'],
      [step(5, tree('20@0,2 30[lit]@1,1 40[lit]@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '30→20 40→30 50→30[lit] 50→70 70→60 70→80')), 'an edge from 40 up to 30 appears; 50’s lit edge still reaches 30'],
      [step(6, restingTree(bstOf([50, 40, 30, 20, 70, 60, 80]))), 'return new_root: 40 moves up under 50, 30 and 20 move down, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node, with an inner subtree: 30’s edge moves to 35, 40’s edge reaches up to 30, then 40 takes 30’s place', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 40, 35, 70]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, left(30), bstOf([50, 40, 30, 20, 35, 70]), [
      ...walk(restingTree(start), [
        [7, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [8, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [2, { 30: 'lit' }, '30 lights'],
        [3, { 40: 'lit' }, '40 lights'],
      ]),
      [step(4, tree('20@0,2 30[lit]@1,1 35@2,3 40[lit]@3,2 50[outline]@4,0 70@5,1', '30→20 30→35 40→35 50→30[lit] 50→70')), '30’s right edge moves from 40 to 35; 40’s edge to 35 stays'],
      [step(5, tree('20@0,2 30[lit]@1,1 35@2,3 40[lit]@3,2 50[outline]@4,0 70@5,1', '30→20 30→35 40→30 50→30[lit] 50→70')), '40’s left edge moves from 35 up to 30'],
      [step(6, restingTree(bstOf([50, 40, 30, 20, 35, 70]))), 'return new_root: the tree re-lays out with 40 under 50, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node on the right, without an inner subtree: the walk goes right to 70, then 80 takes 70’s place', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, left(70), bstOf([50, 30, 20, 40, 80, 70, 60]), [
      ...walk(AT_REST, [
        [9, { 50: 'outline' }, '70 > 50: 50 is outlined'],
        [10, { '50→70': 'lit' }, 'node->right = rotate_left(...): the edge to 70 lights'],
        [2, { 70: 'lit' }, '70 lights'],
        [3, { 80: 'lit' }, 'new_root = node->right: 80 lights'],
      ]),
      [step(4, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60@4,2 70[lit]@5,1 80[lit]@6,2', '30→20 30→40 50→30 50→70[lit] 70→60')), 'node->right = new_root->left (NULL): 70’s edge to 80 is hidden'],
      [step(5, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60@4,2 70[lit]@5,1 80[lit]@6,2', '30→20 30→40 50→30 50→70[lit] 70→60 80→70')), 'new_root->left = node: an edge from 80 up to 70 appears; 50’s lit edge still reaches 70'],
      [step(6, restingTree(bstOf([50, 30, 20, 40, 80, 70, 60]))), 'return new_root: 80 moves up under 50, 70 and 60 move down, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node on the right, with an inner subtree: 70’s edge moves to 75, 80’s edge reaches up to 70, then 80 takes 70’s place', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 60, 80, 75]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, left(70), bstOf([50, 30, 80, 70, 60, 75]), [
      ...walk(restingTree(start), [
        [9, { 50: 'outline' }, '70 > 50: 50 is outlined'],
        [10, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [2, { 70: 'lit' }, '70 lights'],
        [3, { 80: 'lit' }, '80 lights'],
      ]),
      [step(4, tree('30@0,1 50[outline]@1,0 60@2,2 70[lit]@3,1 75@4,3 80[lit]@5,2', '50→30 50→70[lit] 70→60 70→75 80→75')), '70’s right edge moves from 80 to 75; 80’s edge to 75 stays'],
      [step(5, tree('30@0,1 50[outline]@1,0 60@2,2 70[lit]@3,1 75@4,3 80[lit]@5,2', '50→30 50→70[lit] 70→60 70→75 80→70')), '80’s left edge moves from 75 up to 70'],
      [step(6, restingTree(bstOf([50, 30, 80, 70, 60, 75]))), 'return new_root: the tree re-lays out with 80 under 50, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('deep, on a walk that turns left then right: 40’s edge moves to 42, 45’s edge reaches up to 40, then 45 takes 40’s place under 30', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 40, 45, 42, 70]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, left(40), bstOf([50, 30, 20, 45, 40, 42, 70]), [
      ...walk(restingTree(start), [
        [7, { 50: 'outline' }, '40 < 50: 50 is outlined'],
        [8, { '50→30': 'lit' }, 'node->left = rotate_left(...): the edge to 30 lights'],
        [9, { 30: 'outline' }, '40 > 30: the walk turns right, 30 is outlined'],
        [10, { '30→40': 'lit' }, 'node->right = rotate_left(...): the edge to 40 lights'],
        [2, { 40: 'lit' }, '40 lights'],
        [3, { 45: 'lit' }, 'new_root = node->right: 45 lights'],
      ]),
      [step(4, tree('20@0,2 30[outline]@1,1 40[lit]@2,2 42@3,4 45[lit]@4,3 50[outline]@5,0 70@6,1', '30→20 30→40[lit] 40→42 45→42 50→30[lit] 50→70')), 'node->right = new_root->left: 40’s right edge moves from 45 to 42; 45’s edge to 42 stays'],
      [step(5, tree('20@0,2 30[outline]@1,1 40[lit]@2,2 42@3,4 45[lit]@4,3 50[outline]@5,0 70@6,1', '30→20 30→40[lit] 40→42 45→40 50→30[lit] 50→70')), 'new_root->left = node: 45’s left edge moves from 42 up to 40; 30’s lit edge still reaches 40'],
      [step(6, restingTree(bstOf([50, 30, 20, 45, 40, 42, 70]))), 'return new_root: 30’s edge now reaches 45, the tree re-lays out with 45 under 30, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});

test.describe('rotate right on the binary search tree', () => {
  test.use({ viewport: WIDE });

  test('at the root, with an inner subtree: 50’s edge moves to 40, 30’s edge reaches up to 50, then 30 becomes the root', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, right(50), bstOf([30, 20, 50, 40, 70, 60, 80]), [
      ...walk(AT_REST, [
        [2, { 50: 'lit' }, '50 lights'],
        [3, { 30: 'lit' }, 'new_root = node->left: 30 lights'],
      ]),
      [step(4, tree('20@0,2 30[lit]@1,1 40@2,2 50[lit]@3,0 60@4,2 70@5,1 80@6,2', '30→20 30→40 50→40 50→70 70→60 70→80')), 'node->left = new_root->right: 50’s left edge moves from 30 to 40; 30’s edge to 40 stays'],
      [step(5, tree('20@0,2 30[lit]@1,1 40@2,2 50[lit]@3,0 60@4,2 70@5,1 80@6,2', '30→20 30→50 50→40 50→70 70→60 70→80')), 'new_root->right = node: 30’s right edge moves from 40 up to 50'],
      [step(6, restingTree(bstOf([30, 20, 50, 40, 70, 60, 80]))), 'return new_root: the tree re-lays out with 30 at the root, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at the root, without an inner subtree: 50’s edge to 30 is hidden, then 30’s edge reaches up to 50', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 20]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, right(50), bstOf([30, 20, 50, 70]), [
      ...walk(restingTree(start), [
        [2, { 50: 'lit' }, '50 lights'],
        [3, { 30: 'lit' }, '30 lights'],
      ]),
      [step(4, tree('20@0,2 30[lit]@1,1 50[lit]@2,0 70@3,1', '30→20 50→70')), 'node->left = new_root->right (NULL): 50’s edge to 30 is hidden'],
      [step(5, tree('20@0,2 30[lit]@1,1 50[lit]@2,0 70@3,1', '30→20 30→50 50→70')), 'new_root->right = node: an edge from 30 up to 50 appears'],
      [step(6, restingTree(bstOf([30, 20, 50, 70]))), 'return new_root: 30 moves up to the root, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node, without an inner subtree: the walk to 70 is lit, then 60 takes 70’s place', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, right(70), bstOf([50, 30, 20, 40, 60, 70, 80]), [
      ...walk(AT_REST, [
        [9, { 50: 'outline' }, '70 > 50: 50 is outlined'],
        [10, { '50→70': 'lit' }, 'node->right = rotate_right(...): the edge to 70 lights'],
        [2, { 70: 'lit' }, '70 lights'],
        [3, { 60: 'lit' }, '60 lights'],
      ]),
      [step(4, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60[lit]@4,2 70[lit]@5,1 80@6,2', '30→20 30→40 50→30 50→70[lit] 70→80')), '70’s edge to 60 is hidden'],
      [step(5, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60[lit]@4,2 70[lit]@5,1 80@6,2', '30→20 30→40 50→30 50→70[lit] 60→70 70→80')), 'an edge from 60 up to 70 appears'],
      [step(6, restingTree(bstOf([50, 30, 20, 40, 60, 70, 80]))), 'return new_root: 60 moves up under 50, 70 and 80 move down, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node, with an inner subtree: 70’s edge moves to 65, 60’s edge reaches up to 70, then 60 takes 70’s place', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 60, 65, 80]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, right(70), bstOf([50, 30, 60, 70, 65, 80]), [
      ...walk(restingTree(start), [
        [9, { 50: 'outline' }, '70 > 50: 50 is outlined'],
        [10, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [2, { 70: 'lit' }, '70 lights'],
        [3, { 60: 'lit' }, '60 lights'],
      ]),
      [step(4, tree('30@0,1 50[outline]@1,0 60[lit]@2,2 65@3,3 70[lit]@4,1 80@5,2', '50→30 50→70[lit] 60→65 70→65 70→80')), '70’s left edge moves from 60 to 65; 60’s edge to 65 stays'],
      [step(5, tree('30@0,1 50[outline]@1,0 60[lit]@2,2 65@3,3 70[lit]@4,1 80@5,2', '50→30 50→70[lit] 60→70 70→65 70→80')), '60’s right edge moves from 65 up to 70'],
      [step(6, restingTree(bstOf([50, 30, 60, 70, 65, 80]))), 'return new_root: the tree re-lays out with 60 under 50, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node on the left, without an inner subtree: the walk goes left to 30, then 20 takes 30’s place', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, right(30), bstOf([50, 20, 30, 40, 70, 60, 80]), [
      ...walk(AT_REST, [
        [7, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [8, { '50→30': 'lit' }, 'node->left = rotate_right(...): the edge to 30 lights'],
        [2, { 30: 'lit' }, '30 lights'],
        [3, { 20: 'lit' }, 'new_root = node->left: 20 lights'],
      ]),
      [step(4, tree('20[lit]@0,2 30[lit]@1,1 40@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '30→40 50→30[lit] 50→70 70→60 70→80')), 'node->left = new_root->right (NULL): 30’s edge to 20 is hidden'],
      [step(5, tree('20[lit]@0,2 30[lit]@1,1 40@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '20→30 30→40 50→30[lit] 50→70 70→60 70→80')), 'new_root->right = node: an edge from 20 up to 30 appears; 50’s lit edge still reaches 30'],
      [step(6, restingTree(bstOf([50, 20, 30, 40, 70, 60, 80]))), 'return new_root: 20 moves up under 50, 30 and 40 move down, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node on the left, with an inner subtree: 30’s edge moves to 25, 20’s edge reaches up to 30, then 20 takes 30’s place', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 25, 40, 70]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, right(30), bstOf([50, 20, 30, 25, 40, 70]), [
      ...walk(restingTree(start), [
        [7, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [8, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [2, { 30: 'lit' }, '30 lights'],
        [3, { 20: 'lit' }, '20 lights'],
      ]),
      [step(4, tree('20[lit]@0,2 25@1,3 30[lit]@2,1 40@3,2 50[outline]@4,0 70@5,1', '20→25 30→25 30→40 50→30[lit] 50→70')), '30’s left edge moves from 20 to 25; 20’s edge to 25 stays'],
      [step(5, tree('20[lit]@0,2 25@1,3 30[lit]@2,1 40@3,2 50[outline]@4,0 70@5,1', '20→30 30→25 30→40 50→30[lit] 50→70')), '20’s right edge moves from 25 up to 30'],
      [step(6, restingTree(bstOf([50, 20, 30, 25, 40, 70]))), 'return new_root: the tree re-lays out with 20 under 50, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('deep, on a walk that turns right then left: 60’s edge to 55 is hidden, 55’s edge reaches up to 60, then 55 takes 60’s place under 70', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 60, 55, 80]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, right(60), bstOf([50, 30, 70, 55, 60, 80]), [
      ...walk(restingTree(start), [
        [9, { 50: 'outline' }, '60 > 50: 50 is outlined'],
        [10, { '50→70': 'lit' }, 'node->right = rotate_right(...): the edge to 70 lights'],
        [7, { 70: 'outline' }, '60 < 70: the walk turns left, 70 is outlined'],
        [8, { '70→60': 'lit' }, 'node->left = rotate_right(...): the edge to 60 lights'],
        [2, { 60: 'lit' }, '60 lights'],
        [3, { 55: 'lit' }, 'new_root = node->left: 55 lights'],
      ]),
      [step(4, tree('30@0,1 50[outline]@1,0 55[lit]@2,3 60[lit]@3,2 70[outline]@4,1 80@5,2', '50→30 50→70[lit] 70→60[lit] 70→80')), 'node->left = new_root->right (NULL): 60’s edge to 55 is hidden'],
      [step(5, tree('30@0,1 50[outline]@1,0 55[lit]@2,3 60[lit]@3,2 70[outline]@4,1 80@5,2', '50→30 50→70[lit] 55→60 70→60[lit] 70→80')), 'new_root->right = node: an edge from 55 up to 60 appears; 70’s lit edge still reaches 60'],
      [step(6, restingTree(bstOf([50, 30, 70, 55, 60, 80]))), 'return new_root: 70’s edge now reaches 55, the tree re-lays out with 55 under 70, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});

test.describe('a rotation that can’t be done', () => {
  test.use({ viewport: WIDE });

  const cases: [string, Bst | undefined, BstOperation, string][] = [
    ['rotate left on a missing value', FULL, left(45), 'struct node *rotate_left(struct node *node, int value) {'],
    ['rotate right on a missing value', FULL, right(45), 'struct node *rotate_right(struce node *node, int value) {'],
    ['rotate left on a leaf', FULL, left(20), 'struct node *rotate_left(struct node *node, int value) {'],
    ['rotate right on a leaf', FULL, right(80), 'struct node *rotate_right(struce node *node, int value) {'],
    ['rotate left on a node with only a left child', bstOf([50, 30, 20]), left(30), 'struct node *rotate_left(struct node *node, int value) {'],
    ['rotate right on a node with only a right child', bstOf([50, 30, 70, 80]), right(70), 'struct node *rotate_right(struce node *node, int value) {'],
    ['rotate left on an empty tree', undefined, left(50), 'struct node *rotate_left(struct node *node, int value) {'],
    ['rotate right on an empty tree', undefined, right(50), 'struct node *rotate_right(struce node *node, int value) {'],
  ];
  for (const [name, start, operation, firstLine] of cases) {
    test(`${name} shows its code but has no steps, and changes nothing`, async ({ page, visualiser }) => {
      const ctx = describeBstRun(preorderOf(start), operation);
      const code = await new BstPage(page, visualiser).runWithoutSteps(start, operation, ctx);
      expect({ lines: code.length, first: code[0] }, `${ctx}: the code panel shows the 13 lines of the rotation's C`).toEqual({ lines: 13, first: firstLine });
    });
  }
});
