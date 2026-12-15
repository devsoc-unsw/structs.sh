import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import type { SortingStep } from '../support/sorting-drawing';
import { describeView } from '../support/sorting-view';
import { describeRun, SortingPage } from '../support/sorting-runs';

/**
 * What quick sort shows along the way on [30, 40, 10, 50, 20], read from the drawing after chosen steps
 * (the notation is described in sorting-along-the-way.spec.ts and `DescribedView`). Quick sort draws two
 * pointers under the row: `i` in the theme's pointer colour, drawn first, and `j` in its danger colour;
 * both turn to the compare colour when a range is too small to partition. Every step was read from
 * today's build at 5×, stepping with Next step from the start.
 *
 * Quirks pinned here: the pointers are set to a range even when it is empty, so `j` is drawn left of the
 * first bar (place -1) and `i` right of the last (place 5); the bars marked sorted keep their numbers plain
 * and stay faded; and the last step turns every bar back to plain, so a user sees every bar marked sorted
 * at the step before the last, not at the end.
 */

const VALUES = [30, 40, 10, 50, 20];
const CTX = describeRun('quick', VALUES);
const STEPS = 50;

type Shown = { line: number | null; top: string; below: string; pointers: string };
const after = (steps: SortingStep[], n: number): Shown => ({ line: steps[n - 1].line, ...describeView(steps[n - 1].view) });
const shown = (line: number, top: string, pointers: string): Shown => ({ line, top, below: '', pointers });
const SORTED = '[accent label plain grey]';

