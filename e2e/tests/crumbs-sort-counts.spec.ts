import { test, expect } from '../support/test';
import { restingBars } from '../support/crumbs-drawings';
import { counterProblems, stageCountName } from '../support/crumbs-readouts';
import {
  BUBBLE_CASES,
  BUBBLE_EXISTING,
  BUBBLE_ONE,
  INSERTION_MERGE_CASES,
  INSERTION_MERGE_EXISTING,
  bubbleCrumb,
  insertionMergeCrumb,
} from '../support/crumbs-sorting-cases';

/**
 * Visualiser rewrite 0f: bubble sort's and insertion-vs-merge's live counters and final drawings on /crumbs, which
 * the Rust engine must match. Inputs and hand-worked counts are in crumbs-sorting-cases.ts.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const sorted = (values: readonly number[]) => [...values].sort((a, b) => a - b);
const STAGES = ['Insertion sort', 'Merge sort'] as const;
const BOTH = { statuses: ['Insertion comparisons', 'Merge comparisons'], stages: STAGES };
const bothCounts = (insertion: number, merge: number) => ({
  'Insertion comparisons': insertion,
  'Merge comparisons': merge,
  [stageCountName('Insertion sort')]: insertion,
  [stageCountName('Merge sort')]: merge,
});

test.describe('crumbs bubble: Passes, Swaps and the final drawing', () => {
  for (const { name, values, passes, swaps, why } of BUBBLE_CASES) {
    test(`${name}: Passes, Swaps and Score after Skip, and the bars drawn sorted`, async ({ crumbsPage, crumbsTemplate, crumbsDrawings, crumbsReadouts }) => {
      const ctx = `bubble crumb ${fmt(values)} (${name}), target ${passes} passes`;
      await crumbsPage.serve(bubbleCrumb(values, passes));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const end = await crumbsReadouts.settled({ statuses: ['Passes', 'Swaps'] }, false, `${ctx} after Skip`);
      expect(end.counters, `${ctx}: after Skip the live counts should be Passes ${passes} and Swaps ${swaps}: ${why}`).toEqual({ Passes: passes, Swaps: swaps });
      await crumbsTemplate.expectScored({ score: swaps }, `${ctx}: the try takes the target ${passes} passes, so the evaluator's Score should be its swaps, as the live count says`);
      await expect
        .poll(() => crumbsDrawings.bars(), { message: `${ctx}: after Skip the Bubble sort stage should draw the bars sorted, all plain, with nothing below the row` })
        .toEqual(restingBars(sorted(values)));
    });
  }

  test('one value: the run is one step that ends at once, with no passes or swaps, and the bar drawn', async ({ crumbsPage, crumbsTemplate, crumbsDrawings, crumbsReadouts }) => {
    const { values, passes, swaps, why } = BUBBLE_ONE;
    const ctx = `bubble crumb ${fmt(values)} (one value), target 0 passes`;
    await crumbsPage.serve(bubbleCrumb(values, passes));
    await crumbsPage.open();
    await crumbsPage.run();
    await crumbsPage.waitForRunToFinish();
    const end = await crumbsReadouts.settled({ statuses: ['Passes', 'Swaps'] }, false, `${ctx} at the end`);
    expect(end, `${ctx}: the run should be a single step (line 11), so it ends before Skip can be pressed, at Passes 0 and Swaps 0: ${why}`).toEqual({
      step: 'Step 1 of 1',
      counters: { Passes: passes, Swaps: swaps },
    });
    await crumbsTemplate.expectScored({ score: swaps }, `${ctx}: 0 passes is the target, so the evaluator's Score should be 0 swaps`);
    await expect.poll(() => crumbsDrawings.bars(), { message: `${ctx}: the Bubble sort stage should draw the one bar, plain` }).toEqual(restingBars(values));
  });

  test('the existing crumb #21 start ends drawn sorted', async ({ crumbsPage, crumbsDrawings }) => {
    const ctx = `bubble crumb ${fmt(BUBBLE_EXISTING.values)} (crumb #21 start)`;
    await crumbsPage.serve(bubbleCrumb(BUBBLE_EXISTING.values, 5));
    await crumbsPage.open();
    await crumbsPage.run();
    await crumbsPage.skip(ctx);
    await expect
      .poll(() => crumbsDrawings.bars(), { message: `${ctx}: after Skip the Bubble sort stage should draw the bars sorted, all plain` })
      .toEqual(restingBars(sorted(BUBBLE_EXISTING.values)));
  });

  test.describe('stepping', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    /**
     * Quirk pinned from today's build: bubble's last step (line 11, bubble.ts) is the only step with no timestamp of
     * its own and lasts 26 ms, and Previous step goes back to a step time more than 25 ms earlier, so from the last
     * step it lands two steps back ("Step 15 of 15" to "Step 13 of 15" here). Every other press moves one step.
     */
    test('Next step never lowers Passes or Swaps, Previous step never raises them, and Back to the start resets them', async ({ crumbsPage, crumbsReadouts }) => {
      const { values, passes, swaps } = BUBBLE_CASES[1];
      const ctx = `bubble crumb ${fmt(values)}`;
      await crumbsPage.serve(bubbleCrumb(values, passes));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const run = await crumbsReadouts.stepThrough({ statuses: ['Passes', 'Swaps'] }, `${ctx} (Previous step from the last step skips back 2, a pinned quirk)`, 2);
      expect(
        counterProblems(run, { Passes: 0, Swaps: 0 }, { Passes: passes, Swaps: swaps }),
        `${ctx}: stepping from Back to the start to the end and back should only raise Passes and Swaps going forward, from 0 to ${passes} and ${swaps} (each line is a problem)`,
      ).toEqual([]);
    });
  });
});

