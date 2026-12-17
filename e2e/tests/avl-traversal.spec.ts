import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { firstShown } from '../support/bst-runs';
import { AvlPage, checkAvlRun, describeAvlRun } from '../support/avl-runs';
import { preorderOf } from '../support/tree-notation';
import { FULL_OF_7, ONE_NODE, TRAVERSALS, traversal } from '../support/tree-traversals';

/**
 * The three traversals on the AVL tree visualiser, stepped one Next step at a time from the start at 5×, comparing
 * the code line and the whole tree after every step (`describeTreeView`'s notation, see tree-notation.ts:
 * `[outline]` an accent outline, `[lit]` filled) with the steps the binary search tree shows (tree-traversals.ts):
 * the AVL page runs the same traversal code, so its steps, code lines and drawing are the same, step for step. Every
 * step was read from today's build on both pages, and is checked to draw nothing off today's layout and to keep the
 * tree on screen; the tree left is checked to be the same valid AVL tree (`checkAvlRun`).
 *
 * In short: each node is outlined when the walk enters it (line 2) and fills when visited (the printf line), each
 * edge lights as the walk goes down it, going down to a missing child is a step that changes nothing drawn, and a
 * last step turns everything plain with line 7 still marked. On an empty tree a traversal shows its 8 lines of C
 * but has no steps.
 */

for (const { command, name, order, full, one } of TRAVERSALS) {
  test.describe(`${name} traversal on the AVL tree`, () => {
    test.use({ viewport: WIDE });
    const operation = traversal(command);

    test(`a full tree of 7: the same steps as on the binary search tree, filling in ${name} order ${order.join(', ')}`, async ({ page, visualiser }) => {
      const ctx = describeAvlRun(preorderOf(FULL_OF_7), operation);
      const steps = await new AvlPage(page, visualiser).stepThrough(FULL_OF_7, operation, full.length, FULL_OF_7, ctx);
      expect(firstShown(steps, 'lit'), `${ctx}: the order the nodes fill, one per visit`).toEqual(order);
      expect(firstShown(steps, 'outline'), `${ctx}: the order the walk enters the nodes (outlined), which is preorder for every traversal`).toEqual(['50', '30', '20', '40', '70', '60', '80']);
      for (const { actual, expected: want, message } of checkAvlRun(steps, full, FULL_OF_7, ctx)) expect(actual, message).toEqual(want);
    });

    test('one node: the same steps as on the binary search tree, a step for each missing child', async ({ page, visualiser }) => {
      const ctx = describeAvlRun(preorderOf(ONE_NODE), operation);
      const steps = await new AvlPage(page, visualiser).stepThrough(ONE_NODE, operation, one.length, ONE_NODE, ctx);
      for (const { actual, expected: want, message } of checkAvlRun(steps, one, ONE_NODE, ctx)) expect(actual, message).toEqual(want);
    });

    test('an empty tree: the traversal’s code shows, but there are no steps', async ({ page, visualiser }) => {
      const ctx = describeAvlRun([], operation);
      const code = await new AvlPage(page, visualiser).runWithoutSteps(undefined, operation, ctx);
      expect({ lines: code.length, first: code[0] }, `${ctx}: the code panel shows the 8 lines of the traversal's C, the same as the binary search tree's`).toEqual({
        lines: 8,
        first: `void ${name}_traversal(struct node *node) {`,
      });
    });
  });
}
