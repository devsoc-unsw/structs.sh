import { test, expect } from '../support/test';
import { restingTreeOf } from '../support/crumbs-drawings';
import { counterProblems, stageCountName, type Position, type SteppedRun } from '../support/crumbs-readouts';
import { AVL_CASES, FORCED_CASES, UPSET_CASES, avlCrumb, upsetCrumb } from '../support/crumbs-structure-cases';

/**
 * Visualiser rewrite 0f: the tree crumbs' live counters and final trees on /crumbs, which the Rust engine must
 * match. Inputs and hand-worked counts are in crumbs-structure-cases.ts. Each tree is checked at today's exact
 * layout: every key's column (its place in order) and depth, and every edge, so its parent and side.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const LAYOUT = 'each node as value@column,depth, each edge as parent→child';
const BOTH = { statuses: ['BST nodes passed', 'AVL nodes passed'], stages: ['BST', 'AVL tree'] };
/** `run` with Margin left out of every position, so `counterProblems` checks only the counts, which only rise. */
const withoutMargin = (run: SteppedRun): SteppedRun => {
  const drop = ({ counters: { Margin: _margin, ...counters }, ...rest }: Position): Position => ({ ...rest, counters });
  return { start: drop(run.start), forward: run.forward.map(drop), backward: run.backward.map(drop), restart: drop(run.restart) };
};
/** One line for each position where Margin isn't AVL nodes passed − BST nodes passed. Margin itself may fall. */
const marginProblems = (run: SteppedRun): string[] =>
  [run.start, ...run.forward, ...run.backward, run.restart]
    .filter(({ counters: c }) => c.Margin !== c['AVL nodes passed'] - c['BST nodes passed'])
    .map(({ step, counters: c }) => `at "${step}" Margin is ${c.Margin}, not AVL ${c['AVL nodes passed']} − BST ${c['BST nodes passed']}`);
const bothCounts = (bst: number, avl: number) => ({
  'BST nodes passed': bst,
  'AVL nodes passed': avl,
  [stageCountName('BST')]: bst,
  [stageCountName('AVL tree')]: avl,
});

test.describe('crumbs AVL: Rotations and the final tree', () => {
  for (const { name, values, rotations, tree, why } of AVL_CASES) {
    test(`${name}: Rotations and Score after Skip, and the final tree`, async ({ crumbsPage, crumbsTemplate, crumbsDrawings, crumbsReadouts }) => {
      const ctx = `AVL crumb, insert order ${fmt(values)} (${name})`;
      await crumbsPage.serve(avlCrumb(values));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const end = await crumbsReadouts.settled({ statuses: ['Rotations'] }, false, `${ctx} after Skip`);
      expect(end.counters, `${ctx}: after Skip the live Rotations count should be ${rotations}: ${why}`).toEqual({ Rotations: rotations });
      await crumbsTemplate.expectScored({ score: rotations }, `${ctx}: the evaluator's Score should equal the live count`);
      await expect
        .poll(() => crumbsDrawings.tree(), { message: `${ctx}: after Skip the AVL tree stage should draw the tree with preorder ${fmt(tree)} at rest (${LAYOUT})` })
        .toEqual(restingTreeOf(tree));
    });
  }

  test.describe('stepping', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('Next step never lowers Rotations, Previous step never raises it, and Back to the start resets it', async ({ crumbsPage, crumbsReadouts }) => {
      const { values, rotations } = AVL_CASES[4];
      const ctx = `AVL crumb, insert order ${fmt(values)} (a right-left, counting 2)`;
      await crumbsPage.serve(avlCrumb(values));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const run = await crumbsReadouts.stepThrough({ statuses: ['Rotations'] }, ctx);
      expect(
        counterProblems(run, { Rotations: 0 }, { Rotations: rotations }),
        `${ctx}: stepping from Back to the start to the end and back should only raise Rotations going forward, from 0 to ${rotations} (each line is a problem)`,
      ).toEqual([]);
    });
  });
});

