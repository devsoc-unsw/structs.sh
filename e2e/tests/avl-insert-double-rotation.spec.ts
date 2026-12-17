import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { relayout, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { AvlPage, checkAvlRun, describeAvlRun } from '../support/avl-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Insert on the AVL tree visualiser when the node out of balance needs two rotations (left-right and right-left),
 * stepped one Next step at a time from the start at 5× and compared after every step as in
 * avl-insert-rebalance.spec.ts, whose comment lists the C lines. Every step was read from today's build.
 *
 * The node out of balance fills (13 or 17), then its child fills (14 or 18). The child's rotation is one step on line
 * 15 or 19: the tree re-lays out with the child's subtree turned, and that subtree turns plain while the node out of
 * balance stays filled, its lit edge now reaching the subtree's new root. The node's own rotation is one step on line
 * 16 or 20, re-laying out again and turning its subtree plain. Lines 15 and 19 hold no other step, and the rotation
 * steps mark them. Each case is pinned with the new node as the inner child's left and as its right child. In the
 * cases where the new node is the inner child's own child, the rotations promote that inner child, and with it the new
 * node, so no rotation there hands a node on to another parent. Inserting 55 and 65 under 60 in RIGHT_LEFT does: 55
 * goes from 60 to 50 in the second rotation, 65 from 60 to 70 in the first.
 */

const insert = (value: number): BstOperation => ({ command: 'insert', args: [value] });

/** Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against `expected` (`checkAvlRun`). */
const checkInsert = async (avl: AvlPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeAvlRun(preorderOf(start), operation);
  const steps = await avl.stepThrough(start, operation, expected.length, after, ctx);
  return checkAvlRun(steps, expected, after, ctx);
};

/** 50 at the root, 30 under it on the left with 20 and 40, and 70 on the right. */
const LEFT_HEAVY = bstOf([50, 30, 20, 40, 70]);

/** The steps of inserting `value` (35 or 45, under 40) into LEFT_HEAVY, up to and including 30 taking lines 21 and 22. */
const downTo40 = (value: 35 | 45): Parameters<typeof walk>[1] => {
  const side = value < 40 ? { compare: 4, take: 5, stub: '40→↙' } : { compare: 6, take: 7, stub: '40→↘' };
  const drawn = value < 40 ? tree('20@0,2 30@1,1 35@2,3 40@3,2 50@4,0 70@5,1', '30→20 30→40 40→35 50→30 50→70') : tree('20@0,2 30@1,1 40@2,2 45@3,3 50@4,0 70@5,1', '30→20 30→40 40→45 50→30 50→70');
  const edge = `40→${value}`;
  return [
    [4, { 50: 'outline' }, `${value} < 50: 50 is outlined`],
    [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
    [6, { 30: 'outline' }, `${value} > 30: 30 is outlined`],
    [7, { '30→40': 'lit' }, 'the edge to 40 lights'],
    [side.compare, { 40: 'outline' }, `${value} against 40: 40 is outlined`],
    [
      side.take,
      relayout(tree('20@0,2 30@1,1 40@2,2 50@3,0 70@4,1', `30→20 30→40 ${side.stub} 50→30 50→70`), { 30: 'outline', 40: 'outline', 50: 'outline', '30→40': 'lit', [side.stub]: 'lit', '50→30': 'lit' }),
      '40’s edge to the missing child lights, pointing at the stub',
    ],
    [3, relayout(drawn, { 30: 'outline', 40: 'outline', 50: 'outline', [value]: 'lit', '30→40': 'lit', [edge]: 'lit', '50→30': 'lit' }), `${value} appears lit under 40`],
    [3, { [value]: 'plain' }, `${value} turns plain`],
    [21, { 40: 'lit' }, 'back up at 40: 40 fills'],
    [22, { 40: 'plain', [edge]: 'plain' }, '40 turns plain'],
    [21, { 30: 'lit' }, 'back up at 30, balance -1: 30 fills'],
    [22, { 30: 'plain', '30→40': 'plain' }, '30 and its edges turn plain'],
  ];
};

test.describe('insert on the AVL tree, left-right and right-left: two rotations', () => {
  test.use({ viewport: WIDE });

  test('left-right at the root: 30 fills on 13, 10 on 14, 10 rotates left on 15, then 30 rotates right on 16, with 20 at the root', async ({ page, visualiser }) => {
    const start = bstOf([30, 10]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(20), bstOf([20, 10, 30]), [
      ...walk(restingTree(start), [
        [4, { 30: 'outline' }, '20 < 30: 30 is outlined'],
        [5, { '30→10': 'lit' }, 'the edge to 10 lights'],
        [6, { 10: 'outline' }, '20 > 10: 10 is outlined'],
        [7, relayout(tree('10@0,1 30@1,0', '10→↘ 30→10'), { 10: 'outline', 30: 'outline', '10→↘': 'lit', '30→10': 'lit' }), '10’s right edge lights, pointing at the stub'],
        [3, relayout(tree('10@0,1 20@1,2 30@2,0', '10→20 30→10'), { 10: 'outline', 20: 'lit', 30: 'outline', '10→20': 'lit', '30→10': 'lit' }), '20 appears lit under 10'],
        [3, { 20: 'plain' }, '20 turns plain'],
        [21, { 10: 'lit' }, 'back up at 10: 10 fills'],
        [22, { 10: 'plain', '10→20': 'plain' }, '10 turns plain'],
        [13, { 30: 'lit' }, 'balance > 1 at 30: 30 fills'],
        [14, { 10: 'lit' }, 'value > node->left->value: the child 10 fills'],
        [15, relayout(tree('10@0,2 20@1,1 30@2,0', '20→10 30→20'), { 30: 'lit', '30→20': 'lit' }), 'node->left = rotate_left(node->left): 20 takes 10’s place and 10 goes below it, both plain; 30 stays filled, its lit edge now reaching 20'],
        [16, restingTree(bstOf([20, 10, 30])), 'return rotate_right(node): 20 becomes the root and everything turns plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left-right lower down: the two rotations under 50, then 50 takes lines 21 and 22', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 70, 60, 80]);
    const after = bstOf([50, 25, 20, 30, 70, 60, 80]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(25), after, [
      ...walk(restingTree(start), [
        [4, { 50: 'outline' }, '25 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [4, { 30: 'outline' }, '25 < 30: 30 is outlined'],
        [5, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [6, { 20: 'outline' }, '25 > 20: 20 is outlined'],
        [
          7,
          relayout(tree('20@0,2 30@1,1 50@2,0 60@3,2 70@4,1 80@5,2', '20→↘ 30→20 50→30 50→70 70→60 70→80'), { 20: 'outline', 30: 'outline', 50: 'outline', '20→↘': 'lit', '30→20': 'lit', '50→30': 'lit' }),
          '20’s right edge lights, pointing at the stub',
        ],
        [
          3,
          relayout(tree('20@0,2 25@1,3 30@2,1 50@3,0 60@4,2 70@5,1 80@6,2', '20→25 30→20 50→30 50→70 70→60 70→80'), {
            20: 'outline',
            25: 'lit',
            30: 'outline',
            50: 'outline',
            '20→25': 'lit',
            '30→20': 'lit',
            '50→30': 'lit',
          }),
          '25 appears lit under 20',
        ],
        [3, { 25: 'plain' }, '25 turns plain'],
        [21, { 20: 'lit' }, 'back up at 20: 20 fills'],
        [22, { 20: 'plain', '20→25': 'plain' }, '20 turns plain'],
        [13, { 30: 'lit' }, 'balance > 1 at 30: 30 fills'],
        [14, { 20: 'lit' }, 'the child 20 fills'],
        [
          15,
          relayout(tree('20@0,3 25@1,2 30@2,1 50@3,0 60@4,2 70@5,1 80@6,2', '25→20 30→25 50→30 50→70 70→60 70→80'), { 30: 'lit', 50: 'outline', '30→25': 'lit', '50→30': 'lit' }),
          'rotate_left at 20: 25 takes 20’s place, both plain; 30 stays filled and 50 outlined',
        ],
        [16, relayout(restingTree(after), { 50: 'outline', '50→25': 'lit' }), 'rotate_right at 30: 25 takes 30’s place under 50, the subtree plain; 50’s lit edge now reaches 25'],
        [21, { 50: 'lit' }, 'the walk carries on up: 50 fills'],
        [22, { 50: 'plain', '50→25': 'plain' }, '50 and its edges turn plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left-right at the root, the new node 35 as the inner child’s left: 35 moves to 30 in the first rotation', async ({ page, visualiser }) => {
    const after = bstOf([40, 30, 20, 35, 50, 70]);
    const checks = await checkInsert(new AvlPage(page, visualiser), LEFT_HEAVY, insert(35), after, [
      ...walk(restingTree(LEFT_HEAVY), [
        ...downTo40(35),
        [13, { 50: 'lit' }, 'balance > 1 at 50: 50 fills'],
        [14, { 30: 'lit' }, 'the child 30 fills'],
        [15, relayout(tree('20@0,3 30@1,2 35@2,3 40@3,1 50@4,0 70@5,1', '30→20 30→35 40→30 50→40 50→70'), { 50: 'lit', '50→40': 'lit' }), 'rotate_left at 30: 40 takes its place with 30 below it and 35 now under 30, all plain; 50 stays filled'],
        [16, restingTree(after), 'rotate_right at 50: 40 becomes the root and everything turns plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('left-right at the root, the new node 45 as the inner child’s right: 45 moves to 50 in the second rotation', async ({ page, visualiser }) => {
    const after = bstOf([40, 30, 20, 50, 45, 70]);
    const checks = await checkInsert(new AvlPage(page, visualiser), LEFT_HEAVY, insert(45), after, [
      ...walk(restingTree(LEFT_HEAVY), [
        ...downTo40(45),
        [13, { 50: 'lit' }, 'balance > 1 at 50: 50 fills'],
        [14, { 30: 'lit' }, 'the child 30 fills'],
        [15, relayout(tree('20@0,3 30@1,2 40@2,1 45@3,2 50@4,0 70@5,1', '30→20 40→30 40→45 50→40 50→70'), { 50: 'lit', '50→40': 'lit' }), 'rotate_left at 30: 40 takes its place with 30 below it, all plain; 50 stays filled'],
        [16, restingTree(after), 'rotate_right at 50: 40 becomes the root, 45 moves across to be 50’s left child, and everything turns plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-left at the root: 10 fills on 17, 30 on 18, 30 rotates right on 19, then 10 rotates left on 20, with 20 at the root', async ({ page, visualiser }) => {
    const start = bstOf([10, 30]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(20), bstOf([20, 10, 30]), [
      ...walk(restingTree(start), [
        [6, { 10: 'outline' }, '20 > 10: 10 is outlined'],
        [7, { '10→30': 'lit' }, 'the edge to 30 lights'],
        [4, { 30: 'outline' }, '20 < 30: 30 is outlined'],
        [5, relayout(tree('10@0,0 30@1,1', '10→30 30→↙'), { 10: 'outline', 30: 'outline', '10→30': 'lit', '30→↙': 'lit' }), '30’s left edge lights, pointing at the stub'],
        [3, relayout(tree('10@0,0 20@1,2 30@2,1', '10→30 30→20'), { 10: 'outline', 20: 'lit', 30: 'outline', '10→30': 'lit', '30→20': 'lit' }), '20 appears lit under 30'],
        [3, { 20: 'plain' }, '20 turns plain'],
        [21, { 30: 'lit' }, 'back up at 30: 30 fills'],
        [22, { 30: 'plain', '30→20': 'plain' }, '30 turns plain'],
        [17, { 10: 'lit' }, 'balance < -1 at 10: 10 fills'],
        [18, { 30: 'lit' }, 'value < node->right->value: the child 30 fills'],
        [19, relayout(tree('10@0,0 20@1,1 30@2,2', '10→20 20→30'), { 10: 'lit', '10→20': 'lit' }), 'node->right = rotate_right(node->right): 20 takes 30’s place, both plain; 10 stays filled, its lit edge now reaching 20'],
        [20, restingTree(bstOf([20, 10, 30])), 'return rotate_left(node): 20 becomes the root and everything turns plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('right-left lower down: the two rotations under 50, then 50 takes lines 21 and 22', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 40, 70, 80]);
    const after = bstOf([50, 30, 20, 40, 75, 70, 80]);
    const checks = await checkInsert(new AvlPage(page, visualiser), start, insert(75), after, [
      ...walk(restingTree(start), [
        [6, { 50: 'outline' }, '75 > 50: 50 is outlined'],
        [7, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [6, { 70: 'outline' }, '75 > 70: 70 is outlined'],
        [7, { '70→80': 'lit' }, 'the edge to 80 lights'],
        [4, { 80: 'outline' }, '75 < 80: 80 is outlined'],
        [
          5,
          relayout(tree('20@0,2 30@1,1 40@2,2 50@3,0 70@4,1 80@5,2', '30→20 30→40 50→30 50→70 70→80 80→↙'), { 50: 'outline', 70: 'outline', 80: 'outline', '50→70': 'lit', '70→80': 'lit', '80→↙': 'lit' }),
          '80’s left edge lights, pointing at the stub',
        ],
        [
          3,
          relayout(tree('20@0,2 30@1,1 40@2,2 50@3,0 70@4,1 75@5,3 80@6,2', '30→20 30→40 50→30 50→70 70→80 80→75'), {
            50: 'outline',
            70: 'outline',
            75: 'lit',
            80: 'outline',
            '50→70': 'lit',
            '70→80': 'lit',
            '80→75': 'lit',
          }),
          '75 appears lit under 80',
        ],
        [3, { 75: 'plain' }, '75 turns plain'],
        [21, { 80: 'lit' }, 'back up at 80: 80 fills'],
        [22, { 80: 'plain', '80→75': 'plain' }, '80 turns plain'],
        [17, { 70: 'lit' }, 'balance < -1 at 70: 70 fills'],
        [18, { 80: 'lit' }, 'the child 80 fills'],
        [
          19,
          relayout(tree('20@0,2 30@1,1 40@2,2 50@3,0 70@4,1 75@5,2 80@6,3', '30→20 30→40 50→30 50→70 70→75 75→80'), { 50: 'outline', 70: 'lit', '50→70': 'lit', '70→75': 'lit' }),
          'rotate_right at 80: 75 takes 80’s place, both plain; 70 stays filled, its lit edge now reaching 75',
        ],
        [20, relayout(restingTree(after), { 50: 'outline', '50→75': 'lit' }), 'rotate_left at 70: 75 takes 70’s place under 50, the subtree plain; 50’s lit edge now reaches 75'],
        [21, { 50: 'lit' }, 'the walk carries on up: 50 fills'],
        [22, { 50: 'plain', '50→75': 'plain' }, '50 and its edges turn plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});

/** 50 at the root, 30 on its left, and 70 on its right with 60 and 80: inserting under 60 puts 50 out of balance, right-left. */
const RIGHT_LEFT = bstOf([50, 30, 70, 60, 80]);

/** The steps of inserting `value` (55 or 65, under 60) into RIGHT_LEFT, up to and including 70 taking lines 21 and 22. */
const downTo60 = (value: 55 | 65): Parameters<typeof walk>[1] => {
  const side = value < 60 ? { compare: 4, take: 5, stub: '60→↙' } : { compare: 6, take: 7, stub: '60→↘' };
  const edge = `60→${value}`;
  const drawn = value < 60 ? tree('30@0,1 50@1,0 55@2,3 60@3,2 70@4,1 80@5,2', '50→30 50→70 60→55 70→60 70→80') : tree('30@0,1 50@1,0 60@2,2 65@3,3 70@4,1 80@5,2', '50→30 50→70 60→65 70→60 70→80');
  return [
    [6, { 50: 'outline' }, `${value} > 50: 50 is outlined`],
    [7, { '50→70': 'lit' }, 'the edge to 70 lights'],
    [4, { 70: 'outline' }, `${value} < 70: 70 is outlined`],
    [5, { '70→60': 'lit' }, 'the edge to 60 lights'],
    [side.compare, { 60: 'outline' }, `${value} ${value < 60 ? '<' : '>'} 60: 60 is outlined`],
    [
      side.take,
      relayout(tree('30@0,1 50@1,0 60@2,2 70@3,1 80@4,2', `50→30 50→70 ${side.stub} 70→60 70→80`), { 50: 'outline', 60: 'outline', 70: 'outline', '50→70': 'lit', '70→60': 'lit', [side.stub]: 'lit' }),
      `60’s ${value < 60 ? 'left' : 'right'} edge lights, pointing at the stub`,
    ],
    [3, relayout(drawn, { [value]: 'lit', 50: 'outline', 60: 'outline', 70: 'outline', '50→70': 'lit', '70→60': 'lit', [edge]: 'lit' }), `${value} appears lit under 60`],
    [3, { [value]: 'plain' }, `${value} turns plain`],
    [21, { 60: 'lit' }, 'back up at 60: 60 fills'],
    [22, { 60: 'plain', [edge]: 'plain' }, '60 turns plain'],
    [21, { 70: 'lit' }, 'back up at 70, balance 1: 70 fills'],
    [22, { 70: 'plain', '70→60': 'plain' }, '70 turns plain'],
    [17, { 50: 'lit' }, 'balance < -1 at 50: 50 fills'],
    [18, { 70: 'lit' }, `${value} < 70: the child 70 fills`],
  ];
};

test.describe('insert on the AVL tree, right-left with a node handed on to another parent', () => {
  test.use({ viewport: WIDE });

  test('55, the inner child 60’s left: 60 takes 70’s place with no node handed on, then 55 moves from 60 to be 50’s right child in the rotation at 50', async ({ page, visualiser }) => {
    const after = bstOf([60, 50, 30, 55, 70, 80]);
    const checks = await checkInsert(new AvlPage(page, visualiser), RIGHT_LEFT, insert(55), after, [
      ...walk(restingTree(RIGHT_LEFT), [
        ...downTo60(55),
        [
          19,
          relayout(tree('30@0,1 50@1,0 55@2,2 60@3,1 70@4,2 80@5,3', '50→30 50→60 60→55 60→70 70→80'), { 50: 'lit', '50→60': 'lit' }),
          'rotate_right at 70: 60 takes 70’s place with 55 still its left child and 70 its right, both plain; 50 stays filled, its lit edge now reaching 60',
        ],
        [20, restingTree(after), 'rotate_left at 50: 60 becomes the root, 55 moves across to be 50’s right child, and everything turns plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('65, the inner child 60’s right: 65 moves from 60 to be 70’s left child in the rotation at 70, then 60 becomes the root with no node handed on', async ({ page, visualiser }) => {
    const after = bstOf([60, 50, 30, 70, 65, 80]);
    const checks = await checkInsert(new AvlPage(page, visualiser), RIGHT_LEFT, insert(65), after, [
      ...walk(restingTree(RIGHT_LEFT), [
        ...downTo60(65),
        [
          19,
          relayout(tree('30@0,1 50@1,0 60@2,1 65@3,3 70@4,2 80@5,3', '50→30 50→60 60→70 70→65 70→80'), { 50: 'lit', '50→60': 'lit' }),
          'rotate_right at 70: 60 takes 70’s place and 65 moves across to be 70’s left child, all plain; 50 stays filled, its lit edge now reaching 60',
        ],
        [20, restingTree(after), 'rotate_left at 50: 60, with no left child to hand on, becomes the root and everything turns plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});
