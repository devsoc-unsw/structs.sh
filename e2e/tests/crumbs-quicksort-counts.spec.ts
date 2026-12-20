import { test, expect } from '../support/test';
import { restingBars } from '../support/crumbs-drawings';
import { QUICKSORT_CASES, QUICKSORT_EXISTING, STEP_CARD_RUN, quicksortCrumb } from '../support/crumbs-sorting-cases';

/**
 * Visualiser rewrite 0f: quicksort's live Comparisons count, final drawing and Step card on /crumbs, which the
 * Rust engine must match. Inputs and hand-worked counts are in crumbs-sorting-cases.ts.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const sorted = (values: readonly number[]) => [...values].sort((a, b) => a - b);
/** A Step card comparison without its bracketed accessible name, as the phone strip shows it. */
const withoutName = (comparison: string) => comparison.replace(/ \(.*\)$/, '');

test.describe('crumbs quicksort: Comparisons and the final drawing', () => {
  for (const { name, values, comparisons, why } of QUICKSORT_CASES) {
    test(`${name}: Comparisons and Score after Skip, and the bars drawn sorted`, async ({ crumbsPage, crumbsTemplate, crumbsDrawings, crumbsReadouts }) => {
      const ctx = `quicksort crumb ${fmt(values)} (${name})`;
      await crumbsPage.serve(quicksortCrumb(values));
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      const end = await crumbsReadouts.settled({ statuses: ['Comparisons'] }, false, `${ctx} after Skip`);
      expect(end.counters, `${ctx}: after Skip the live Comparisons count should be ${comparisons}: ${why}`).toEqual({ Comparisons: comparisons });
      await crumbsTemplate.expectScored({ score: comparisons }, `${ctx}: the evaluator's Score should equal the live count`);
      await expect
        .poll(() => crumbsDrawings.bars(), { message: `${ctx}: after Skip the Quicksort stage should draw the bars sorted, all plain, with no pointers` })
        .toEqual(restingBars(sorted(values)));
    });
  }

  test('the existing crumb #12 start ends drawn sorted', async ({ crumbsPage, crumbsDrawings }) => {
    const ctx = `quicksort crumb ${fmt(QUICKSORT_EXISTING.values)} (crumb #12 start)`;
    await crumbsPage.serve(quicksortCrumb(QUICKSORT_EXISTING.values));
    await crumbsPage.open();
    await crumbsPage.run();
    await crumbsPage.skip(ctx);
    await expect
      .poll(() => crumbsDrawings.bars(), { message: `${ctx}: after Skip the Quicksort stage should draw the bars sorted, all plain, with no pointers` })
      .toEqual(restingBars(sorted(QUICKSORT_EXISTING.values)));
  });
});

