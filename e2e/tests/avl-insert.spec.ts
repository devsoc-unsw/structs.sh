import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { relayout, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { AvlPage, checkAvlRun, describeAvlRun } from '../support/avl-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Insert on the AVL tree visualiser when no node needs rebalancing, stepped one Next step at a time from the start
 * at 5×, comparing the code line and the whole tree after every step (`describeTreeView`'s notation, see
 * tree-notation.ts): each node as `<value>@<column>,<depth>` with its colour (`[outline]` accent outline, `[lit]`
 * filled, `[red]` danger outline), and each edge as `<from>→<to>`, `[lit]` when lit; `20→↙` is an edge pointing at
 * the stub spot below and left of 20, where today's build points a missing child's edge. Every step was read from
 * today's build, and is checked to draw nothing off today's layout and to keep the tree on screen; the tree left is
 * checked to hold the values expected and to be a valid AVL tree (`checkAvlRun`).
 *
 * The C shown: 3 `return create_new_node(value)`, 4 `if (value < node->value)`, 5 `node->left = insert(...)`, 6
 * `else if (value > node->value)`, 7 `node->right = insert(...)`, 8 `else if (value == node->value)`, 9 `return
 * node`, 13 `if (balance > 1)`, 17 `else if (balance < -1)`, 21 `} else {`, 22 `return node`. Each node the walk
 * passes is outlined (4 or 6) and the edge it takes lights (5 or 7). At the bottom the edge to the missing child
 * lights while it points at the stub; then the new node appears lit and the tree re-lays out in the same step
 * (line 3), and a second step on line 3 turns the new node plain. Then the walk goes back up: each ancestor, from the
 * new node's parent to the root, fills on line 21, then turns plain with its edges to its children on line 22, so the
 * edge from its parent stays lit until the parent's turn. Into an empty tree: the node appears lit, then turns plain,
 * both on line 3.
 *
 * A value already there: the walk ends on it outlined red (line 8), then line 9 turns everything plain and the run
 * ends there, with no walk back up.
 */

const insert = (value: number): BstOperation => ({ command: 'insert', args: [value] });
/** 50 at the root, 30 and 70 under it, 20, 40, 60 and 80 under those. */
const FULL = bstOf([50, 30, 20, 40, 70, 60, 80]);
const AT_REST = restingTree(FULL);

/** Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against `expected` (`checkAvlRun`). */
const checkInsert = async (avl: AvlPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeAvlRun(preorderOf(start), operation);
  const steps = await avl.stepThrough(start, operation, expected.length, after, ctx);
  return checkAvlRun(steps, expected, after, ctx);
};

test.describe('insert on the AVL tree, with no rebalance', () => {
  test.use({ viewport: WIDE });

  test('into an empty tree: the node appears lit, then turns plain, both steps on line 3', async ({ page, visualiser }) => {
    const checks = await checkInsert(new AvlPage(page, visualiser), undefined, insert(50), bstOf([50]), [
      ...walk(tree('', ''), [
        [3, relayout(tree('50@0,0', ''), { 50: 'lit' }), 'return create_new_node(value): the root appears, filled'],
        [3, { 50: 'plain' }, 'it turns plain; line 3 stays marked'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('as the root’s left child: 30 appears lit under the stub, then the root fills on line 21 and turns plain on line 22', async ({ page, visualiser }) => {
    const checks = await checkInsert(new AvlPage(page, visualiser), bstOf([50]), insert(30), bstOf([50, 30]), [
      ...walk(restingTree(bstOf([50])), [
        [4, { 50: 'outline' }, 'value < node->value at 50: 50 is outlined'],
        [5, relayout(tree('50@0,0', '50→↙'), { 50: 'outline', '50→↙': 'lit' }), 'node->left = insert(...): 50’s left edge appears lit, pointing at the stub below and left'],
        [3, relayout(tree('30@0,1 50@1,0', '50→30'), { 30: 'lit', 50: 'outline', '50→30': 'lit' }), 'create_new_node: 30 appears lit and the tree re-lays out, 50 moving right of it'],
        [3, { 30: 'plain' }, '30 turns plain; line 3 stays marked'],
        [21, { 50: 'lit' }, 'balance is 1, so the else branch: 50 fills'],
        [22, { 50: 'plain', '50→30': 'plain' }, 'return node: 50 and its edge to 30 turn plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('as the root’s right child: 70 appears lit, then the root fills on line 21 and turns plain on line 22', async ({ page, visualiser }) => {
    const checks = await checkInsert(new AvlPage(page, visualiser), bstOf([50]), insert(70), bstOf([50, 70]), [
      ...walk(restingTree(bstOf([50])), [
        [6, { 50: 'outline' }, 'value > node->value at 50: 50 is outlined'],
        [7, relayout(tree('50@0,0', '50→↘'), { 50: 'outline', '50→↘': 'lit' }), 'node->right = insert(...): 50’s right edge appears lit, pointing at the stub below and right'],
        [3, relayout(tree('50@0,0 70@1,1', '50→70'), { 50: 'outline', 70: 'lit', '50→70': 'lit' }), 'create_new_node: 70 appears lit below and right of 50'],
        [3, { 70: 'plain' }, '70 turns plain; line 3 stays marked'],
        [21, { 50: 'lit' }, 'balance is -1, so the else branch: 50 fills'],
        [22, { 50: 'plain', '50→70': 'plain' }, 'return node: 50 and its edge to 70 turn plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('deep on the left: the walk down to 20, 15 appears under it, then 20, 30 and 50 each fill and turn plain on the way back up', async ({ page, visualiser }) => {
    const after = bstOf([50, 30, 20, 15, 40, 70, 60, 80]);
    const checks = await checkInsert(new AvlPage(page, visualiser), FULL, insert(15), after, [
      ...walk(AT_REST, [
        [4, { 50: 'outline' }, '15 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [4, { 30: 'outline' }, '15 < 30: 30 is outlined'],
        [5, { '30→20': 'lit' }, 'the edge to 20 lights'],
        [4, { 20: 'outline' }, '15 < 20: 20 is outlined'],
        [
          5,
          relayout(tree('20@0,2 30@1,1 40@2,2 50@3,0 60@4,2 70@5,1 80@6,2', '20→↙ 30→20 30→40 50→30 50→70 70→60 70→80'), {
            20: 'outline',
            30: 'outline',
            50: 'outline',
            '20→↙': 'lit',
            '30→20': 'lit',
            '50→30': 'lit',
          }),
          '20’s left edge appears lit, pointing at the stub',
        ],
        [
          3,
          relayout(restingTree(after), { 15: 'lit', 20: 'outline', 30: 'outline', 50: 'outline', '20→15': 'lit', '30→20': 'lit', '50→30': 'lit' }),
          '15 appears lit under 20, and every node moves one column right',
        ],
        [3, { 15: 'plain' }, '15 turns plain; line 3 stays marked'],
        [21, { 20: 'lit' }, 'back up at 20, balance 1: 20 fills'],
        [22, { 20: 'plain', '20→15': 'plain' }, 'return node: 20 and its edge to 15 turn plain; 30’s edge to 20 stays lit'],
        [21, { 30: 'lit' }, 'back up at 30, balance 1: 30 fills'],
        [22, { 30: 'plain', '30→20': 'plain' }, 'return node: 30 and its edges turn plain'],
        [21, { 50: 'lit' }, 'back up at the root, balance 1: 50 fills'],
        [22, { 50: 'plain', '50→30': 'plain' }, 'return node: 50 and its edges turn plain; the whole tree is plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('deep on the right: the walk down to 80, 85 appears under it, then 80, 70 and 50 each fill and turn plain', async ({ page, visualiser }) => {
    const after = bstOf([50, 30, 20, 40, 70, 60, 80, 85]);
    const checks = await checkInsert(new AvlPage(page, visualiser), FULL, insert(85), after, [
      ...walk(AT_REST, [
        [6, { 50: 'outline' }, '85 > 50: 50 is outlined'],
        [7, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [6, { 70: 'outline' }, '85 > 70: 70 is outlined'],
        [7, { '70→80': 'lit' }, 'the edge to 80 lights'],
        [6, { 80: 'outline' }, '85 > 80: 80 is outlined'],
        [
          7,
          relayout(tree('20@0,2 30@1,1 40@2,2 50@3,0 60@4,2 70@5,1 80@6,2', '30→20 30→40 50→30 50→70 70→60 70→80 80→↘'), {
            50: 'outline',
            70: 'outline',
            80: 'outline',
            '50→70': 'lit',
            '70→80': 'lit',
            '80→↘': 'lit',
          }),
          '80’s right edge appears lit, pointing at the stub',
        ],
        [3, relayout(restingTree(after), { 50: 'outline', 70: 'outline', 80: 'outline', 85: 'lit', '50→70': 'lit', '70→80': 'lit', '80→85': 'lit' }), '85 appears lit under 80; nothing else moves'],
        [3, { 85: 'plain' }, '85 turns plain; line 3 stays marked'],
        [21, { 80: 'lit' }, 'back up at 80: 80 fills'],
        [22, { 80: 'plain', '80→85': 'plain' }, '80 and its edge to 85 turn plain'],
        [21, { 70: 'lit' }, 'back up at 70: 70 fills'],
        [22, { 70: 'plain', '70→80': 'plain' }, '70 and its edges turn plain'],
        [21, { 50: 'lit' }, 'back up at the root: 50 fills'],
        [22, { 50: 'plain', '50→70': 'plain' }, '50 and its edges turn plain; the whole tree is plain'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('a value already there, deep: the walk ends on 40 outlined red on line 8, then line 9 turns everything plain, with no walk back up', async ({ page, visualiser }) => {
    const checks = await checkInsert(new AvlPage(page, visualiser), FULL, insert(40), FULL, [
      ...walk(AT_REST, [
        [4, { 50: 'outline' }, '40 < 50: 50 is outlined'],
        [5, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [6, { 30: 'outline' }, '40 > 30: 30 is outlined'],
        [7, { '30→40': 'lit' }, 'the edge to 40 lights'],
        [8, { 40: 'red' }, 'value == node->value: 40 is outlined red'],
        [9, AT_REST, 'return node: everything turns plain, and the run ends'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('the root’s value: the root is outlined red on line 8, then turns plain on line 9', async ({ page, visualiser }) => {
    const checks = await checkInsert(new AvlPage(page, visualiser), FULL, insert(50), FULL, [
      ...walk(AT_REST, [
        [8, { 50: 'red' }, 'value == node->value at the root: 50 is outlined red'],
        [9, AT_REST, 'return node: it turns plain, and the run ends'],
      ]),
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});
