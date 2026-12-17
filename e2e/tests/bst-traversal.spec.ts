import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { BstPage, checkRun, describeBstRun, firstShown } from '../support/bst-runs';
import { preorderOf } from '../support/tree-notation';
import { FULL_OF_7, ONE_NODE, TRAVERSALS, traversal } from '../support/tree-traversals';

/**
 * The three traversals on the binary search tree visualiser, stepped one Next step at a time from the start at 5×,
 * comparing the code line and the whole tree after every step (`describeTreeView`'s notation, see
 * tree-notation.ts: `[outline]` an accent outline, `[lit]` filled). Every step was read from today's build, and is
 * checked to draw nothing off today's layout and to keep the tree on screen (`checkRun`). The steps expected are in
 * tree-traversals.ts, which the AVL tree's traversals are checked against too.
 *
 * The C shown: 2 `if (node == NULL)`; inorder 5 `inorder_traversal(node->left)`, 6 `printf(...)`, 7
 * `inorder_traversal(node->right)`; preorder 5 `printf`, 6 left, 7 right; postorder 5 left, 6 right, 7 `printf`.
 * Each node is outlined when the walk enters it (line 2), and fills when it is visited (the printf line); the edge
 * to a child lights as the walk goes down it (the left or right line). Going down to a missing child is a step of
 * its own on that line that changes nothing drawn: the walk doesn't enter the empty child, and no edge shows. A
 * last step turns everything plain, marking no new line (line 7 stays marked). On an empty tree a traversal shows
 * its code but has no steps.
 */

const FULL = FULL_OF_7;
const ONE = ONE_NODE;

for (const { command, name, order, full, one } of TRAVERSALS) {
  test.describe(`${name} traversal on the binary search tree`, () => {
    test.use({ viewport: WIDE });
    const operation = traversal(command);

    test(`a full tree of 7: each node is outlined when entered and fills when visited, in ${name} order ${order.join(', ')}`, async ({ page, visualiser }) => {
      const ctx = describeBstRun(preorderOf(FULL), operation);
      const steps = await new BstPage(page, visualiser).stepThrough(FULL, operation, full.length, FULL, ctx);
      expect(firstShown(steps, 'lit'), `${ctx}: the order the nodes fill, one per visit`).toEqual(order);
      expect(firstShown(steps, 'outline'), `${ctx}: the order the walk enters the nodes (outlined), which is preorder for every traversal`).toEqual(['50', '30', '20', '40', '70', '60', '80']);
      for (const { actual, expected: want, message } of checkRun(steps, full, ctx)) expect(actual, message).toEqual(want);
    });

    test('one node: it is outlined, then filled, with a step for each missing child', async ({ page, visualiser }) => {
      const ctx = describeBstRun(preorderOf(ONE), operation);
      const steps = await new BstPage(page, visualiser).stepThrough(ONE, operation, one.length, ONE, ctx);
      for (const { actual, expected: want, message } of checkRun(steps, one, ctx)) expect(actual, message).toEqual(want);
    });

    test('an empty tree: the code shows, but there are no steps', async ({ page, visualiser }) => {
      const ctx = describeBstRun([], operation);
      const code = await new BstPage(page, visualiser).runWithoutSteps(undefined, operation, ctx);
      expect({ lines: code.length, first: code[0] }, `${ctx}: the code panel shows the 8 lines of the traversal's C`).toEqual({ lines: 8, first: `void ${name}_traversal(struct node *node) {` });
    });
  });
}
