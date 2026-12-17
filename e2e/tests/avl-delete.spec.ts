import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { relayout, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { AvlPage, checkAvlRun, describeAvlRun } from '../support/avl-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Delete on the AVL tree visualiser when no node needs rebalancing, stepped one Next step at a time from the start
 * at 5×, comparing the code line and the whole tree after every step (`describeTreeView`'s notation, see
 * tree-notation.ts): `[outline]` an accent outline, `[lit]` filled, `50→·1,1` an edge left pointing at the empty
 * grid spot (column 1, depth 1) where a freed node was, `40#1` and `40#2` two nodes both showing 40. Every step was
 * read from today's build, and is checked to draw nothing off today's layout and to keep the tree on screen; the
 * tree left is checked to hold the values expected and to be a valid AVL tree (`checkAvlRun`).
 *
 * The C shown: 3 `return node` (node == NULL), 4 `else if (value < node->value)`, 5 `node->left = delete(...)`, 6
 * `else if (value > node->value)`, 7 `node->right = delete(...)`, 8 `} else {`, 11 `free(node)` with no left child,
 * 15 `free(node)` with no right child, 18 `successor = find_min(node->right)`, 19 `node->value = successor->value`,
 * 20 `node->right = delete(node->right, successor->value)`, 37 `return node`. Each node the walk passes is outlined
 * (4 or 6) and the edge taken lights (5 or 7); the node to delete fills (8). It is freed (11 or 15): it and its own
 * edges disappear, and a leaf's parent edge goes with it, while a parent's edge to a node with a child stays lit,
 * pointing at the empty spot. On the way back up, each ancestor turns plain with its edges to its children on line
 * 37 (so an edge left pointing at an empty spot turns plain but still points there). A last step, marking no new
 * line, re-lays out the tree: a child moves up only then. With two children, the walk to the in-order successor
 * fills it (18, the first node right, then each node down its left edges, outlined with its left edge lit, the last
 * filled); the deleted node's number fades to the successor's (19, watched frame by frame in avl-frames.spec.ts);
 * its right edge lights (20); then a second walk
 * goes down the right subtree to the successor on lines 4, 5 and 8, changing nothing drawn as the first walk already
 * coloured it, and frees it (11). A successor with a right child is freed like any node with one child: the child
 * stays where it is and the parent's lit edge points at the empty spot until the last step moves the child up.
 *
 * A missing value walks down to where it would be, then line 3 turns everything plain, and each ancestor still gets
 * a step on line 37 that changes nothing drawn; nothing re-lays out. An empty tree: one step on line 3.
 */

const remove = (value: number): BstOperation => ({ command: 'delete', args: [value] });
/** 50 at the root, 30 and 70 under it, 20, 40, 60 and 80 under those. */
const FULL = bstOf([50, 30, 20, 40, 70, 60, 80]);
const AT_REST = restingTree(FULL);

/** Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against `expected` (`checkAvlRun`). */
const checkDelete = async (avl: AvlPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeAvlRun(preorderOf(start), operation);
  const steps = await avl.stepThrough(start, operation, expected.length, after, ctx);
  return checkAvlRun(steps, expected, after, ctx);
};

test.describe('delete on the AVL tree, with no rebalance', () => {
  test.use({ viewport: WIDE });

  test('a left leaf: 20 is freed with 30’s edge to it, 30 and 50 each take a step on line 37, then a last step re-lays out', async ({ page, visualiser }) => {
    const after = bstOf([50, 30, 40, 70, 60, 80]);
    const checks = await checkDelete(new AvlPage(page, visualiser), FULL, remove(20), after, [
      ...walk(AT_REST, [
        [4, { 50: 'outline' }, '20 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [4, { 30: 'outline' }, '20 < 30: 30 is outlined'],
        [5, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [8, { 20: 'lit' }, '20 is the value: it fills'],
        [11, relayout(tree('30@1,1 40@2,2 50@3,0 60@4,2 70@5,1 80@6,2', '30→40 50→30 50→70 70→60 70→80'), { 30: 'outline', 50: 'outline', '50→30': 'lit' }), 'free(node): 20 and 30’s edge to it disappear'],
        [37, { 30: 'plain' }, 'back up at 30, return node: 30 turns plain'],
        [37, { 50: 'plain', '50→30': 'plain' }, 'back up at 50: 50 and its edges turn plain'],
        [37, restingTree(after), 'a last step, marking no new line: the tree re-lays out, every node one column left'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a right leaf: 80 is freed with 70’s edge to it, 70 and 50 take line 37, and the last step changes nothing drawn', async ({ page, visualiser }) => {
    const after = bstOf([50, 30, 20, 40, 70, 60]);
    const checks = await checkDelete(new AvlPage(page, visualiser), FULL, remove(80), after, [
      ...walk(AT_REST, [
        [6, { 50: 'outline' }, '80 > 50: 50 is outlined'],
        [7, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [6, { 70: 'outline' }, '80 > 70: 70 is outlined'],
        [7, { '70→80': 'lit' }, 'the edge to 80 lights'],
        [8, { 80: 'lit' }, '80 is the value: it fills'],
        [11, relayout(restingTree(after), { 50: 'outline', 70: 'outline', '50→70': 'lit' }), 'free(node): 80 and 70’s edge to it disappear'],
        [37, { 70: 'plain' }, 'back up at 70: 70 turns plain'],
        [37, { 50: 'plain', '50→70': 'plain' }, 'back up at 50: 50 and its edges turn plain'],
        [37, {}, 'a last step re-lays out the tree, which is already in place, so nothing drawn changes'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a right leaf that isn’t the rightmost: 40 is freed with 30’s edge to it, and the last step moves 50, 60, 70 and 80 one column left', async ({ page, visualiser }) => {
    const after = bstOf([50, 30, 20, 70, 60, 80]);
    const checks = await checkDelete(new AvlPage(page, visualiser), FULL, remove(40), after, [
      ...walk(AT_REST, [
        [4, { 50: 'outline' }, '40 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [6, { 30: 'outline' }, '40 > 30: 30 is outlined'],
        [7, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [8, { 40: 'lit' }, '40 is the value: it fills'],
        [11, relayout(tree('20@0,2 30@1,1 50@3,0 60@4,2 70@5,1 80@6,2', '30→20 50→30 50→70 70→60 70→80'), { 30: 'outline', 50: 'outline', '50→30': 'lit' }), 'free(node): 40 and 30’s edge to it disappear'],
        [37, { 30: 'plain' }, 'back up at 30: 30 turns plain'],
        [37, { 50: 'plain', '50→30': 'plain' }, 'back up at 50: 50 and its edges turn plain'],
        [37, restingTree(after), 'a last step, marking no new line: the tree re-lays out, every node right of 40’s spot moving one column left'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a node with only a left child: 30 is freed on line 15, 50’s edge still points at its spot after turning plain, then 20 moves up', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 70, 60, 80]);
    const after = bstOf([50, 20, 70, 60, 80]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(30), after, [
      ...walk(restingTree(start), [
        [4, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [8, { 30: 'lit' }, '30 is the value: it fills'],
        [15, relayout(tree('20@0,2 50@2,0 60@3,2 70@4,1 80@5,2', '50→·1,1 50→70 70→60 70→80'), { 50: 'outline', '50→·1,1': 'lit' }), 'free(node) with no right child: 30 and its edge to 20 disappear; 50’s lit edge still points at where 30 was'],
        [37, { 50: 'plain', '50→·1,1': 'plain' }, 'back up at 50: 50 and its edges turn plain, the left one still pointing at the empty spot'],
        [37, restingTree(after), 'a last step: 20 moves up into 30’s place and 50’s edge reaches it'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a node with only a right child: 30 is freed on line 11, 50’s edge still points at its spot, then 40 moves up', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 40, 70, 60, 80]);
    const after = bstOf([50, 40, 70, 60, 80]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(30), after, [
      ...walk(restingTree(start), [
        [4, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [8, { 30: 'lit' }, '30 is the value: it fills'],
        [11, relayout(tree('40@1,2 50@2,0 60@3,2 70@4,1 80@5,2', '50→·0,1 50→70 70→60 70→80'), { 50: 'outline', '50→·0,1': 'lit' }), 'free(node) with no left child: 30 and its edge to 40 disappear; 50’s lit edge still points at where 30 was'],
        [37, { 50: 'plain', '50→·0,1': 'plain' }, 'back up at 50: 50 and its edges turn plain, the left one still pointing at the empty spot'],
        [37, restingTree(after), 'a last step: 40 moves up into 30’s place'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root as the only node: it fills, then disappears on line 11', async ({ page, visualiser }) => {
    const checks = await checkDelete(new AvlPage(page, visualiser), bstOf([50]), remove(50), undefined, [
      ...walk(restingTree(bstOf([50])), [
        [8, { 50: 'lit' }, '50 is the value: it fills'],
        [11, tree('', ''), 'free(node): it disappears, and nothing is left to draw'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root with only a left child: it is freed on line 15, then a last step on line 15 moves 30 up to the root', async ({ page, visualiser }) => {
    const checks = await checkDelete(new AvlPage(page, visualiser), bstOf([50, 30]), remove(50), bstOf([30]), [
      ...walk(restingTree(bstOf([50, 30])), [
        [8, { 50: 'lit' }, '50 is the value: it fills'],
        [15, tree('30@0,1', ''), 'free(node): 50 and its edge disappear'],
        [15, restingTree(bstOf([30])), 'a last step, marking no new line: 30 moves up to the root'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root with only a right child: it is freed on line 11, then a last step on line 11 moves 70 up to the root', async ({ page, visualiser }) => {
    const checks = await checkDelete(new AvlPage(page, visualiser), bstOf([50, 70]), remove(50), bstOf([70]), [
      ...walk(restingTree(bstOf([50, 70])), [
        [8, { 50: 'lit' }, '50 is the value: it fills'],
        [11, tree('70@1,1', ''), 'free(node): 50 and its edge disappear'],
        [11, restingTree(bstOf([70])), 'a last step, marking no new line: 70 moves up and left to the root'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a node with two children, the successor its right child: 30 fades to 40, the second walk changes nothing, and 40 is freed', async ({ page, visualiser }) => {
    const after = bstOf([50, 40, 20, 70, 60, 80]);
    const checks = await checkDelete(new AvlPage(page, visualiser), FULL, remove(30), after, [
      ...walk(AT_REST, [
        [4, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [8, { 30: 'lit' }, '30 is the value: it fills'],
        [18, { 40: 'lit' }, 'find_min(node->right): 40 has no left child, so it is the successor and fills'],
        [
          19,
          relayout(tree('20@0,2 40#1@1,1 40#2@2,2 50@3,0 60@4,2 70@5,1 80@6,2', '40#1→20 40#1→40#2 50→40#1 50→70 70→60 70→80'), { '40#1': 'lit', '40#2': 'lit', 50: 'outline', '50→40#1': 'lit' }),
          'node->value = successor->value: 30’s number fades to 40',
        ],
        [20, { '40#1→40#2': 'lit' }, 'node->right = delete(...): its right edge lights'],
        [8, {}, 'the second walk reaches the successor at once, already filled: nothing drawn changes'],
        [11, relayout(tree('20@0,2 40@1,1 50@3,0 60@4,2 70@5,1 80@6,2', '40→20 50→40 50→70 70→60 70→80'), { 40: 'lit', 50: 'outline', '50→40': 'lit' }), 'free(node): the successor and the edge to it disappear'],
        [37, { 40: 'plain' }, 'back up at the node now showing 40: it turns plain'],
        [37, { 50: 'plain', '50→40': 'plain' }, 'back up at 50: 50 and its edges turn plain'],
        [37, restingTree(after), 'a last step re-lays out the tree, every node right of 40 moving one column left'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root with two children: the walk to 60, 50 fades to 60, a second walk down 70 to 60 changes nothing, then 60 is freed', async ({ page, visualiser }) => {
    const after = bstOf([60, 30, 20, 40, 70, 80]);
    const checks = await checkDelete(new AvlPage(page, visualiser), FULL, remove(50), after, [
      ...walk(AT_REST, [
        [8, { 50: 'lit' }, '50 is the value: it fills'],
        [18, { 70: 'outline', '70→60': 'lit' }, 'find_min(node->right): 70 is outlined and its left edge lights'],
        [18, { 60: 'lit' }, '60 has no left child: it is the successor and fills'],
        [
          19,
          relayout(tree('20@0,2 30@1,1 40@2,2 60#1@3,0 60#2@4,2 70@5,1 80@6,2', '30→20 30→40 60#1→30 60#1→70 70→60#2 70→80'), { '60#1': 'lit', '60#2': 'lit', 70: 'outline', '70→60#2': 'lit' }),
          'node->value = successor->value: the root’s number fades to 60',
        ],
        [20, { '60#1→70': 'lit' }, 'node->right = delete(...): the root’s right edge lights'],
        [4, {}, 'the second walk: 60 < 70 at 70, already outlined, so nothing drawn changes'],
        [5, {}, '70’s left edge, already lit: nothing drawn changes'],
        [8, {}, 'the successor, already filled: nothing drawn changes'],
        [11, relayout(tree('20@0,2 30@1,1 40@2,2 60@3,0 70@5,1 80@6,2', '30→20 30→40 60→30 60→70 70→80'), { 60: 'lit', 70: 'outline', '60→70': 'lit' }), 'free(node): the successor and 70’s edge to it disappear'],
        [37, { 70: 'plain' }, 'back up at 70: it turns plain'],
        [37, { 60: 'plain', '60→70': 'plain' }, 'back up at the root: it and its edges turn plain'],
        [37, restingTree(after), 'a last step re-lays out the tree: 70 and 80 move one column left'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root with two children, the successor 60 with a right child 65: 60 is freed on line 11 leaving 65 and 70’s lit edge in place, then 65 moves up', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 40, 70, 60, 65, 80]);
    const after = bstOf([60, 30, 20, 40, 70, 65, 80]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(50), after, [
      ...walk(restingTree(start), [
        [8, { 50: 'lit' }, '50 is the value: it fills'],
        [18, { 70: 'outline', '70→60': 'lit' }, 'find_min(node->right): 70 is outlined and its left edge lights'],
        [18, { 60: 'lit' }, '60 has no left child: it is the successor and fills'],
        [
          19,
          relayout(tree('20@0,2 30@1,1 40@2,2 60#1@3,0 60#2@4,2 65@5,3 70@6,1 80@7,2', '30→20 30→40 60#1→30 60#1→70 60#2→65 70→60#2 70→80'), { '60#1': 'lit', '60#2': 'lit', 70: 'outline', '70→60#2': 'lit' }),
          'node->value = successor->value: the root’s number fades to 60',
        ],
        [20, { '60#1→70': 'lit' }, 'node->right = delete(...): the root’s right edge lights'],
        [4, {}, 'the second walk: 60 < 70 at 70, already outlined, so nothing drawn changes'],
        [5, {}, '70’s left edge, already lit: nothing drawn changes'],
        [8, {}, 'the successor, already filled: nothing drawn changes'],
        [
          11,
          relayout(tree('20@0,2 30@1,1 40@2,2 60@3,0 65@5,3 70@6,1 80@7,2', '30→20 30→40 60→30 60→70 70→·4,2 70→80'), { 60: 'lit', 70: 'outline', '60→70': 'lit', '70→·4,2': 'lit' }),
          'free(node) with no left child: the successor and its edge to 65 disappear; 65 stays where it was, and 70’s lit edge still points at the successor’s empty spot',
        ],
        [37, { 70: 'plain', '70→·4,2': 'plain' }, 'back up at 70: 70 and its edges turn plain, the left one still pointing at the empty spot'],
        [37, { 60: 'plain', '60→70': 'plain' }, 'back up at the root: it and its edges turn plain'],
        [37, restingTree(after), 'a last step re-lays out the tree: 65 moves up into the successor’s spot, 70’s edge reaching it, and 70 and 80 move one column left'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a missing value past a missing right child: line 3 turns everything plain, then 40, 30 and 50 each get a line 37 step that changes nothing', async ({ page, visualiser }) => {
    const checks = await checkDelete(new AvlPage(page, visualiser), FULL, remove(45), FULL, [
      ...walk(AT_REST, [
        [4, { 50: 'outline' }, '45 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [6, { 30: 'outline' }, '45 > 30: 30 is outlined'],
        [7, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [6, { 40: 'outline' }, '45 > 40: 40 is outlined; it has no right child, so no edge lights'],
        [3, AT_REST, 'node == NULL, return node: everything turns plain'],
        [37, {}, 'back up at 40: line 37, nothing drawn changes'],
        [37, {}, 'back up at 30: nothing drawn changes'],
        [37, {}, 'back up at 50: nothing drawn changes, and the run ends with no re-layout'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a missing value past a missing left child: line 3 straight after line 4, then three line 37 steps that change nothing', async ({ page, visualiser }) => {
    const checks = await checkDelete(new AvlPage(page, visualiser), FULL, remove(15), FULL, [
      ...walk(AT_REST, [
        [4, { 50: 'outline' }, '15 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [4, { 30: 'outline' }, '15 < 30: 30 is outlined'],
        [5, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [4, { 20: 'outline' }, '15 < 20: 20 is outlined; it has no left child, so no edge lights'],
        [3, AT_REST, 'node == NULL, return node: everything turns plain'],
        [37, {}, 'back up at 20: nothing drawn changes'],
        [37, {}, 'back up at 30: nothing drawn changes'],
        [37, {}, 'back up at 50: nothing drawn changes'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('an empty tree: one step on line 3, with nothing drawn', async ({ page, visualiser }) => {
    const checks = await checkDelete(new AvlPage(page, visualiser), undefined, remove(10), undefined, [...walk(tree('', ''), [[3, {}, 'node == NULL, return node']])]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});