test.describe('crumbs insertion beats merge: both comparison counts and both final drawings', () => {
  for (const { name, values, insertion, merge, scored, why } of INSERTION_MERGE_CASES) {
    test(`${name}: both counts, the count beside each stage, the Score or Try result, and both stages drawn sorted`, async ({ crumbsPage, crumbsTemplate, crumbsDrawings, crumbsReadouts }) => {
      const ctx = `insertion-vs-merge crumb ${fmt(values)} (${name})`;
      await crumbsPage.serve(insertionMergeCrumb(values));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const end = await crumbsReadouts.settled(BOTH, false, `${ctx} after Skip`);
      expect(end.counters, `${ctx}: after Skip both readouts and the count beside each stage should be insertion ${insertion} and merge ${merge}: ${why}`).toEqual(bothCounts(insertion, merge));
      await crumbsTemplate.expectScored(scored, `${ctx}: the evaluator should agree with the live counts (insertion ${insertion}, merge ${merge})`);
      for (const stage of STAGES) {
        await expect
          .poll(() => crumbsDrawings.bars(stage), { message: `${ctx}: after Skip the "${stage}" stage should draw the bars sorted, all plain, on one row` })
          .toEqual(restingBars(sorted(values)));
      }
    });
  }

  test('the existing crumb #22 start ends with both stages drawn sorted', async ({ crumbsPage, crumbsDrawings }) => {
    const ctx = `insertion-vs-merge crumb ${fmt(INSERTION_MERGE_EXISTING.values)} (crumb #22 start)`;
    await crumbsPage.serve(insertionMergeCrumb(INSERTION_MERGE_EXISTING.values));
    await crumbsPage.open();
    await crumbsPage.run();
    await crumbsPage.skip(ctx);
    for (const stage of STAGES) {
      await expect
        .poll(() => crumbsDrawings.bars(stage), { message: `${ctx}: after Skip the "${stage}" stage should draw the bars sorted, all plain, on one row` })
        .toEqual(restingBars(sorted(INSERTION_MERGE_EXISTING.values)));
    }
  });

  test.describe('stepping', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('Next step never lowers either count or the count beside either stage, Previous step never raises them, and Back to the start resets them', async ({ crumbsPage, crumbsReadouts }) => {
      const { values, insertion, merge } = INSERTION_MERGE_CASES[3];
      const ctx = `insertion-vs-merge crumb ${fmt(values)}`;
      await crumbsPage.serve(insertionMergeCrumb(values));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const run = await crumbsReadouts.stepThrough(BOTH, ctx);
      expect(
        counterProblems(run, bothCounts(0, 0), bothCounts(insertion, merge)),
        `${ctx}: stepping from Back to the start to the end and back should only raise the counts going forward, from 0 to insertion ${insertion} and merge ${merge} (each line is a problem)`,
      ).toEqual([]);
    });
  });
});