test.describe('crumbs forced order: the final tree', () => {
  for (const { name, crumb, run, scored, tree, why } of FORCED_CASES) {
    test(`${name}: Increasing run, the Score or Try result, and the tree the order builds`, async ({ crumbsPage, crumbsTemplate, crumbsDrawings, crumbsReadouts }) => {
      const ctx = `forced-order crumb, insert order ${fmt(crumb.values)}, target preorder ${fmt(crumb.targetTree)} (${name})`;
      await crumbsPage.serve(crumb);
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const end = await crumbsReadouts.settled({ statuses: ['Increasing run'] }, false, `${ctx} after Skip`);
      expect(end.counters, `${ctx}: Increasing run should be ${run}: ${why}`).toEqual({ 'Increasing run': run });
      await crumbsTemplate.expectScored(scored, `${ctx}: the evaluator should score the run only when the order builds the target`);
      await expect
        .poll(() => crumbsDrawings.tree(), { message: `${ctx}: after Skip the BST stage should draw the tree the order builds (preorder ${fmt(tree)}) at rest (${LAYOUT})` })
        .toEqual(restingTreeOf(tree));
    });
  }

  test.describe('stepping', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('Increasing run stays fixed at every step', async ({ crumbsPage, crumbsReadouts }) => {
      const { crumb, run } = FORCED_CASES[4];
      const ctx = `forced-order crumb, insert order ${fmt(crumb.values)}`;
      await crumbsPage.serve(crumb);
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const stepped = await crumbsReadouts.stepThrough({ statuses: ['Increasing run'] }, ctx);
      expect(
        counterProblems(stepped, { 'Increasing run': run }, { 'Increasing run': run }),
        `${ctx}: Increasing run is worked out from the order, not counted by the stage, so it should stay ${run} at every step (each line is a problem)`,
      ).toEqual([]);
    });
  });
});

test.describe('crumbs upset: nodes passed, Margin and both final trees', () => {
  for (const { name, values, bst, avl, margin, scored, bstTree, avlTree, why } of UPSET_CASES) {
    test(`${name}: both counts, the count beside each stage, Margin, the Score or Try result, and both trees`, async ({ crumbsPage, crumbsTemplate, crumbsDrawings, crumbsReadouts }) => {
      const ctx = `upset crumb, insert order ${fmt(values)} (${name})`;
      await crumbsPage.serve(upsetCrumb(values));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const end = await crumbsReadouts.settled({ ...BOTH, statuses: [...BOTH.statuses, 'Margin'] }, false, `${ctx} after Skip`);
      expect(
        end.counters,
        `${ctx}: after Skip both readouts and the count beside each stage should be BST ${bst} and AVL ${avl} (${why}), and Margin AVL − BST = ${margin}, negative when the BST passes more`,
      ).toEqual({ ...bothCounts(bst, avl), Margin: margin });
      await crumbsTemplate.expectScored(scored, `${ctx}: the evaluator should agree with the live counts (BST ${bst}, AVL ${avl})`);
      await expect
        .poll(() => crumbsDrawings.tree('BST'), { message: `${ctx}: after Skip the BST stage should draw the tree with preorder ${fmt(bstTree)} at rest (${LAYOUT})` })
        .toEqual(restingTreeOf(bstTree));
      await expect
        .poll(() => crumbsDrawings.tree('AVL tree'), { message: `${ctx}: after Skip the AVL tree stage should draw the tree with preorder ${fmt(avlTree)} at rest (${LAYOUT})` })
        .toEqual(restingTreeOf(avlTree));
    });
  }

  test.describe('stepping', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('Next step never lowers either count or the count beside either stage, Previous step never raises them, Back to the start resets them, and Margin is AVL − BST at every step', async ({ crumbsPage, crumbsReadouts }) => {
      const { values, bst, avl } = UPSET_CASES[2];
      const ctx = `upset crumb, insert order ${fmt(values)}`;
      await crumbsPage.serve(upsetCrumb(values));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const run = await crumbsReadouts.stepThrough({ ...BOTH, statuses: [...BOTH.statuses, 'Margin'] }, ctx);
      expect(
        counterProblems(withoutMargin(run), bothCounts(0, 0), bothCounts(bst, avl)),
        `${ctx}: stepping from Back to the start to the end and back should only raise the counts going forward, from 0 to BST ${bst} and AVL ${avl} (each line is a problem)`,
      ).toEqual([]);
      expect(
        { atStart: run.start.counters.Margin, afterRestart: run.restart.counters.Margin },
        `${ctx}: Back to the start should reset Margin to 0, both times`,
      ).toEqual({ atStart: 0, afterRestart: 0 });
      expect(
        marginProblems(run),
        `${ctx}: at every position while stepping, Margin should be AVL nodes passed − BST nodes passed (each line is a problem)`,
      ).toEqual([]);
    });
  });
});
