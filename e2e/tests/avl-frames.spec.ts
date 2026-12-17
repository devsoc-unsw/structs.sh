import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import type { BstOperation } from '../support/bst-runs';
import { AvlPage, describeAvlRun } from '../support/avl-runs';
import { motionOrder, numberSeen } from '../support/tree-frames';
import { bstOf, preorderOf, type Bst } from '../support/tree-notation';

/**
 * Motions inside one step of the AVL tree visualiser that the drawing after the step can't show, watched on every
 * animation frame while the step plays at 1× (tree-frames.ts). Every other step of these runs is pinned, settled, in
 * avl-delete.spec.ts and avl-insert-rebalance.spec.ts. The summaries say what happened in order, not when, so they
 * hold at any frame rate. Read from today's build, and from its code: AVLAnimationProducer.updateNodeValue fades the
 * number out and the new one in (400 ms), and a rotation (avlRotate.ts) plays, before it re-lays out the tree, either
 * two edge moves (movePointerToNewRoot...Child, then move...PointerToOldRoot, 400 ms each) when the child it promotes
 * has an inner subtree, or else a fade out of the old root's edge to that child (hideLine) and a fade in of the
 * child's edge to the old root (assignNewRoot...PointerToOldRoot). All of these are in the same Next step.
 */

const insert = (value: number): BstOperation => ({ command: 'insert', args: [value] });

/** Watches step `step` of `operation` on `start` (a run of `steps` steps) and returns it, with the run described for messages. */
const watch = async (avl: AvlPage, start: Bst | undefined, operation: BstOperation, steps: number, step: number) => {
  const ctx = describeAvlRun(preorderOf(start), operation, `, step ${step} of ${steps} watched frame by frame at 1×`);
  return { ctx, watched: await avl.watchStep(start, operation, steps, step, ctx) };
};

test.describe('the AVL tree, frame by frame within one step', () => {
  test.use({ viewport: WIDE });

  test('delete with two children, line 19: the node’s number 30 fades out, then the successor’s 40 fades in', async ({ page, visualiser }) => {
    const { ctx, watched } = await watch(new AvlPage(page, visualiser), bstOf([50, 30, 20, 40, 70, 60, 80]), { command: 'delete', args: [30] }, 11, 5);
    expect(watched.line, `${ctx}: the code line marked once the step settles (node->value = successor->value)`).toBe(19);
    const seen = numberSeen(watched, '30');
    expect(
      [
        ['30 shown', '30 part', '40 part', '40 shown'],
        ['30 shown', '30 part', '30 hidden', '40 part', '40 shown'],
        ['30 shown', '30 part', '40 hidden', '40 part', '40 shown'],
      ],
      `${ctx}: the number on the node being deleted, frame by frame (runs of the same reading kept once; "part" is an opacity strictly between 0 and 1), was ${JSON.stringify(seen)}: 30 fades out, then 40 fades in in its place, with at most one frame between them at opacity 0 (the label swaps at the fade's midpoint, where a frame may land)`,
    ).toContainEqual(seen);
  });

  test('rotate right with an inner subtree (left-left at 40): 40’s left edge moves to 30, then 20’s right edge moves up to 40, and only then do the nodes move', async ({ page, visualiser }) => {
    const { ctx, watched } = await watch(new AvlPage(page, visualiser), bstOf([40, 20, 10, 30, 50]), insert(5), 14, 14);
    expect(watched.line, `${ctx}: the code line marked once the step settles (return rotate_right(node))`).toBe(16);
    expect(motionOrder(watched), `${ctx}: what moves, in order (an edge's old → new end, "hidden" when it is at opacity 0), each motion finishing before the next starts unless joined with ", while"`).toEqual([
      '40’s left edge: 20 → 30',
      '20’s right edge: 30 → 40',
      'the nodes move to the new layout',
    ]);
  });

  test('rotate right with no inner subtree (left-left at 30): 30’s edge to 20 fades out, then 20’s right edge fades in pointing at 30, and only then do the nodes move', async ({ page, visualiser }) => {
    const { ctx, watched } = await watch(new AvlPage(page, visualiser), bstOf([30, 20]), insert(10), 10, 10);
    expect(watched.line, `${ctx}: the code line marked once the step settles (return rotate_right(node))`).toBe(16);
    expect(motionOrder(watched), `${ctx}: what moves, in order (an edge's old → new end, "hidden" when it is at opacity 0), each motion finishing before the next starts unless joined with ", while"`).toEqual([
      '30’s left edge: 20 → hidden',
      '20’s right edge: hidden → 30',
      'the nodes move to the new layout',
    ]);
  });

  test('rotate left with an inner subtree (right-right at 20): 20’s right edge moves to 30, then 40’s left edge moves up to 20, and only then do the nodes move', async ({ page, visualiser }) => {
    const { ctx, watched } = await watch(new AvlPage(page, visualiser), bstOf([20, 10, 40, 30, 50]), insert(60), 14, 14);
    expect(watched.line, `${ctx}: the code line marked once the step settles (return rotate_left(node))`).toBe(20);
    expect(motionOrder(watched), `${ctx}: what moves, in order (an edge's old → new end, "hidden" when it is at opacity 0), each motion finishing before the next starts unless joined with ", while"`).toEqual([
      '20’s right edge: 40 → 30',
      '40’s left edge: 30 → 20',
      'the nodes move to the new layout',
    ]);
  });

  test('rotate left with no inner subtree (right-right at 10): 10’s edge to 20 fades out, then 20’s left edge fades in pointing at 10, and only then do the nodes move', async ({ page, visualiser }) => {
    const { ctx, watched } = await watch(new AvlPage(page, visualiser), bstOf([10, 20]), insert(30), 10, 10);
    expect(watched.line, `${ctx}: the code line marked once the step settles (return rotate_left(node))`).toBe(20);
    expect(motionOrder(watched), `${ctx}: what moves, in order (an edge's old → new end, "hidden" when it is at opacity 0), each motion finishing before the next starts unless joined with ", while"`).toEqual([
      '10’s right edge: 20 → hidden',
      '20’s left edge: hidden → 10',
      'the nodes move to the new layout',
    ]);
  });
});