test.describe('what quick sort shows along the way', () => {
  test.use({ viewport: WIDE });

  let steps: SortingStep[] = [];

  test.beforeEach(async ({ page, visualiser }) => {
    const sorting = new SortingPage(page, visualiser);
    await sorting.open(VALUES);
    await sorting.runSortFromTheStart('quick', STEPS, CTX);
    steps = await sorting.drawing.stepToTheEnd(`${CTX}, Back to the start, then Next step to the end`);
    await sorting.expectEnded(STEPS, [10, 20, 30, 40, 50], `${CTX}, stepped to the last step`);
  });


  test('the first partition lights its pivot, moves i and j, colours both sides and swaps the pivot into place', () => {
    for (const [n, want, what] of [
      [1, shown(5, '30 40 10 50 20', 'pointer@0 danger@4'), 'i and j appear under the ends of the range'],
      [2, shown(11, '30[compare] 40 10 50 20', 'pointer@0 danger@4'), 'the pivot is the leftmost bar, 30'],
      [3, shown(12, '30[compare] 40 10 50 20', 'pointer@1 danger@4'), 'i moves to the bar after the pivot'],
      [4, shown(14, '30[compare] 40[pointer] 10 50 20', 'pointer@1 danger@4'), 'i checks 40, which is larger than the pivot'],
      [5, shown(15, '30[compare] 40[pointer] 10 50 20[danger]', 'pointer@1 danger@4'), 'j checks 20, which is smaller'],
      [6, shown(17, '30[compare] 20[danger] 10 50 40[pointer]', 'pointer@1 danger@4'), '40 and 20 swap, keeping their colours'],
      [8, shown(14, '30[compare] 20[pointer] 10 50 40[pointer]', 'pointer@2 danger@4'), 'i moves on one bar'],
      [13, shown(15, '30[compare] 20[pointer] 10[pointer] 50[pointer] 40[danger]', 'pointer@3 danger@3'), 'j moves back one bar and meets i'],
      [15, shown(16, '30[compare] 20[pointer] 10[pointer] 50[danger] 40[danger]', 'pointer@3 danger@3'), 'the side smaller than the pivot is in the pointer colour, the larger side in danger'],
      [17, shown(19, '30[compare] 20[pointer] 10[pointer] 50[compare] 40[danger]', 'pointer@3 danger@2'), 'j moves to where the pivot goes'],
      [18, shown(20, '10[pointer] 20[pointer] 30[compare] 50[compare] 40[danger]', 'pointer@3 danger@2'), 'the pivot swaps into place with 10'],
      [19, shown(21, '10 20 30 50 40', 'pointer@3 danger@2'), 'the partition is done and every bar is plain'],
    ] as [number, Shown, string][]) {
      expect(after(steps, n), `${CTX}, after step ${n} of ${STEPS} (${what}): the code line, the drawing and the pointers`).toEqual(want);
    }
  });

  test('i and j are drawn at every step but the last, and move one bar at a time except when a new range starts', () => {
    const names = ['i', 'j'];
    // The steps where today's build moves a pointer more than one bar, each to the start of a new range (read
    // from it, code line 6 or 7). The other new ranges (step 31, the empty range left of 10, and step 46, 40
    // alone) are one bar or less from where the pointers were.
    const NEW_RANGES: [number, string][] = [
      [20, 'recursing on 10 and 20, left of the pivot 30'],
      [33, 'recursing on 20 alone, right of the pivot 10'],
      [35, 'recursing on 50 and 40, right of the pivot 30'],
      [48, 'recursing on the empty range right of 50'],
    ];
    const jumps = new Map(NEW_RANGES);
    const problems = steps.slice(0, STEPS - 1).flatMap((step, index) => {
      const drawn = step.view.pointers;
      const missing = drawn.length === 2 ? [] : [`step ${step.step}: ${drawn.length} pointers drawn (${drawn.map((pointer) => `${pointer.colour}@${pointer.slot}`).join(' ') || 'none'}), not both i and j`];
      const before = index === 0 ? [] : steps[index - 1].view.pointers;
      if (missing.length || before.length !== 2 || jumps.has(step.step)) return missing;
      return drawn.flatMap((pointer, which) => {
        const jump = Math.abs(pointer.slot - before[which].slot);
        return jump > 1 ? [`step ${step.step}: the ${names[which]} pointer jumped ${jump} places, from ${before[which].slot} to ${pointer.slot}`] : [];
      });
    });
    const unused = NEW_RANGES.filter(([n]) => {
      const [was, now] = [steps[n - 2].view.pointers, steps[n - 1].view.pointers];
      return !now.some((pointer, which) => Math.abs(pointer.slot - (was[which]?.slot ?? pointer.slot)) > 1);
    });
    expect(
      problems,
      `${CTX}, steps 1 to ${STEPS - 1}: both pointers, i then j, should be drawn at every step, and neither should move more than one bar from one step to the next except where a new range starts (${NEW_RANGES.map(([n, what]) => `step ${n}: ${what}`).join('; ')}); received each step where one was missing or jumped`,
    ).toEqual([]);
    expect(
      unused.map(([n, what]) => `step ${n}: ${what}`),
      `${CTX}: at each step listed as starting a new range, a pointer should jump more than one bar; received the listed steps where neither did`,
    ).toEqual([]);
  });

  test('the bars outside the range being sorted are greyed out, and each smaller range takes its leftmost bar as pivot', () => {
    for (const [n, want, what] of [
      [20, shown(6, '10 20 30[grey] 50[grey] 40[grey]', 'pointer@0 danger@1'), 'recursing on 10 and 20: the other bars are greyed out and the pointers move to the new range'],
      [22, shown(11, '10[compare] 20 30[grey] 50[grey] 40[grey]', 'pointer@0 danger@1'), 'the pivot of the new range is its leftmost bar, 10'],
      [35, shown(7, `10${SORTED} 20${SORTED} 30${SORTED} 50 40`, 'pointer@3 danger@4'), 'the left side is marked sorted, and the range 50, 40 is the only one not greyed'],
      [37, shown(11, `10${SORTED} 20${SORTED} 30${SORTED} 50[compare] 40`, 'pointer@3 danger@4'), 'the pivot of the right range is its leftmost bar, 50'],
      [44, shown(20, `10${SORTED} 20${SORTED} 30${SORTED} 40[compare] 50[compare]`, 'pointer@4 danger@4'), '50 swaps into place with 40'],
    ] as [number, Shown, string][]) {
      expect(after(steps, n), `${CTX}, after step ${n} of ${STEPS} (${what}): the code line, the drawing and the pointers`).toEqual(want);
    }
  });

  test('pointers set to an empty range are drawn off the ends of the row', () => {
    for (const [n, want, what] of [
      [31, shown(6, '10[grey] 20[grey] 30[grey] 50[grey] 40[grey]', 'pointer@0 danger@-1'), 'recursing on the empty range left of 10: j is drawn left of the first bar'],
      [32, shown(4, '10[grey] 20[grey] 30[grey] 50[grey] 40[grey]', 'compare@0 compare@-1'), 'the range is too small to partition, so both pointers turn to the compare colour'],
      [48, shown(7, `10${SORTED} 20${SORTED} 30${SORTED} 40${SORTED} 50${SORTED}`, 'pointer@5 danger@4'), 'recursing on the empty range right of 50: i is drawn right of the last bar'],
    ] as [number, Shown, string][]) {
      expect(after(steps, n), `${CTX}, after step ${n} of ${STEPS} (${what}): the code line, the drawing and the pointers`).toEqual(want);
    }
  });

  test('every bar is marked sorted at the step before the last, and the last step leaves them plain with the pointers gone', () => {
    for (const [n, want, what] of [
      [49, shown(4, `10${SORTED} 20${SORTED} 30${SORTED} 40${SORTED} 50${SORTED}`, 'compare@5 compare@4'), 'every bar is marked sorted'],
      [50, shown(4, '10 20 30 40 50', ''), 'the end: every bar plain and at full strength, and the pointers gone'],
    ] as [number, Shown, string][]) {
      expect(after(steps, n), `${CTX}, after step ${n} of ${STEPS} (${what}): the code line, the drawing and the pointers`).toEqual(want);
    }
  });
});
