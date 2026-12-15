import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import type { SortingStep } from '../support/sorting-drawing';
import { describeView } from '../support/sorting-view';
import { describeRun, SortingPage, type Sort } from '../support/sorting-runs';
import type { DetailedVisualiserPage } from '../support/visualiser-details';
import type { Page } from '@playwright/test';

/**
 * What each sort shows along the way, read from the drawing after chosen steps: which colour each bar is
 * (named after the canvas theme's tokens: plain, accent, compare, pointer, danger), where it stands, and
 * which places the pointers sit under. A row reads left to right; `30[accent]` is a bar lit in the accent
 * colour, `·` an empty place, `grey` a faded bar, and `label plain` a number drawn plain under a lit bar
 * (see `DescribedView` in e2e/support/sorting-view.ts). Every step was read from today's build at 5×,
 * stepping with Next step from the start.
 */

type Shown = { line: number | null; top: string; below: string; pointers: string };

/** Opens `values`, runs `sort` at 5×, goes back to the start (checking the run has `count` steps), and steps to the end. */
const stepThrough = async (page: Page, visualiser: DetailedVisualiserPage, sort: Sort, values: number[], count: number, ctx: string): Promise<SortingStep[]> => {
  const sorting = new SortingPage(page, visualiser);
  await sorting.open(values);
  await sorting.runSortFromTheStart(sort, count, ctx);
  const steps = await sorting.drawing.stepToTheEnd(`${ctx}, Back to the start, then Next step to the end`);
  await sorting.expectEnded(count, [...values].sort((a, b) => a - b), `${ctx}, stepped to the last step`);
  return steps;
};

/** The code line and drawing after step `n`. */
const after = (steps: SortingStep[], n: number): Shown => ({ line: steps[n - 1].line, ...describeView(steps[n - 1].view) });

const row = (top: string, pointers = ''): Omit<Shown, 'line'> => ({ top, below: '', pointers });

