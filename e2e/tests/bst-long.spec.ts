import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { BstPage, checkRun, describeBstRun, firstShown, LONG_RUNS, longTreeRecording, type TreeShown } from '../support/bst-runs';
import { bstOf } from '../support/tree-notation';

/**
 * Long runs on two trees bigger than New ever draws (8 to 12 nodes): a tall chain of 14 (CHAIN_VALUES, the tree
 * sorted inserts build) and a wide full tree of 31 (WIDE_VALUES), stepped one Next step at a time from the start at
 * 5×, on a 1440x900 desktop and a 390x844 phone, with the same checks on both. After every step:
 *
 * - The code line and the whole tree (`describeTreeView`'s notation: each node's value, grid spot and colour, each
 *   edge, lit or not, and the two nodes it joins) match the recording of today's build in
 *   e2e/fixtures/tree-runs/long.json, whose `about` says how it was made. So a long walk that skips a node, or a
 *   re-layout that puts one node a column off, fails at the step where it differs.
 * - Every node, number, edge and arrowhead is drawn where today's build draws it (see tree-view.ts), and is wholly
 *   on screen inside the stage by what it paints (stroke width and arrowhead included), clear of the stage's own
 *   controls (zoom buttons, topic chip), with no clip or mask: on /visualiser the stage zooms out to fit the whole
 *   tree at every step. Measured on today's build, nothing drawn is off screen or under a control at any step of
 *   these runs on either screen (`checkRun`).
 * - Read without the recording: the nodes are outlined in the order the walk passes them (or a traversal enters
 *   them), and filled in the order they are found, inserted, rotated or visited.
 *
 * Then the end state is read in one poll: Replay at `Step M of M`, and the tree it leaves drawn at rest.
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const recording = longTreeRecording();

const VIEWPORTS = [
  { name: '1440x900 desktop', size: '1440x900', use: { viewport: WIDE }, readoutShown: true },
  { name: '390x844 phone', size: '390x844', use: PHONE, readoutShown: false },
];

test.describe('long runs on a binary search tree', () => {
  test.describe.configure({ timeout: 180_000 });

  for (const viewport of VIEWPORTS) {
    test.describe(`on a ${viewport.name}`, () => {
      test.use(viewport.use);

      for (const run of LONG_RUNS) {
        const recorded = recording.runs[run.name];
        const ctx = describeBstRun(run.values, run.operation, ` (${run.values.length} nodes) at ${viewport.size}, 5×`);

        test(`${run.name}: today's code line and tree after each of its ${recorded?.steps.length ?? '?'} steps, with the whole tree on screen`, async ({ page, visualiser }) => {
          expect(recorded?.operation, `e2e/fixtures/tree-runs/long.json should hold a recording of "${run.name}" for the operation this test runs`).toEqual(run.operation);
          const bst = new BstPage(page, visualiser);
          const steps = await bst.stepThrough(bstOf(run.values), run.operation, recorded.steps.length, bstOf(run.after), ctx, { readoutShown: viewport.readoutShown });
          const stepped = `${ctx}, Back to the start, then Next step to the end`;
          expect(steps.map((one) => one.step), `${stepped}: the readout's step after each press, from Step 1 to Step ${recorded.steps.length}`).toEqual(recorded.steps.map((_, i) => i + 1));
          expect(firstShown(steps, 'outline'), `${stepped}: the values outlined, in the order they first are`).toEqual(run.outlined.map(String));
          expect(firstShown(steps, 'lit'), `${stepped}: the values filled, in the order they first are`).toEqual(run.lit.map(String));
          const expected = recorded.steps.map((shown): [TreeShown, string] => [shown, 'as recorded from today’s build in e2e/fixtures/tree-runs/long.json']);
          for (const { actual, expected: want, message } of checkRun(steps, expected, ctx)) expect(actual, message).toEqual(want);
        });
      }
    });
  }
});
