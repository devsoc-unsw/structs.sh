import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { relayout, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { AvlPage, checkAvlRun, describeAvlRun } from '../support/avl-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Several operations run one after another on the AVL tree visualiser on one page, with no reload in between, each
 * stepped one Next step at a time from the start at 5× and compared after every step as in avl-insert.spec.ts and
 * avl-delete.spec.ts, whose comments list the C lines. Every step was read from today's build.
 *
 * Why: every other AVL test opens its tree from a share link, and loading a tree works out every node's height
 * afresh. Running on the same page keeps the heights the visualiser worked out in earlier runs, so a height left
 * stale by a rotation is still there for the next operation. After a rotation below the root, the ancestors above
 * read the new subtree's height in the same operation, so those tests already catch a stale one there; but a
 * rotation at the root ends its operation, so a stale height on the node it demotes changes nothing until a later
 * operation reads it, and only a test like this one sees it. Each sequence here rotates at the
 * root, then grows the demoted node's sibling subtree without passing through the demoted node (whose height would be
 * recomputed on the way back up), then runs an insert that must rotate at the root and a delete that must not, both
 * decided by the demoted node's height alone. Were a demoted node's height left at what it was before the rotation
 * (2 more than it should be), the insert would find the root in balance and not rotate (line 21 for line 13 or 17),
 * and the delete, after the insert's own root rotation, would find the root out of balance and rotate (line 26 or 31
 * for line 37).
 */

interface Run {
  operation: BstOperation;
  /** The tree it leaves. */
  after: Bst | undefined;
  expected: [TreeShown, string][];
}

/**
 * Run `index` of `runs`, which go one after another on one page from `start`: the first opens `start`, each later
 * one runs on the tree the run before left, with no reload. Steps it from the start and returns the comparisons that
 * check every step (`checkAvlRun`).
 */
const checkInTurn = async (avl: AvlPage, start: Bst | undefined, runs: Run[], index: number) => {
  const { operation, after, expected } = runs[index];
  const before = index === 0 ? start : runs[index - 1].after;
  const earlier = runs.slice(0, index).map((run) => `${run.operation.command}(${run.operation.args.join(', ')})`);
  const ctx = describeAvlRun(preorderOf(before), operation, `, run ${index + 1} of ${runs.length} on one page with no reload, after ${earlier.join(', ') || 'opening the tree'}`);
  const steps = index === 0 ? await avl.stepThrough(before, operation, expected.length, after, ctx) : await avl.stepThroughAgain(before, operation, expected.length, after, ctx);
  return checkAvlRun(steps, expected, after, ctx);
};

const insert = (value: number): BstOperation => ({ command: 'insert', args: [value] });
const remove = (value: number): BstOperation => ({ command: 'delete', args: [value] });