test.describe('what each sort shows along the way', () => {
  test.use({ viewport: WIDE });

  test('bubble sort lights the two bars it compares, swaps them past each other, and stops after a pass with no swaps', async ({ page, visualiser }) => {
    const values = [30, 10, 20, 40];
    const ctx = describeRun('bubble', values);
    const steps = await stepThrough(page, visualiser, 'bubble', values, 13, ctx);
    const expected: [number, Shown, string][] = [
      [1, { line: 5, ...row('30[accent] 10[accent] 20 40') }, 'compares 30 and 10: both lit'],
      [2, { line: 6, ...row('10[accent] 30[accent] 20 40') }, 'swaps them: 10 and 30 change places, still lit'],
      [3, { line: 6, ...row('10 30[accent] 20 40') }, '10 goes back to plain'],
      [4, { line: 5, ...row('10 30[accent] 20[accent] 40') }, 'compares 30 and 20'],
      [5, { line: 6, ...row('10 20[accent] 30[accent] 40') }, 'swaps 30 and 20'],
      [7, { line: 5, ...row('10 20 30[accent] 40[accent]') }, 'compares 30 and 40, the last pair of the first pass'],
      [8, { line: 5, ...row('10 20 30 40') }, '30 is not larger, so nothing moves and both go back to plain'],
      [9, { line: 5, ...row('10[accent] 20[accent] 30 40') }, 'the second pass compares 10 and 20'],
      [13, { line: 11, ...row('10 20 30 40') }, 'the second pass made no swaps, so the sort stops: break'],
    ];
    for (const [n, shown, what] of expected) {
      expect(after(steps, n), `${ctx}, after step ${n} of 13 (${what}): the code line and the drawing`).toEqual(shown);
    }
    expect(
      steps.slice(8).map((step) => step.line),
      `${ctx}, steps 9 to 13: the second pass only compares (line 5, never the swap on line 6), then the sort breaks out (line 11) with no third pass`,
    ).toEqual([5, 5, 5, 5, 11]);
  });

  test('bubble sort on a sorted list takes one pass and never moves a bar', async ({ page, visualiser }) => {
    const values = [10, 20, 30, 40];
    const ctx = describeRun('bubble', values);
    const steps = await stepThrough(page, visualiser, 'bubble', values, 7, ctx);
    expect(
      steps.map((step) => step.line),
      `${ctx}: the code line after each step: three comparisons of two steps each (line 5), no swap (line 6), then break (line 11)`,
    ).toEqual([5, 5, 5, 5, 5, 5, 11]);
    expect(
      steps.map((step) => step.view.bars.map((bar) => bar.value).join(' ')),
      `${ctx}: the values left to right after each step; no bar should move`,
    ).toEqual(Array(7).fill('10 20 30 40'));
    expect(after(steps, 1), `${ctx}, after step 1 (compares 10 and 20)`).toEqual({ line: 5, ...row('10[accent] 20[accent] 30 40') });
  });

  test('insertion sort marks the first bar sorted, then moves each next bar left until the bar before it is not larger', async ({ page, visualiser }) => {
    const values = [30, 10, 40, 20];
    const ctx = describeRun('insertion', values);
    const steps = await stepThrough(page, visualiser, 'insertion', values, 23, ctx);
    const expected: [number, Shown, string][] = [
      [1, { line: 3, ...row('30[accent] 10 40 20') }, 'the first bar is marked sorted'],
      [2, { line: 4, ...row('30[accent] 10[compare] 40 20') }, 'the next bar, 10, is lit'],
      [3, { line: 5, ...row('30[compare] 10[compare] 40 20') }, 'the bar before it, 30, is lit to compare'],
      [4, { line: 6, ...row('30[compare] 10[compare] 40 20') }, 'compares 10 with 30'],
      [5, { line: 8, ...row('10[compare] 30[accent] 40 20') }, '30 is larger, so 10 moves left past it and 30 is sorted again'],
      [6, { line: 3, ...row('10[accent] 30[accent] 40 20') }, '10 has reached the front and is marked sorted'],
      [7, { line: 4, ...row('10[accent] 30[accent] 40[compare] 20') }, 'the next bar, 40, is lit'],
      [10, { line: 7, ...row('10[accent] 30[accent] 40[compare] 20') }, '30 is not larger than 40, so 40 stays (break)'],
      [11, { line: 3, ...row('10[accent] 30[accent] 40[accent] 20') }, '40 is marked sorted'],
      [15, { line: 8, ...row('10[accent] 30[accent] 20[compare] 40[accent]') }, '20 moves left past 40'],
      [18, { line: 8, ...row('10[accent] 20[compare] 30[accent] 40[accent]') }, '20 moves left past 30'],
      [19, { line: 5, ...row('10[compare] 20[compare] 30[accent] 40[accent]') }, 'the bar before 20, the sorted 10, is lit to compare'],
      [20, { line: 6, ...row('10[compare] 20[compare] 30[accent] 40[accent]') }, 'compares 20 with 10'],
      [21, { line: 7, ...row('10[accent] 20[compare] 30[accent] 40[accent]') }, '10 is not larger than 20, so 20 stops; quirk: 10 turns sorted here, a step before 20 does'],
      [22, { line: 3, ...row('10[accent] 20[accent] 30[accent] 40[accent]') }, '20 is marked sorted'],
      [23, { line: 11, ...row('10 20 30 40') }, 'the sort ends and every bar goes back to plain'],
    ];
    for (const [n, shown, what] of expected) {
      expect(after(steps, n), `${ctx}, after step ${n} of 23 (${what}): the code line and the drawing`).toEqual(shown);
    }
  });

  test('selection sort marks the front, lights each bar it checks, moves the mark to each new minimum and swaps it to the front', async ({ page, visualiser }) => {
    const values = [30, 10, 40, 20];
    const ctx = describeRun('selection', values);
    const steps = await stepThrough(page, visualiser, 'selection', values, 20, ctx);
    const expected: [number, Shown, string][] = [
      [1, { line: 3, ...row('30[pointer] 10 40 20') }, 'the front of the unsorted part, 30, is marked'],
      [2, { line: 5, ...row('30[pointer] 10[compare] 40 20') }, 'checks 10'],
      [3, { line: 6, ...row('30 10[pointer] 40 20') }, '10 is the new minimum: the mark moves to it'],
      [4, { line: 5, ...row('30 10[pointer] 40[compare] 20') }, 'checks 40'],
      [5, { line: 5, ...row('30 10[pointer] 40 20[compare]') }, 'checks 20; 40 was not smaller and goes back to plain'],
      [6, { line: 8, ...row('10[pointer] 30[pointer] 40 20') }, 'swaps the minimum, 10, to the front'],
      [7, { line: 2, ...row('10[accent] 30 40 20') }, '10 is sorted'],
      [8, { line: 3, ...row('10[accent] 30[pointer] 40 20') }, 'the next round marks 30'],
      [11, { line: 6, ...row('10[accent] 30 40 20[pointer]') }, '20 is the new minimum'],
      [12, { line: 8, ...row('10[accent] 20[pointer] 40 30[pointer]') }, 'swaps 20 and 30'],
      [18, { line: 2, ...row('10[accent] 20[accent] 30[accent] 40') }, 'the last round ends'],
      [19, { line: 10, ...row('10[accent] 20[accent] 30[accent] 40[accent]') }, 'every bar flashes'],
      [20, { line: 10, ...row('10 20 30 40') }, 'and goes back to plain'],
    ];
    for (const [n, shown, what] of expected) {
      expect(after(steps, n), `${ctx}, after step ${n} of 20 (${what}): the code line and the drawing`).toEqual(shown);
    }
  });

  test('selection sort leaves the front in place when it is already the minimum', async ({ page, visualiser }) => {
    const values = [10, 30, 20];
    const ctx = describeRun('selection', values);
    const steps = await stepThrough(page, visualiser, 'selection', values, 12, ctx);
    const expected: [number, Shown, string][] = [
      [1, { line: 3, ...row('10[pointer] 30 20') }, 'marks the front, 10'],
      [3, { line: 5, ...row('10[pointer] 30 20[compare]') }, 'checks 20; neither 30 nor 20 is smaller'],
      [4, { line: 8, ...row('10[pointer] 30 20') }, 'the swap with itself moves nothing'],
      [5, { line: 2, ...row('10[accent] 30 20') }, '10 is sorted where it was'],
      [9, { line: 8, ...row('10[accent] 20[pointer] 30[pointer]') }, 'the next round swaps 20 to the front of the unsorted part'],
    ];
    for (const [n, shown, what] of expected) {
      expect(after(steps, n), `${ctx}, after step ${n} of 12 (${what}): the code line and the drawing`).toEqual(shown);
    }
  });

  test('merge sort lights the range it merges, moves bars down to a second row in merged order, then back up', async ({ page, visualiser }) => {
    const values = [30, 10, 40, 20];
    const ctx = describeRun('merge', values);
    const steps = await stepThrough(page, visualiser, 'merge', values, 17, ctx);
    const expected: [number, Shown, string][] = [
      [1, { line: 1, ...row('30[compare] 10[compare] 40 20') }, 'lights the range it merges first, 30 and 10'],
      [2, { line: 15, ...row('30[pointer] 10[pointer] 40 20') }, 'compares 30 and 10'],
      [3, { line: 16, top: '30[pointer] · 40 20', below: '10[accent] · · ·', pointers: '' }, '10 is smaller and moves down to the second row: two rows'],
      [4, { line: 19, top: '· · 40 20', below: '10[accent] 30[accent] · ·', pointers: '' }, '30 follows it down'],
      [5, { line: 1, ...row('10 30 40[compare] 20[compare]') }, 'both move back up in merged order, and the next range, 40 and 20, is lit'],
      [7, { line: 16, top: '10 30 40[pointer] ·', below: '· · 20[accent] ·', pointers: '' }, '20 moves down'],
      [9, { line: 1, ...row('10[compare] 30[compare] 20[compare] 40[compare]') }, 'the whole list is lit to merge'],
      [11, { line: 14, top: '· 30[compare] 20[pointer] 40[compare]', below: '10[accent] · · ·', pointers: '' }, '10 moves down first'],
      [16, { line: 20, top: '· · · ·', below: '10[accent] 20[accent] 30[accent] 40[accent]', pointers: '' }, 'every bar is on the second row, in order'],
      [17, { line: 24, ...row('10 20 30 40') }, 'they move back up, plain'],
    ];
    for (const [n, shown, what] of expected) {
      expect(after(steps, n), `${ctx}, after step ${n} of 17 (${what}): the code line and the drawing`).toEqual(shown);
    }
  });
});