test.describe('crumbs quicksort: the Step card', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const { values, comparisons, steps } = STEP_CARD_RUN;
  const ctx = `quicksort crumb ${fmt(values)}`;
  const expected = steps.map(([count, pivot, comparison], i) => `Step ${i + 1} of ${steps.length}: Comparisons ${count}, Pivot ${pivot}, comparison ${comparison}`);

  test('shows – before Run, the pivot and each comparison while stepping, – at the end, and Previous step brings each step back', async ({ crumbsPage, crumbsReadouts }) => {
    await crumbsPage.serve(quicksortCrumb(values));
    await crumbsPage.open();
    expect(await crumbsReadouts.readStepCard(ctx), `${ctx}: before Run the Step card should show – for the pivot and the comparison`).toEqual({ pivot: '–', comparison: '–' });

    await crumbsPage.run();
    await crumbsPage.skip(ctx);
    const end = await crumbsReadouts.settled({ statuses: ['Comparisons'] }, true, `${ctx} after Skip`);
    expect(end, `${ctx}: after Skip the run should end at step ${steps.length} with ${comparisons} comparisons and the Step card back to –`).toEqual({
      step: `Step ${steps.length} of ${steps.length}`,
      counters: { Comparisons: comparisons },
      card: { pivot: '–', comparison: '–' },
    });

    await crumbsPage.transport.rewind();
    const start = await crumbsReadouts.settled({ statuses: ['Comparisons'] }, true, `${ctx} Back to the start`);
    expect(start, `${ctx}: Back to the start should show step 0, Comparisons 0 and – on the Step card`).toEqual({
      step: `Step 0 of ${steps.length}`,
      counters: { Comparisons: 0 },
      card: { pivot: '–', comparison: '–' },
    });
    const show = (p: { step: string; counters: Record<string, number>; card?: { pivot: string; comparison: string } }) =>
      `${p.step}: Comparisons ${p.counters.Comparisons}, Pivot ${p.card?.pivot}, comparison ${p.card?.comparison}`;

    const forward = (await crumbsReadouts.walk('Next step', { statuses: ['Comparisons'] }, true, ctx)).map(show);
    expect(
      forward,
      `${ctx}: after each Next step from the start, Comparisons, the Pivot row and the comparison (with ✓ or ✗, its swatch's colour token and its accessible name) should read as hand-worked in STEP_CARD_RUN`,
    ).toEqual(expected);

    const backward = (await crumbsReadouts.walk('Previous step', { statuses: ['Comparisons'] }, true, ctx)).map(show);
    const back = [...expected.slice(0, -1)].reverse();
    back.push(`Step 0 of ${steps.length}: Comparisons 0, Pivot –, comparison –`);
    expect(backward, `${ctx}: each Previous step from the end should bring back that step's Comparisons, pivot and comparison exactly as Next step showed them`).toEqual(back);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('the strip above the array shows the same comparison, the count against the goal, and the tries left', async ({ crumbsPage, crumbsReadouts }) => {
      const phone = `${ctx} at 390x844 touch`;
      await crumbsPage.serve(quicksortCrumb(values));
      await crumbsPage.open();
      expect(await crumbsReadouts.readPhoneStrip(phone), `${phone}: before Run the phone strip should show 0 / 99, no comparison and 3 tries left`).toEqual({
        shown: true,
        count: '0',
        goal: '/ 99',
        outcome: '',
        comparison: '–',
        left: '3 left',
      });

      await crumbsPage.run();
      await crumbsPage.skip(phone);
      await crumbsReadouts.settled({ statuses: ['Comparisons'] }, true, `${phone} after Skip`);
      // Scoring and saving the try finish after playback ends, so the strip can still read "3 left" for a moment.
      await expect
        .poll(() => crumbsReadouts.readPhoneStrip(phone), { message: `${phone}: after Skip the strip should come to show ${comparisons} / 99, no comparison and 2 tries left` })
        .toEqual({
          shown: true,
          count: String(comparisons),
          goal: '/ 99',
          outcome: '',
          comparison: '–',
          left: '2 left',
        });

      // Step 14 is the first final `a[i] < pivot` comparison, so steps 1 to 14 show all three kinds.
      await crumbsPage.transport.rewind();
      for (const [i, [count, , comparison]] of steps.slice(0, 14).entries()) {
        const at = await crumbsReadouts.step('Next step', { statuses: ['Comparisons'] }, true, `${phone} Next step ${i + 1}`);
        const strip = await crumbsReadouts.readPhoneStrip(`${phone} step ${i + 1}`);
        const shownComparison = withoutName(comparison);
        expect(
          { ...strip, card: withoutName(at.card?.comparison ?? '') },
          `${phone}, ${at.step}: the strip should stay shown, with the live count ${count} against the goal / 99, the Step card's comparison (${shownComparison}, with the same swatch token) and 2 tries left`,
        ).toEqual({ shown: true, count: String(count), goal: '/ 99', outcome: '', comparison: shownComparison, left: '2 left', card: shownComparison });
      }
    });
  });
});