test.describe('the AVL tree keeps node heights from one operation to the next', () => {
  test.use({ viewport: WIDE });

  test('after rotating right at the root: insert 10 demotes 30; 5 and 15 grow 10’s side; insert 3 rotates at the root and delete 3 doesn’t, both by 30’s height', async ({ page, visualiser }) => {
    const avl = new AvlPage(page, visualiser);
    const runs: Run[] = [
      {
        operation: insert(10),
        after: bstOf([20, 10, 30]),
        expected: walk(restingTree(bstOf([30, 20])), [
          [4, { 30: 'outline' }, '10 < 30: 30 is outlined'],
          [5, { '30→20': 'lit' }, 'the edge to 20 lights'],
          [4, { 20: 'outline' }, '10 < 20: 20 is outlined'],
          [5, relayout(tree('20@0,1 30@1,0', '20→↙ 30→20'), { 20: 'outline', 30: 'outline', '20→↙': 'lit', '30→20': 'lit' }), '20’s left edge lights, pointing at the stub'],
          [3, relayout(tree('10@0,2 20@1,1 30@2,0', '20→10 30→20'), { 10: 'lit', 20: 'outline', 30: 'outline', '20→10': 'lit', '30→20': 'lit' }), '10 appears lit under 20'],
          [3, { 10: 'plain' }, '10 turns plain'],
          [21, { 20: 'lit' }, 'back up at 20: 20 fills'],
          [22, { 20: 'plain', '20→10': 'plain' }, '20 turns plain'],
          [13, { 30: 'lit' }, 'balance > 1 at 30: 30 fills'],
          [16, restingTree(bstOf([20, 10, 30])), 'rotate_right at the root: 20 becomes the root and 30, height 1 now, its right child; everything turns plain'],
        ]),
      },
      {
        operation: insert(5),
        after: bstOf([20, 10, 5, 30]),
        expected: walk(restingTree(bstOf([20, 10, 30])), [
          [4, { 20: 'outline' }, '5 < 20: 20 is outlined'],
          [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
          [4, { 10: 'outline' }, '5 < 10: 10 is outlined'],
          [5, relayout(tree('10@0,1 20@1,0 30@2,1', '10→↙ 20→10 20→30'), { 10: 'outline', 20: 'outline', '10→↙': 'lit', '20→10': 'lit' }), '10’s left edge lights, pointing at the stub'],
          [3, relayout(tree('5@0,2 10@1,1 20@2,0 30@3,1', '10→5 20→10 20→30'), { 5: 'lit', 10: 'outline', 20: 'outline', '10→5': 'lit', '20→10': 'lit' }), '5 appears lit under 10'],
          [3, { 5: 'plain' }, '5 turns plain'],
          [21, { 10: 'lit' }, 'back up at 10: 10 fills'],
          [22, { 10: 'plain', '10→5': 'plain' }, '10 turns plain'],
          [21, { 20: 'lit' }, 'back up at 20, balance 2 - 1 = 1 with 30’s height 1: 20 fills'],
          [22, { 20: 'plain', '20→10': 'plain' }, '20 and its edges turn plain'],
        ]),
      },
      {
        operation: insert(15),
        after: bstOf([20, 10, 5, 15, 30]),
        expected: walk(restingTree(bstOf([20, 10, 5, 30])), [
          [4, { 20: 'outline' }, '15 < 20: 20 is outlined'],
          [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
          [6, { 10: 'outline' }, '15 > 10: 10 is outlined'],
          [7, relayout(tree('5@0,2 10@1,1 20@2,0 30@3,1', '10→5 10→↘ 20→10 20→30'), { 10: 'outline', 20: 'outline', '10→↘': 'lit', '20→10': 'lit' }), '10’s right edge lights, pointing at the stub'],
          [3, relayout(tree('5@0,2 10@1,1 15@2,2 20@3,0 30@4,1', '10→5 10→15 20→10 20→30'), { 15: 'lit', 10: 'outline', 20: 'outline', '10→15': 'lit', '20→10': 'lit' }), '15 appears lit under 10'],
          [3, { 15: 'plain' }, '15 turns plain'],
          [21, { 10: 'lit' }, 'back up at 10: 10 fills'],
          [22, { 10: 'plain', '10→15': 'plain' }, '10 turns plain'],
          [21, { 20: 'lit' }, 'back up at 20, balance 1: 20 fills'],
          [22, { 20: 'plain', '20→10': 'plain' }, '20 and its edges turn plain'],
        ]),
      },
      {
        operation: insert(3),
        after: bstOf([10, 5, 3, 20, 15, 30]),
        expected: walk(restingTree(bstOf([20, 10, 5, 15, 30])), [
          [4, { 20: 'outline' }, '3 < 20: 20 is outlined'],
          [5, { '20→10': 'lit' }, 'the edge to 10 lights'],
          [4, { 10: 'outline' }, '3 < 10: 10 is outlined'],
          [5, { '10→5': 'lit' }, 'the edge to 5 lights'],
          [4, { 5: 'outline' }, '3 < 5: 5 is outlined'],
          [
            5,
            relayout(tree('5@0,2 10@1,1 15@2,2 20@3,0 30@4,1', '5→↙ 10→5 10→15 20→10 20→30'), { 5: 'outline', 10: 'outline', 20: 'outline', '5→↙': 'lit', '10→5': 'lit', '20→10': 'lit' }),
            '5’s left edge lights, pointing at the stub',
          ],
          [
            3,
            relayout(tree('3@0,3 5@1,2 10@2,1 15@3,2 20@4,0 30@5,1', '5→3 10→5 10→15 20→10 20→30'), { 3: 'lit', 5: 'outline', 10: 'outline', 20: 'outline', '5→3': 'lit', '10→5': 'lit', '20→10': 'lit' }),
            '3 appears lit under 5',
          ],
          [3, { 3: 'plain' }, '3 turns plain'],
          [21, { 5: 'lit' }, 'back up at 5: 5 fills'],
          [22, { 5: 'plain', '5→3': 'plain' }, '5 turns plain'],
          [21, { 10: 'lit' }, 'back up at 10, balance 1: 10 fills'],
          [22, { 10: 'plain', '10→5': 'plain' }, '10 turns plain'],
          [13, { 20: 'lit' }, 'balance 3 - 1 = 2 at 20, with 30’s height 1 from the first run: 20 fills'],
          [16, restingTree(bstOf([10, 5, 3, 20, 15, 30])), 'rotate_right at the root: 10 becomes the root, 20, height 2 now, its right child with 15 handed on; everything turns plain'],
        ]),
      },
      {
        operation: remove(3),
        after: bstOf([10, 5, 20, 15, 30]),
        expected: walk(restingTree(bstOf([10, 5, 3, 20, 15, 30])), [
          [4, { 10: 'outline' }, '3 < 10: 10 is outlined'],
          [5, { '10→5': 'lit' }, 'the edge to 5 lights'],
          [4, { 5: 'outline' }, '3 < 5: 5 is outlined'],
          [5, { '5→3': 'lit' }, 'the edge to 3 lights'],
          [8, { 3: 'lit' }, '3 is the value: it fills'],
          [11, relayout(tree('5@1,1 10@2,0 15@3,2 20@4,1 30@5,2', '10→5 10→20 20→15 20→30'), { 5: 'outline', 10: 'outline', '10→5': 'lit' }), 'free(node): 3 and 5’s edge to it disappear'],
          [37, { 5: 'plain' }, 'back up at 5: 5 turns plain'],
          [37, { 10: 'plain', '10→5': 'plain' }, 'back up at the root, balance 1 - 2 = -1 with 20’s height 2 from the run before: no rotation, 10 and its edges turn plain'],
          [37, restingTree(bstOf([10, 5, 20, 15, 30])), 'a last step re-lays out the tree, every node one column left'],
        ]),
      },
    ];
    for (const index of runs.keys()) {
      for (const { actual, expected: want, message } of await checkInTurn(avl, bstOf([30, 20]), runs, index)) expect(actual, message).toEqual(want);
    }
  });

  test('after rotating left at the root: insert 30 demotes 10; 35 and 25 grow 30’s side; insert 40 rotates at the root and delete 40 doesn’t, both by 10’s height', async ({ page, visualiser }) => {
    const avl = new AvlPage(page, visualiser);
    const runs: Run[] = [
      {
        operation: insert(30),
        after: bstOf([20, 10, 30]),
        expected: walk(restingTree(bstOf([10, 20])), [
          [6, { 10: 'outline' }, '30 > 10: 10 is outlined'],
          [7, { '10→20': 'lit' }, 'the edge to 20 lights'],
          [6, { 20: 'outline' }, '30 > 20: 20 is outlined'],
          [7, relayout(tree('10@0,0 20@1,1', '10→20 20→↘'), { 10: 'outline', 20: 'outline', '10→20': 'lit', '20→↘': 'lit' }), '20’s right edge lights, pointing at the stub'],
          [3, relayout(tree('10@0,0 20@1,1 30@2,2', '10→20 20→30'), { 10: 'outline', 20: 'outline', 30: 'lit', '10→20': 'lit', '20→30': 'lit' }), '30 appears lit under 20'],
          [3, { 30: 'plain' }, '30 turns plain'],
          [21, { 20: 'lit' }, 'back up at 20: 20 fills'],
          [22, { 20: 'plain', '20→30': 'plain' }, '20 turns plain'],
          [17, { 10: 'lit' }, 'balance < -1 at 10: 10 fills'],
          [20, restingTree(bstOf([20, 10, 30])), 'rotate_left at the root: 20 becomes the root and 10, height 1 now, its left child; everything turns plain'],
        ]),
      },
      {
        operation: insert(35),
        after: bstOf([20, 10, 30, 35]),
        expected: walk(restingTree(bstOf([20, 10, 30])), [
          [6, { 20: 'outline' }, '35 > 20: 20 is outlined'],
          [7, { '20→30': 'lit' }, 'the edge to 30 lights'],
          [6, { 30: 'outline' }, '35 > 30: 30 is outlined'],
          [7, relayout(tree('10@0,1 20@1,0 30@2,1', '20→10 20→30 30→↘'), { 20: 'outline', 30: 'outline', '20→30': 'lit', '30→↘': 'lit' }), '30’s right edge lights, pointing at the stub'],
          [3, relayout(tree('10@0,1 20@1,0 30@2,1 35@3,2', '20→10 20→30 30→35'), { 20: 'outline', 30: 'outline', 35: 'lit', '20→30': 'lit', '30→35': 'lit' }), '35 appears lit under 30'],
          [3, { 35: 'plain' }, '35 turns plain'],
          [21, { 30: 'lit' }, 'back up at 30: 30 fills'],
          [22, { 30: 'plain', '30→35': 'plain' }, '30 turns plain'],
          [21, { 20: 'lit' }, 'back up at 20, balance 1 - 2 = -1 with 10’s height 1: 20 fills'],
          [22, { 20: 'plain', '20→30': 'plain' }, '20 and its edges turn plain'],
        ]),
      },
      {
        operation: insert(25),
        after: bstOf([20, 10, 30, 25, 35]),
        expected: walk(restingTree(bstOf([20, 10, 30, 35])), [
          [6, { 20: 'outline' }, '25 > 20: 20 is outlined'],
          [7, { '20→30': 'lit' }, 'the edge to 30 lights'],
          [4, { 30: 'outline' }, '25 < 30: 30 is outlined'],
          [5, relayout(tree('10@0,1 20@1,0 30@2,1 35@3,2', '20→10 20→30 30→↙ 30→35'), { 20: 'outline', 30: 'outline', '20→30': 'lit', '30→↙': 'lit' }), '30’s left edge lights, pointing at the stub'],
          [3, relayout(tree('10@0,1 20@1,0 25@2,2 30@3,1 35@4,2', '20→10 20→30 30→25 30→35'), { 20: 'outline', 25: 'lit', 30: 'outline', '20→30': 'lit', '30→25': 'lit' }), '25 appears lit under 30'],
          [3, { 25: 'plain' }, '25 turns plain'],
          [21, { 30: 'lit' }, 'back up at 30: 30 fills'],
          [22, { 30: 'plain', '30→25': 'plain' }, '30 turns plain'],
          [21, { 20: 'lit' }, 'back up at 20, balance -1: 20 fills'],
          [22, { 20: 'plain', '20→30': 'plain' }, '20 and its edges turn plain'],
        ]),
      },
      {
        operation: insert(40),
        after: bstOf([30, 20, 10, 25, 35, 40]),
        expected: walk(restingTree(bstOf([20, 10, 30, 25, 35])), [
          [6, { 20: 'outline' }, '40 > 20: 20 is outlined'],
          [7, { '20→30': 'lit' }, 'the edge to 30 lights'],
          [6, { 30: 'outline' }, '40 > 30: 30 is outlined'],
          [7, { '30→35': 'lit' }, 'the edge to 35 lights'],
          [6, { 35: 'outline' }, '40 > 35: 35 is outlined'],
          [
            7,
            relayout(tree('10@0,1 20@1,0 25@2,2 30@3,1 35@4,2', '20→10 20→30 30→25 30→35 35→↘'), { 20: 'outline', 30: 'outline', 35: 'outline', '20→30': 'lit', '30→35': 'lit', '35→↘': 'lit' }),
            '35’s right edge lights, pointing at the stub',
          ],
          [
            3,
            relayout(tree('10@0,1 20@1,0 25@2,2 30@3,1 35@4,2 40@5,3', '20→10 20→30 30→25 30→35 35→40'), { 20: 'outline', 30: 'outline', 35: 'outline', 40: 'lit', '20→30': 'lit', '30→35': 'lit', '35→40': 'lit' }),
            '40 appears lit under 35',
          ],
          [3, { 40: 'plain' }, '40 turns plain'],
          [21, { 35: 'lit' }, 'back up at 35: 35 fills'],
          [22, { 35: 'plain', '35→40': 'plain' }, '35 turns plain'],
          [21, { 30: 'lit' }, 'back up at 30, balance -1: 30 fills'],
          [22, { 30: 'plain', '30→35': 'plain' }, '30 turns plain'],
          [17, { 20: 'lit' }, 'balance 1 - 3 = -2 at 20, with 10’s height 1 from the first run: 20 fills'],
          [20, restingTree(bstOf([30, 20, 10, 25, 35, 40])), 'rotate_left at the root: 30 becomes the root, 20, height 2 now, its left child with 25 handed on; everything turns plain'],
        ]),
      },
      {
        operation: remove(40),
        after: bstOf([30, 20, 10, 25, 35]),
        expected: walk(restingTree(bstOf([30, 20, 10, 25, 35, 40])), [
          [6, { 30: 'outline' }, '40 > 30: 30 is outlined'],
          [7, { '30→35': 'lit' }, 'the edge to 35 lights'],
          [6, { 35: 'outline' }, '40 > 35: 35 is outlined'],
          [7, { '35→40': 'lit' }, 'the edge to 40 lights'],
          [8, { 40: 'lit' }, '40 is the value: it fills'],
          [11, relayout(restingTree(bstOf([30, 20, 10, 25, 35])), { 30: 'outline', 35: 'outline', '30→35': 'lit' }), 'free(node): 40 and 35’s edge to it disappear'],
          [37, { 35: 'plain' }, 'back up at 35: 35 turns plain'],
          [37, { 30: 'plain', '30→35': 'plain' }, 'back up at the root, balance 2 - 1 = 1 with 20’s height 2 from the run before: no rotation, 30 and its edges turn plain'],
          [37, {}, 'a last step re-lays out the tree, which is already in place, so nothing drawn changes'],
        ]),
      },
    ];
    for (const index of runs.keys()) {
      for (const { actual, expected: want, message } of await checkInTurn(avl, bstOf([10, 20]), runs, index)) expect(actual, message).toEqual(want);
    }
  });
});
