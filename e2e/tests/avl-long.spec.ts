import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { firstShown, longTreeRecording, type TreeShown } from '../support/bst-runs';
import { AVL_LONG_RUNS, AvlPage, checkAvlRun, describeAvlRun } from '../support/avl-runs';
import { bstOf } from '../support/tree-notation';

/**
 * Long runs on two AVL trees bigger than New ever draws (8 to 12 nodes): a tall minimal AVL tree of height 7 (a
 * Fibonacci tree of 33, TALL_VALUES) and a wide full tree of 31 (WIDE_VALUES), stepped one Next step at a time from
 * the start at 5×, on a 1440x900 desktop and a 390x844 phone, with the same checks on both. The tall tree's runs
 * rebalance: insert 4 makes a double rotation six levels down, delete 99 rotates at three ancestors in turn, and
 * delete 63 replaces the root by its successor and then rotates there. A full tree can't rotate after one insert or
 * delete, so its runs walk back up through every ancestor instead. After every step:
 *
 * - The code line and the whole tree (`describeTreeView`'s notation: each node's value, grid spot and colour, each
 *   edge, lit or not, and the two nodes it joins) match the recording of today's build in
 *   e2e/fixtures/tree-runs/avl-long.json, whose `about` says how it was made. So a rotation that re-lays out one
 *   node a column off, or a walk back up that skips an ancestor, fails at the step where it differs.
 * - Every node, number, edge and arrowhead is drawn where today's build draws it (see tree-view.ts), and is wholly
 *   on screen inside the stage by what it paints, clear of the stage's own controls (zoom buttons, topic chip), with
 *   no clip or mask: the stage zooms out to fit the whole tree at every step. Measured on today's build, nothing
 *   drawn is off screen or under a control at any step of these runs on either screen (`checkRun`).
 * - Read without the recording: the nodes are outlined in the order the walk passes them (or a traversal enters
 *   them), and filled in the order they are found, inserted, rebalanced or visited.
 *
 * Then the end state is read in one poll (Replay at `Step M of M`, and the tree it leaves drawn at rest in today's
 * layout), and the tree drawn after the last step is checked to hold the values expected in order and to be a valid
 * AVL tree (`checkAvlRun`).
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const recording = longTreeRecording('avl-long');

const VIEWPORTS = [
  { name: '1440x900 desktop', size: '1440x900', use: { viewport: WIDE }, readoutShown: true },
  { name: '390x844 phone', size: '390x844', use: PHONE, readoutShown: false },
];

test.describe('long runs on an AVL tree', () => {
  test.describe.configure({ timeout: 240_000 });

  for (const viewport of VIEWPORTS) {
    test.describe(`on a ${viewport.name}`, () => {
      test.use(viewport.use);

      for (const run of AVL_LONG_RUNS) {
        const recorded = recording.runs[run.name];
        const ctx = describeAvlRun(run.values, run.operation, ` (${run.values.length} nodes) at ${viewport.size}, 5×`);

        test(`${run.name}: today's code line and tree after each of its ${recorded?.steps.length ?? '?'} steps, with the whole tree on screen`, async ({ page, visualiser }) => {
          expect(recorded?.operation, `e2e/fixtures/tree-runs/avl-long.json should hold a recording of "${run.name}" for the operation this test runs`).toEqual(run.operation);
          const avl = new AvlPage(page, visualiser);
          const steps = await avl.stepThrough(bstOf(run.values), run.operation, recorded.steps.length, bstOf(run.after), ctx, { readoutShown: viewport.readoutShown });
          const stepped = `${ctx}, Back to the start, then Next step to the end`;
          expect(steps.map((one) => one.step), `${stepped}: the readout's step after each press, from Step 1 to Step ${recorded.steps.length}`).toEqual(recorded.steps.map((_, i) => i + 1));
          expect(firstShown(steps, 'outline'), `${stepped}: the values outlined, in the order they first are`).toEqual(run.outlined.map(String));
          expect(firstShown(steps, 'lit'), `${stepped}: the values filled, in the order they first are`).toEqual(run.lit.map(String));
          const expected = recorded.steps.map((shown): [TreeShown, string] => [shown, 'as recorded from today’s build in e2e/fixtures/tree-runs/avl-long.json']);
          for (const { actual, expected: want, message } of checkAvlRun(steps, expected, bstOf(run.after), ctx)) expect(actual, message).toEqual(want);
        });
      }
    });
  }
});
