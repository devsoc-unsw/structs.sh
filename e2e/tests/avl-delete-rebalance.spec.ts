import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { relayout, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { AvlPage, checkAvlRun, describeAvlRun } from '../support/avl-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Delete on the AVL tree visualiser when a node goes out of balance, stepped one Next step at a time from the start
 * at 5× and compared after every step as in avl-delete.spec.ts, whose comment gives the notation and the first C
 * lines. Every step was read from today's build, and is checked to draw nothing off today's layout and to keep the
 * tree on screen; the tree left is checked to hold the values expected and to be a valid AVL tree (`checkAvlRun`).
 *
 * The C shown for rebalancing: 26 `if (balance > 1)`, 27 `if (get_balance(node->left) < 0)`, 28 `node->left =
 * rotate_left(...)`, 30 `return rotate_right(node)`, 31 `else if (balance < -1)`, 32 `if (get_balance(node->right) >
 * 0)`, 33 `node->right = rotate_right(...)`, 35 `return rotate_left(node)`, 37 `return node`. After the node is
 * freed, the first ancestor out of balance fills (26 when it leans left, 31 when it leans right). Left-left and
 * right-right, including a sibling whose balance is 0, are one rotation; left-right and right-left first fill the
 * child (27 or 32) and rotate it (28 or 33). Each rotation is one step, marking the line of its call: the whole tree
 * re-lays out, and the rotated subtree turns plain while the nodes above it keep their colours. The walk then carries
 * on up, each ancestor still in balance turning plain on line 37, and a rotation higher up is a step of its own
 * again. The run ends with the step every delete ends with, which re-lays out the tree again and marks no new line:
 * after a rotation it changes nothing drawn.
 */

const remove = (value: number): BstOperation => ({ command: 'delete', args: [value] });

/** Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against `expected` (`checkAvlRun`). */
const checkDelete = async (avl: AvlPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeAvlRun(preorderOf(start), operation);
  const steps = await avl.stepThrough(start, operation, expected.length, after, ctx);
  return checkAvlRun(steps, expected, after, ctx);
};

test.describe('delete on the AVL tree, with a rebalance', () => {
  test.use({ viewport: WIDE });

  test('left-left at the root: 30 fills on line 26, rotates right on line 30, and a last step on line 30 changes nothing', async ({ page, visualiser }) => {
    const start = bstOf([30, 20, 10, 40]);
    const after = bstOf([20, 10, 30]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(40), after, [
      ...walk(restingTree(start), [
        [6, { 30: 'outline' }, '40 > 30: 30 is outlined'],
        [7, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [8, { 40: 'lit' }, '40 is the value: it fills'],
        [11, relayout(tree('10@0,2 20@1,1 30@2,0', '20→10 30→20'), { 30: 'outline' }), 'free(node): 40 and 30’s edge to it disappear'],
        [26, { 30: 'lit' }, 'back up at 30, balance > 1 (its left child leans left, balance 1): 30 fills'],
        [30, restingTree(after), 'return rotate_right(node): 20 becomes the root and everything turns plain, in one step'],
        [30, {}, 'the last step re-lays out the tree again: nothing drawn changes'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left-left where the sibling’s balance is 0: one rotation, not two, with 25 moving across to 30', async ({ page, visualiser }) => {
    const start = bstOf([30, 20, 10, 25, 40]);
    const after = bstOf([20, 10, 30, 25]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(40), after, [
      ...walk(restingTree(start), [
        [6, { 30: 'outline' }, '40 > 30: 30 is outlined'],
        [7, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [8, { 40: 'lit' }, '40 is the value: it fills'],
        [11, relayout(tree('10@0,2 20@1,1 25@2,2 30@3,0', '20→10 20→25 30→20'), { 30: 'outline' }), 'free(node): 40 and 30’s edge to it disappear'],
        [26, { 30: 'lit' }, 'balance > 1 at 30, and get_balance(node->left) is 0, not below 0: 30 fills, and 20 doesn’t'],
        [30, restingTree(after), 'return rotate_right(node): 20 becomes the root and 25 moves across to be 30’s left child, all plain'],
        [30, {}, 'the last step changes nothing drawn'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left-right at the root: 30 fills on 26, 10 on 27, 10 rotates left on 28, then 30 rotates right on 30', async ({ page, visualiser }) => {
    const start = bstOf([30, 10, 20, 40]);
    const after = bstOf([20, 10, 30]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(40), after, [
      ...walk(restingTree(start), [
        [6, { 30: 'outline' }, '40 > 30: 30 is outlined'],
        [7, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [8, { 40: 'lit' }, '40 is the value: it fills'],
        [11, relayout(tree('10@0,1 20@1,2 30@2,0', '10→20 30→10'), { 30: 'outline' }), 'free(node): 40 and 30’s edge to it disappear'],
        [26, { 30: 'lit' }, 'back up at 30, balance > 1: 30 fills'],
        [27, { 10: 'lit' }, 'get_balance(node->left) < 0: the child 10 fills'],
        [28, relayout(tree('10@0,2 20@1,1 30@2,0', '20→10 30→20'), { 30: 'lit' }), 'node->left = rotate_left(node->left): 20 takes 10’s place with 10 below it, both plain; 30 stays filled'],
        [30, restingTree(after), 'return rotate_right(node): 20 becomes the root and everything turns plain'],
        [30, {}, 'the last step changes nothing drawn'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-right at the root: 20 fills on line 31, rotates left on line 35, and a last step on line 35 changes nothing', async ({ page, visualiser }) => {
    const start = bstOf([20, 10, 30, 40]);
    const after = bstOf([30, 20, 40]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(10), after, [
      ...walk(restingTree(start), [
        [4, { 20: 'outline' }, '10 < 20: 20 is outlined'],
        [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
        [8, { 10: 'lit' }, '10 is the value: it fills'],
        [11, relayout(tree('20@1,0 30@2,1 40@3,2', '20→30 30→40'), { 20: 'outline' }), 'free(node): 10 and 20’s edge to it disappear'],
        [31, { 20: 'lit' }, 'back up at 20, balance < -1: 20 fills'],
        [35, restingTree(after), 'return rotate_left(node): 30 becomes the root and everything turns plain, in one step'],
        [35, {}, 'the last step changes nothing drawn'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-right where the sibling’s balance is 0: one rotation, with 25 moving across to 20', async ({ page, visualiser }) => {
    const start = bstOf([20, 10, 30, 25, 40]);
    const after = bstOf([30, 20, 25, 40]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(10), after, [
      ...walk(restingTree(start), [
        [4, { 20: 'outline' }, '10 < 20: 20 is outlined'],
        [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
        [8, { 10: 'lit' }, '10 is the value: it fills'],
        [11, relayout(tree('20@1,0 25@2,2 30@3,1 40@4,2', '20→30 30→25 30→40'), { 20: 'outline' }), 'free(node): 10 and 20’s edge to it disappear'],
        [31, { 20: 'lit' }, 'balance < -1 at 20, and get_balance(node->right) is 0, not above 0: 20 fills, and 30 doesn’t'],
        [35, restingTree(after), 'return rotate_left(node): 30 becomes the root and 25 moves across to be 20’s right child, all plain'],
        [35, {}, 'the last step changes nothing drawn'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-left at the root: 20 fills on 31, 40 on 32, 40 rotates right on 33, then 20 rotates left on 35', async ({ page, visualiser }) => {
    const start = bstOf([20, 10, 40, 30]);
    const after = bstOf([30, 20, 40]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(10), after, [
      ...walk(restingTree(start), [
        [4, { 20: 'outline' }, '10 < 20: 20 is outlined'],
        [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
        [8, { 10: 'lit' }, '10 is the value: it fills'],
        [11, relayout(tree('20@1,0 30@2,2 40@3,1', '20→40 40→30'), { 20: 'outline' }), 'free(node): 10 and 20’s edge to it disappear'],
        [31, { 20: 'lit' }, 'back up at 20, balance < -1: 20 fills'],
        [32, { 40: 'lit' }, 'get_balance(node->right) > 0: the child 40 fills'],
        [33, relayout(tree('20@0,0 30@1,1 40@2,2', '20→30 30→40'), { 20: 'lit' }), 'node->right = rotate_right(node->right): 30 takes 40’s place with 40 below it, both plain, and the tree re-lays out; 20 stays filled'],
        [35, restingTree(after), 'return rotate_left(node): 30 becomes the root and everything turns plain'],
        [35, {}, 'the last step changes nothing drawn'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-right below the root: the rotation at 20 re-lays out the whole tree while 50 stays outlined, then 50 turns plain on line 37', async ({ page, visualiser }) => {
    const start = bstOf([50, 20, 10, 30, 40, 70, 60, 80, 90]);
    const after = bstOf([50, 30, 20, 40, 70, 60, 80, 90]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(10), after, [
      ...walk(restingTree(start), [
        [4, { 50: 'outline' }, '10 < 50: 50 is outlined'],
        [5, { '50→20': 'lit' }, 'the edge to 20 lights'],
        [4, { 20: 'outline' }, '10 < 20: 20 is outlined'],
        [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
        [8, { 10: 'lit' }, '10 is the value: it fills'],
        [
          11,
          relayout(tree('20@1,1 30@2,2 40@3,3 50@4,0 60@5,2 70@6,1 80@7,2 90@8,3', '20→30 30→40 50→20 50→70 70→60 70→80 80→90'), { 20: 'outline', 50: 'outline', '50→20': 'lit' }),
          'free(node): 10 and 20’s edge to it disappear',
        ],
        [31, { 20: 'lit' }, 'back up at 20, balance < -1: 20 fills'],
        [35, relayout(restingTree(after), { 50: 'outline', '50→30': 'lit' }), 'rotate_left at 20: the whole tree re-lays out with 30 in 20’s place, the subtree plain; 50 stays outlined, its lit edge now reaching 30'],
        [37, { 50: 'plain', '50→30': 'plain' }, 'back up at 50, in balance: 50 and its edges turn plain'],
        [37, {}, 'the last step re-lays out the tree again: nothing drawn changes'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a delete that rebalances two ancestors: 55 rotates right on line 30, then the root 40 fills and rotates right on line 30', async ({ page, visualiser }) => {
    const start = bstOf([40, 25, 15, 10, 5, 20, 35, 30, 55, 50, 45, 60]);
    const after = bstOf([25, 15, 10, 5, 20, 40, 35, 30, 50, 45, 55]);
    const checks = await checkDelete(new AvlPage(page, visualiser), start, remove(60), after, [
      ...walk(restingTree(start), [
        [6, { 40: 'outline' }, '60 > 40: 40 is outlined'],
        [7, { '40→55': 'lit' }, 'the edge to 55 lights'],
        [6, { 55: 'outline' }, '60 > 55: 55 is outlined'],
        [7, { '55→60': 'lit' }, 'the edge to 60 lights'],
        [8, { 60: 'lit' }, '60 is the value: it fills'],
        [
          11,
          relayout(tree('5@0,4 10@1,3 15@2,2 20@3,3 25@4,1 30@5,3 35@6,2 40@7,0 45@8,3 50@9,2 55@10,1', '10→5 15→10 15→20 25→15 25→35 35→30 40→25 40→55 50→45 55→50'), {
            40: 'outline',
            55: 'outline',
            '40→55': 'lit',
          }),
          'free(node): 60 and 55’s edge to it disappear',
        ],
        [26, { 55: 'lit' }, 'back up at 55, balance > 1: 55 fills'],
        [
          30,
          relayout(tree('5@0,4 10@1,3 15@2,2 20@3,3 25@4,1 30@5,3 35@6,2 40@7,0 45@8,2 50@9,1 55@10,2', '10→5 15→10 15→20 25→15 25→35 35→30 40→25 40→50 50→45 50→55'), {
            40: 'outline',
            '40→50': 'lit',
          }),
          'rotate_right at 55: 50 takes its place under 40, the subtree plain; 40 stays outlined, its lit edge now reaching 50',
        ],
        [26, { 40: 'lit' }, 'back up at the root 40, now leaning left by 2: 40 fills'],
        [30, restingTree(after), 'rotate_right at 40: 25 becomes the root, 35 moves across to be 40’s left child, and everything turns plain'],
        [30, {}, 'the last step changes nothing drawn'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});
