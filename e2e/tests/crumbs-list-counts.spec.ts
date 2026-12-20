import { test, expect } from '../support/test';
import { restingListOf } from '../support/crumbs-drawings';
import { counterProblems } from '../support/crumbs-readouts';
import { DRIFT_26 } from '../support/crumbs-list-fixtures';
import { DRIFT_CASES, driftCrumb } from '../support/crumbs-structure-cases';

/**
 * Visualiser rewrite 0f: Index drift's live counters and final list on /crumbs, one run per branch of
 * linkedListRun.ts, which the Rust engine must match. Inputs and hand-worked counts are in crumbs-structure-cases.ts.
 * A run that stops before an out-of-range delete can't be reached from the page (the builder refuses that delete),
 * so the Rust engine's own tests cover it.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const COUNTERS = { statuses: ['Operations', 'Nodes walked', 'Cost'] };
const counts = (operations: number, walked: number) => ({ Operations: operations, 'Nodes walked': walked, Cost: operations + walked });

test.describe('crumbs index drift: Operations, Nodes walked, Cost and the final list', () => {
  for (const { name, start, operations, listed, count, walked, final, why } of DRIFT_CASES) {
    test(`${name}: the counters, Score and the list drawn at the end`, async ({ crumbsPage, crumbsTemplate, crumbsDrawings, crumbsReadouts }) => {
      const ctx = `index-drift crumb, start ${fmt(start)}, operations ${listed.join(', ')} (${name})`;
      const cost = count + walked;
      await crumbsPage.serve(driftCrumb(start, final));
      await crumbsTemplate.operations.open(ctx);
      await crumbsTemplate.operations.build(operations, listed, ctx);
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const end = await crumbsReadouts.settled(COUNTERS, false, `${ctx} after Skip`);
      expect(end.counters, `${ctx}: after Skip the live counts should be Operations ${count}, Nodes walked ${walked} (${why}) and Cost ${count} + ${walked} = ${cost}`).toEqual(counts(count, walked));
      await crumbsTemplate.expectScored({ score: cost }, `${ctx}: the list ends as the target ${fmt(final)}, so the evaluator should Score its cost, as the live count says`);
      await expect
        .poll(() => crumbsDrawings.list(), { message: `${ctx}: after Skip the Linked list stage should draw ${fmt(final)} at rest, with the head arrow on the first node and no pointers` })
        .toEqual(restingListOf(final));
    });
  }

  test.describe('stepping', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('Next step never lowers a counter, Previous step never raises one, and Back to the start resets them', async ({ crumbsPage, crumbsTemplate, crumbsReadouts }) => {
      const { crumb, costly } = DRIFT_26;
      const ctx = `${DRIFT_26.name}, operations ${costly.listed.join(', ')}`;
      await crumbsPage.serve(crumb);
      await crumbsTemplate.operations.open(ctx);
      await crumbsTemplate.operations.build(costly.operations, costly.listed, ctx);
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const run = await crumbsReadouts.stepThrough(COUNTERS, ctx);
      expect(
        counterProblems(run, counts(0, 0), counts(costly.count, costly.walked)),
        `${ctx}: stepping from Back to the start to the end and back should only raise the counts going forward, from 0 to Operations ${costly.count} and Nodes walked ${costly.walked} (each line is a problem)`,
      ).toEqual([]);
    });
  });
});
