import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import type { SortingStep } from '../support/sorting-drawing';
import { describeRun, SORTS, SortingPage, sortingRecording } from '../support/sorting-runs';

/**
 * Each sort on a 30-value list, more than New ever draws, stepped one step at a time from the start to
 * the end. On a desktop the code line after every step is compared with the recording in
 * e2e/fixtures/sorting-runs/every-input.json ("long"), and on a desktop and a phone the bars each step
 * works on (lit, or moved within the drawing) and the pointers must be wholly on screen, inside the stage, after every step.
 * Because a pointer that isn't drawn can't be off screen, the pointers drawn at each step are pinned too: quick
 * sort draws `i` and `j` at every step but the last, and no other sort draws a pointer. And because a bar that
 * isn't drawn isn't checked either, all 30 bars must be drawn after every step, each value once, each with its own
 * number where today's build puts it (centred under the bar, in its place and row) and the height of its value.
 * Which bars each step lights is pinned on short inputs, not here. Read from today's build.
 * A run takes 300 to 1044 steps, so each test has ten minutes.
 */

const recording = sortingRecording();
const LONG = recording.inputs.long;
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** The first 40 of `all`, then how many more. */
const firstForty = (all: string[]): string[] => (all.length > 40 ? [...all.slice(0, 40), `... and ${all.length - 40} more`] : all);

/** Each bar or pointer a step worked on that was off screen, as `step N: ...`. */
const offScreenSteps = (steps: SortingStep[]): string[] => firstForty(steps.flatMap((step) => step.offScreen.map((what) => `step ${step.step}: ${what}`)));

/**
 * Each step where the bars drawn weren't every one of `values` once, each with its number under it and the
 * height of its value, as `step N: ...`: the values missing or drawn twice, then each fault the drawing reader found.
 */
const barFaults = (steps: SortingStep[], values: number[]): string[] => {
  const want = [...values].sort((a, b) => a - b);
  return firstForty(
    steps.flatMap((step) => {
      const extra = [...step.drawn.values];
      const missing = want.filter((value) => {
        const at = extra.indexOf(value);
        if (at >= 0) extra.splice(at, 1);
        return at < 0;
      });
      const counted = missing.length || extra.length ? [`step ${step.step}: ${step.drawn.values.length} bars drawn; missing [${missing.join(', ')}], extra [${extra.join(', ')}]`] : [];
      return [...counted, ...step.drawn.faults.map((fault) => `step ${step.step}: ${fault}`)];
    }),
  );
};

const barMessage = (ctx: string) =>
  `${ctx}, Back to the start, then Next step to the end: after every step, all 30 bars should be drawn, each value once, each with its own number centred under it in its place and row, and the height of its value; received each step where that wasn't so`;

/** The pointers one step draws: `i and j` for quick sort's pair (`pointer danger`, or `compare compare` on a small range), `none`, or their colours. */
const pointersAt = (step: SortingStep): string => {
  const colours = step.view.pointers.map((pointer) => pointer.colour).join(' ');
  if (colours === '') return 'none';
  return colours === 'pointer danger' || colours === 'compare compare' ? 'i and j' : colours;
};

/** The pointers drawn after each step, as runs of steps: `steps 1-299: i and j`, `step 300: none`. */
const pointerRuns = (steps: SortingStep[]): string[] => {
  const runs: { from: number; to: number; what: string }[] = [];
  for (const step of steps) {
    const what = pointersAt(step);
    const last = runs[runs.length - 1];
    if (last && last.what === what && last.to === step.step - 1) last.to = step.step;
    else runs.push({ from: step.step, to: step.step, what });
  }
  return runs.map(({ from, to, what }) => `${from === to ? `step ${from}` : `steps ${from}-${to}`}: ${what}`);
};

/** Today's pointers over a run of `count` steps: quick sort draws i and j at every step but the last; no other sort draws one. */
const expectedPointers = (sort: string, count: number): string[] =>
  sort === 'quick' ? [`steps 1-${count - 1}: i and j`, `step ${count}: none`] : [`steps 1-${count}: none`];

const pointerMessage = (ctx: string, sort: string) =>
  `${ctx}, Back to the start, then Next step to the end: the pointers drawn after each step, as runs of steps (${sort === 'quick' ? 'i and j at every step but the last, so a pointer that stops being drawn shows here' : 'this sort draws no pointers'})`;

test.describe('sorting a 30-value list', () => {
  test.describe.configure({ timeout: 600_000 });

  test.describe('on a 1440x900 desktop', () => {
    test.use({ viewport: WIDE });

    for (const sort of SORTS) {
      const recorded = recording.runs[sort].long;
      const ctx = describeRun(sort, LONG, ' (30 values) at 1440x900, 5×');

      test(`${sort} sort ends sorted in ${recorded.steps} steps, marks the recorded code line after each, draws today's pointers and all 30 bars, and keeps the work on screen`, async ({ page, visualiser }) => {
        const sorting = new SortingPage(page, visualiser);
        await sorting.open(LONG);
        await sorting.runSortFromTheStart(sort, recorded.steps, ctx);
        const steps = await sorting.drawing.stepToTheEnd(`${ctx}, Back to the start, then Next step to the end`, { views: false });
        expect(
          steps.map((step) => step.line),
          `${ctx}, Back to the start, then Next step ${recorded.steps} times: the code line marked after each step (1-based; null is no line)`,
        ).toEqual(recorded.lines);
        expect(pointerRuns(steps), pointerMessage(ctx, sort)).toEqual(expectedPointers(sort, recorded.steps));
        expect(barFaults(steps, LONG), barMessage(ctx)).toEqual([]);
        expect(
          offScreenSteps(steps),
          `${ctx}, Back to the start, then Next step to the end: after every step, the bars it lit or moved and the pointers should be wholly on screen inside the stage; received each one that wasn't`,
        ).toEqual([]);
        await sorting.expectEnded(recorded.steps, recorded.end, `${ctx}, stepped to the last step: the values should be in order`);
      });
    }
  });

  test.describe('on a 390x844 phone', () => {
    test.use(PHONE);

    for (const sort of SORTS) {
      const recorded = recording.runs[sort].long;
      const ctx = describeRun(sort, LONG, ' (30 values) at 390x844, 5×');

      test(`${sort} sort draws today's pointers and all 30 bars, and keeps the bars each step works on on screen, at every one of its ${recorded.steps} steps`, async ({ page, visualiser }) => {
        const sorting = new SortingPage(page, visualiser);
        await sorting.open(LONG);
        await sorting.runSort(sort, ctx);
        await visualiser.transport.rewindWhereShown(`${ctx}, run`);
        const steps = await sorting.drawing.stepToTheEnd(`${ctx}, Back to the start, then Next step to the end`, { views: false });
        expect(steps, `${ctx}, Back to the start, then Next step to the end: one entry per step the run took`).toHaveLength(recorded.steps);
        expect(pointerRuns(steps), pointerMessage(ctx, sort)).toEqual(expectedPointers(sort, recorded.steps));
        expect(barFaults(steps, LONG), barMessage(ctx)).toEqual([]);
        expect(
          offScreenSteps(steps),
          `${ctx}, Back to the start, then Next step to the end: after every step, the bars it lit or moved and the pointers should be wholly on screen inside the stage; received each one that wasn't`,
        ).toEqual([]);
        await expect
          .poll(async () => ({ button: (await visualiser.transport.playButton())?.name, values: await visualiser.values() }), {
            message: `${ctx}, stepped to the last step: Replay should be offered and the values in order`,
          })
          .toEqual({ button: 'Replay', values: recorded.end });
      });
    }
  });
});
