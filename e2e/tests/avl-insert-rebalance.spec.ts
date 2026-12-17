import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { relayout, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { AvlPage, checkAvlRun, describeAvlRun } from '../support/avl-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Insert on the AVL tree visualiser when a node goes out of balance, stepped one Next step at a time from the start
 * at 5×, comparing the code line and the whole tree after every step (`describeTreeView`'s notation, see
 * tree-notation.ts and avl-insert.spec.ts). Every step was read from today's build, and is checked to draw nothing
 * off today's layout and to keep the tree on screen; the tree left is checked to hold the values expected and to be
 * a valid AVL tree (`checkAvlRun`).
 *
 * The C shown: 13 `if (balance > 1)`, 14 `if (value > node->left->value)`, 15 `node->left = rotate_left(...)`, 16
 * `return rotate_right(node)`, 17 `else if (balance < -1)`, 18 `if (value < node->right->value)`, 19 `node->right =
 * rotate_right(...)`, 20 `return rotate_left(node)`, 21 `} else {`, 22 `return node`. The walk down, the new node and
 * each balanced ancestor on the way back up go as in avl-insert.spec.ts (lines 4 to 7, 3, 21 and 22). The first
 * node out of balance fills (13 when it leans left, 17 when it leans right). Left-left and right-right are one
 * rotation; left-right and right-left first fill the child (14 or 18) and rotate it (15 or 19), then rotate the node
 * (16 or 20). Each rotation is one step, marking the line of its call: the tree re-lays out with the rotated subtree
 * in its new shape, and the rotated subtree's nodes and edges turn plain, while the nodes above keep their colours
 * and the parent's lit edge now reaches the subtree's new root. After a rotation below the root, the walk carries on
 * up through the ancestors above it, each on lines 21 and 22; after one at the root, the run ends. What moves inside
 * a rotation's step before the tree re-lays out is watched frame by frame in avl-frames.spec.ts.
 */

const insert = (value: number): BstOperation => ({ command: 'insert', args: [value] });

/** Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against `expected` (`checkAvlRun`). */
const checkInsert = async (avl: AvlPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeAvlRun(preorderOf(start), operation);
  const steps = await avl.stepThrough(start, operation, expected.length, after, ctx);
  return checkAvlRun(steps, expected, after, ctx);
};

test.describe('insert on the AVL tree, left-left and right-right: one rotation', () => {
  test.use({ viewport: WIDE });

  test('left-left at the root: 30 fills on line 13, then one step on line 16 rotates right, re-laying out with 20 at the root, all plain', async ({ page, visualiser }) => {
    const start = bstOf([30, 20]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(10), bstOf([20, 10, 30]), [
      ...walk(restingTree(start), [
        [4, { 30: 'outline' }, '10 < 30: 30 is outlined'],
        [5, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [4, { 20: 'outline' }, '10 < 20: 20 is outlined'],
        [5, relayout(tree('20@0,1 30@1,0', '20→↙ 30→20'), { 20: 'outline', 30: 'outline', '20→↙': 'lit', '30→20': 'lit' }), '20’s left edge lights, pointing at the stub'],
        [3, relayout(tree('10@0,2 20@1,1 30@2,0', '20→10 30→20'), { 10: 'lit', 20: 'outline', 30: 'outline', '20→10': 'lit', '30→20': 'lit' }), '10 appears lit under 20'],
        [3, { 10: 'plain' }, '10 turns plain'],
        [21, { 20: 'lit' }, 'back up at 20, balance 1: 20 fills'],
        [22, { 20: 'plain', '20→10': 'plain' }, '20 and its edge to 10 turn plain'],
        [13, { 30: 'lit' }, 'balance > 1 at 30: 30 fills'],
        [16, restingTree(bstOf([20, 10, 30])), 'return rotate_right(node): 20 becomes the root, 30 its right child, and everything turns plain, in one step'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left-left at the root with an inner subtree: 30 moves from 20 to 40 in the rotation, and both 10 and 20 take their lines 21 and 22 first', async ({ page, visualiser }) => {
    const start = bstOf([40, 20, 10, 30, 50]);
    const after = bstOf([20, 10, 5, 40, 30, 50]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(5), after, [
      ...walk(restingTree(start), [
        [4, { 40: 'outline' }, '5 < 40: 40 is outlined'],
        [5, { '40→20': 'lit' }, 'the edge to 20 lights'],
        [4, { 20: 'outline' }, '5 < 20: 20 is outlined'],
        [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
        [4, { 10: 'outline' }, '5 < 10: 10 is outlined'],
        [
          5,
          relayout(tree('10@0,2 20@1,1 30@2,2 40@3,0 50@4,1', '10→↙ 20→10 20→30 40→20 40→50'), { 10: 'outline', 20: 'outline', 40: 'outline', '10→↙': 'lit', '20→10': 'lit', '40→20': 'lit' }),
          '10’s left edge lights, pointing at the stub',
        ],
        [
          3,
          relayout(tree('5@0,3 10@1,2 20@2,1 30@3,2 40@4,0 50@5,1', '10→5 20→10 20→30 40→20 40→50'), { 5: 'lit', 10: 'outline', 20: 'outline', 40: 'outline', '10→5': 'lit', '20→10': 'lit', '40→20': 'lit' }),
          '5 appears lit under 10, every node moving one column right',
        ],
        [3, { 5: 'plain' }, '5 turns plain'],
        [21, { 10: 'lit' }, 'back up at 10: 10 fills'],
        [22, { 10: 'plain', '10→5': 'plain' }, '10 turns plain'],
        [21, { 20: 'lit' }, 'back up at 20, balance 1: 20 fills'],
        [22, { 20: 'plain', '20→10': 'plain' }, '20 turns plain'],
        [13, { 40: 'lit' }, 'balance > 1 at 40: 40 fills'],
        [16, restingTree(after), 'return rotate_right(node): 20 becomes the root, 30 moves across to be 40’s left child, and everything turns plain, in one step'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left-left lower down: the rotation at 30 re-lays out the tree while 50 stays outlined, then 50 takes lines 21 and 22', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 70, 60, 80]);
    const after = bstOf([50, 20, 10, 30, 70, 60, 80]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(10), after, [
      ...walk(restingTree(start), [
        [4, { 50: 'outline' }, '10 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [4, { 30: 'outline' }, '10 < 30: 30 is outlined'],
        [5, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [4, { 20: 'outline' }, '10 < 20: 20 is outlined'],
        [
          5,
          relayout(tree('20@0,2 30@1,1 50@2,0 60@3,2 70@4,1 80@5,2', '20→↙ 30→20 50→30 50→70 70→60 70→80'), { 20: 'outline', 30: 'outline', 50: 'outline', '20→↙': 'lit', '30→20': 'lit', '50→30': 'lit' }),
          '20’s left edge lights, pointing at the stub',
        ],
        [
          3,
          relayout(tree('10@0,3 20@1,2 30@2,1 50@3,0 60@4,2 70@5,1 80@6,2', '20→10 30→20 50→30 50→70 70→60 70→80'), {
            10: 'lit',
            20: 'outline',
            30: 'outline',
            50: 'outline',
            '20→10': 'lit',
            '30→20': 'lit',
            '50→30': 'lit',
          }),
          '10 appears lit under 20',
        ],
        [3, { 10: 'plain' }, '10 turns plain'],
        [21, { 20: 'lit' }, 'back up at 20: 20 fills'],
        [22, { 20: 'plain', '20→10': 'plain' }, '20 turns plain'],
        [13, { 30: 'lit' }, 'balance > 1 at 30: 30 fills'],
        [16, relayout(restingTree(after), { 50: 'outline', '50→20': 'lit' }), 'return rotate_right(node): 20 takes 30’s place under 50 and the subtree turns plain; 50 stays outlined, its lit edge now reaching 20'],
        [21, { 50: 'lit' }, 'the walk carries on up: 50, balance 1, fills'],
        [22, { 50: 'plain', '50→20': 'plain' }, '50 and its edges turn plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left-left two levels down: after the rotation at 20, both 30 and 50 take lines 21 and 22 on the way up', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 10, 40, 70, 60, 80, 90]);
    const after = bstOf([50, 30, 10, 5, 20, 40, 70, 60, 80, 90]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(5), after, [
      ...walk(restingTree(start), [
        [4, { 50: 'outline' }, '5 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [4, { 30: 'outline' }, '5 < 30: 30 is outlined'],
        [5, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [4, { 20: 'outline' }, '5 < 20: 20 is outlined'],
        [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
        [4, { 10: 'outline' }, '5 < 10: 10 is outlined'],
        [
          5,
          relayout(tree('10@0,3 20@1,2 30@2,1 40@3,2 50@4,0 60@5,2 70@6,1 80@7,2 90@8,3', '10→↙ 20→10 30→20 30→40 50→30 50→70 70→60 70→80 80→90'), {
            10: 'outline',
            20: 'outline',
            30: 'outline',
            50: 'outline',
            '10→↙': 'lit',
            '20→10': 'lit',
            '30→20': 'lit',
            '50→30': 'lit',
          }),
          '10’s left edge lights, pointing at the stub',
        ],
        [
          3,
          relayout(tree('5@0,4 10@1,3 20@2,2 30@3,1 40@4,2 50@5,0 60@6,2 70@7,1 80@8,2 90@9,3', '10→5 20→10 30→20 30→40 50→30 50→70 70→60 70→80 80→90'), {
            5: 'lit',
            10: 'outline',
            20: 'outline',
            30: 'outline',
            50: 'outline',
            '10→5': 'lit',
            '20→10': 'lit',
            '30→20': 'lit',
            '50→30': 'lit',
          }),
          '5 appears lit under 10',
        ],
        [3, { 5: 'plain' }, '5 turns plain'],
        [21, { 10: 'lit' }, 'back up at 10: 10 fills'],
        [22, { 10: 'plain', '10→5': 'plain' }, '10 turns plain'],
        [13, { 20: 'lit' }, 'balance > 1 at 20: 20 fills'],
        [16, relayout(restingTree(after), { 30: 'outline', 50: 'outline', '30→10': 'lit', '50→30': 'lit' }), 'rotate_right at 20: 10 takes its place under 30; 30 and 50 stay outlined, 30’s lit edge now reaching 10'],
        [21, { 30: 'lit' }, 'the walk carries on up: 30 fills'],
        [22, { 30: 'plain', '30→10': 'plain' }, '30 and its edges turn plain'],
        [21, { 50: 'lit' }, '50 fills'],
        [22, { 50: 'plain', '50→30': 'plain' }, '50 and its edges turn plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-right at the root: 10 fills on line 17, then one step on line 20 rotates left, with 20 at the root, all plain', async ({ page, visualiser }) => {
    const start = bstOf([10, 20]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(30), bstOf([20, 10, 30]), [
      ...walk(restingTree(start), [
        [6, { 10: 'outline' }, '30 > 10: 10 is outlined'],
        [7, { '10→20': 'lit' }, 'the edge to 20 lights'],
        [6, { 20: 'outline' }, '30 > 20: 20 is outlined'],
        [7, relayout(tree('10@0,0 20@1,1', '10→20 20→↘'), { 10: 'outline', 20: 'outline', '10→20': 'lit', '20→↘': 'lit' }), '20’s right edge lights, pointing at the stub'],
        [3, relayout(tree('10@0,0 20@1,1 30@2,2', '10→20 20→30'), { 10: 'outline', 20: 'outline', 30: 'lit', '10→20': 'lit', '20→30': 'lit' }), '30 appears lit under 20'],
        [3, { 30: 'plain' }, '30 turns plain'],
        [21, { 20: 'lit' }, 'back up at 20: 20 fills'],
        [22, { 20: 'plain', '20→30': 'plain' }, '20 turns plain'],
        [17, { 10: 'lit' }, 'balance < -1 at 10: 10 fills'],
        [20, restingTree(bstOf([20, 10, 30])), 'return rotate_left(node): 20 becomes the root and everything turns plain, in one step'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-right at the root with an inner subtree: 30 moves from 40 to 20 in the rotation', async ({ page, visualiser }) => {
    const start = bstOf([20, 10, 40, 30, 50]);
    const after = bstOf([40, 20, 10, 30, 50, 60]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(60), after, [
      ...walk(restingTree(start), [
        [6, { 20: 'outline' }, '60 > 20: 20 is outlined'],
        [7, { '20→40': 'lit' }, 'the edge to 40 lights'],
        [6, { 40: 'outline' }, '60 > 40: 40 is outlined'],
        [7, { '40→50': 'lit' }, 'the edge to 50 lights'],
        [6, { 50: 'outline' }, '60 > 50: 50 is outlined'],
        [
          7,
          relayout(tree('10@0,1 20@1,0 30@2,2 40@3,1 50@4,2', '20→10 20→40 40→30 40→50 50→↘'), { 20: 'outline', 40: 'outline', 50: 'outline', '20→40': 'lit', '40→50': 'lit', '50→↘': 'lit' }),
          '50’s right edge lights, pointing at the stub',
        ],
        [
          3,
          relayout(tree('10@0,1 20@1,0 30@2,2 40@3,1 50@4,2 60@5,3', '20→10 20→40 40→30 40→50 50→60'), { 20: 'outline', 40: 'outline', 50: 'outline', 60: 'lit', '20→40': 'lit', '40→50': 'lit', '50→60': 'lit' }),
          '60 appears lit under 50',
        ],
        [3, { 60: 'plain' }, '60 turns plain'],
        [21, { 50: 'lit' }, 'back up at 50: 50 fills'],
        [22, { 50: 'plain', '50→60': 'plain' }, '50 turns plain'],
        [21, { 40: 'lit' }, 'back up at 40, balance -1: 40 fills'],
        [22, { 40: 'plain', '40→50': 'plain' }, '40 turns plain'],
        [17, { 20: 'lit' }, 'balance < -1 at 20: 20 fills'],
        [20, restingTree(after), 'return rotate_left(node): 40 becomes the root, 30 moves across to be 20’s right child, and everything turns plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-right lower down: the rotation at 70 re-lays out the tree while 50 stays outlined, then 50 takes lines 21 and 22', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 40, 70, 80]);
    const after = bstOf([50, 30, 20, 40, 80, 70, 90]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(90), after, [
      ...walk(restingTree(start), [
        [6, { 50: 'outline' }, '90 > 50: 50 is outlined'],
        [7, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [6, { 70: 'outline' }, '90 > 70: 70 is outlined'],
        [7, { '70→80': 'lit' }, 'the edge to 80 lights'],
        [6, { 80: 'outline' }, '90 > 80: 80 is outlined'],
        [
          7,
          relayout(tree('20@0,2 30@1,1 40@2,2 50@3,0 70@4,1 80@5,2', '30→20 30→40 50→30 50→70 70→80 80→↘'), { 50: 'outline', 70: 'outline', 80: 'outline', '50→70': 'lit', '70→80': 'lit', '80→↘': 'lit' }),
          '80’s right edge lights, pointing at the stub',
        ],
        [
          3,
          relayout(tree('20@0,2 30@1,1 40@2,2 50@3,0 70@4,1 80@5,2 90@6,3', '30→20 30→40 50→30 50→70 70→80 80→90'), {
            50: 'outline',
            70: 'outline',
            80: 'outline',
            90: 'lit',
            '50→70': 'lit',
            '70→80': 'lit',
            '80→90': 'lit',
          }),
          '90 appears lit under 80',
        ],
        [3, { 90: 'plain' }, '90 turns plain'],
        [21, { 80: 'lit' }, 'back up at 80: 80 fills'],
        [22, { 80: 'plain', '80→90': 'plain' }, '80 turns plain'],
        [17, { 70: 'lit' }, 'balance < -1 at 70: 70 fills'],
        [20, relayout(restingTree(after), { 50: 'outline', '50→80': 'lit' }), 'return rotate_left(node): 80 takes 70’s place under 50 and the subtree turns plain; 50 stays outlined, its lit edge now reaching 80'],
        [21, { 50: 'lit' }, 'the walk carries on up: 50 fills'],
        [22, { 50: 'plain', '50→80': 'plain' }, '50 and its edges turn plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});
