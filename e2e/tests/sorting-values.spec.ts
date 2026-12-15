import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { describeRun, SortingPage, sortingRecording } from '../support/sorting-runs';

/**
 * Adding and removing values on the sorting visualiser, and sorting again. Add values and Remove values
 * take no steps: the readout stays at "No steps yet". Each check reads the narration, the playback, the
 * values left to right and the drawing in one poll. The drawing is `describeView`'s notation (see
 * `DescribedView` in e2e/support/sorting-view.ts): every value as a plain bar with its own number under it,
 * left to right, so a bar left without its number, a number left without its bar or moved off its spot under
 * its bar, and a bar not the height of its value, shows. Read from today's build.
 */

const where = (values: number[]) => `/visualiser/sorting-algorithms [${values.join(', ')}]`;

/** The drawing of `values` as plain bars in places 0, 1, ..., each with its number, and no pointers: '' for no values. */
const plainRow = (values: number[]) => ({ top: values.join(' '), below: '', pointers: '' });

/** What the page shows after an operation with no steps: its narration, Play, "No steps yet", the values and their plain bars. */
const noSteps = (narration: string, values: number[]) => ({ narration, button: 'Play', step: 'No steps yet', values, drawing: plainRow(values) });

test.describe('adding and removing sorting values', () => {
  test.use({ viewport: WIDE });

  const adds: [string, number[], string, number[]][] = [
    ['one value', [30, 10, 20], '40', [30, 10, 20, 40]],
    ['several values separated by spaces', [30, 10, 20], '40 50 60', [30, 10, 20, 40, 50, 60]],
    ['several values separated by commas', [30, 10, 20], '40,50,60', [30, 10, 20, 40, 50, 60]],
    ['values separated by a comma and a space', [30, 10, 20], '40, 50', [30, 10, 20, 40, 50]],
    ['a repeat of a value already there', [30, 10, 20], '10', [30, 10, 20, 10]],
    ['0', [30, 10, 20], '0', [30, 10, 20, 0]],
  ];
  for (const [what, start, input, end] of adds) {
    test(`Add values puts ${what} on the end of the row, with no steps`, async ({ page, visualiser }) => {
      const sorting = new SortingPage(page, visualiser);
      await sorting.open(start);
      await visualiser.run('append', input);
      const message = `${where(start)}, Add values "${input}": the values should go on the end of the row, in the order typed, with no steps, each drawn as a plain bar of its value's height with its number centred under it (narration, play button, step readout, values left to right, the drawing)`;
      await expect.poll(() => sorting.shown(message), { message, intervals: [100] }).toEqual(noSteps(`Add values ${input}`, end));
    });
  }

  const removes: [string, number[], string, number[]][] = [
    ['one value', [30, 10, 40, 20], '40', [30, 10, 20]],
    ['several values', [30, 10, 40, 20], '40 10', [30, 20]],
    ['every copy of a value that repeats', [30, 10, 30, 20, 30], '30', [10, 20]],
    ['nothing when the value is not there', [30, 10, 20], '55', [30, 10, 20]],
    ['every value', [30, 10, 20], '10 20 30', []],
  ];
  for (const [what, start, input, end] of removes) {
    test(`Remove values takes away ${what}, with no steps`, async ({ page, visualiser }) => {
      const sorting = new SortingPage(page, visualiser);
      await sorting.open(start);
      await visualiser.run('delete', input);
      const message = `${where(start)}, Remove values "${input}": the rest should keep their order, with no steps, each drawn as a plain bar of its value's height with its number centred under it and nothing left of the removed ones; removing every value leaves no bar and no number (narration, play button, step readout, values left to right, the drawing)`;
      await expect.poll(() => sorting.shown(message), { message, intervals: [100] }).toEqual(noSteps(`Remove values ${input}`, end));
    });
  }

  test('values added after a sort go after the sorted ones', async ({ page, visualiser }) => {
    const start = [30, 10, 20];
    const sorting = new SortingPage(page, visualiser);
    await sorting.open(start);
    const ctx = describeRun('bubble', start, ' at 5×');
    await sorting.runSort('bubble', ctx);
    await sorting.expectEnded(10, [10, 20, 30], `${ctx}: the sort should end with the values in order`);
    await visualiser.run('append', '15 5');
    const message = `${ctx}, then Add values "15 5": the new values should go after the sorted ones, unsorted, with no steps, every bar plain, of its value's height, with its number centred under it (narration, play button, step readout, values left to right, the drawing)`;
    await expect.poll(() => sorting.shown(message), { message, intervals: [100] }).toEqual(noSteps('Add values 15 5', [10, 20, 30, 15, 5]));
  });
});

test.describe('sorting again', () => {
  test.use({ viewport: WIDE });

  test('bubble sort run again on the list it sorted takes one pass', async ({ page, visualiser }) => {
    const start = [40, 10, 60, 30, 50, 20];
    const sorting = new SortingPage(page, visualiser);
    await sorting.open(start);
    const ctx = describeRun('bubble', start, ' at 5×');
    await sorting.runSort('bubble', ctx);
    await sorting.expectEnded(sortingRecording().runs.bubble.mixed.steps, [10, 20, 30, 40, 50, 60], `${ctx}: the first sort should end with the values in order`);
    await visualiser.run('bubble');
    await sorting.expectEnded(
      11,
      [10, 20, 30, 40, 50, 60],
      `${ctx}, then bubble sort again: the second run starts from the sorted list, so it should take one pass of 5 comparisons (two steps each) and the break, 11 steps, and leave the order alone`,
    );
    await visualiser.transport.rewind();
    const again = `${ctx}, then bubble sort again, Back to the start, then Next step to the end`;
    await sorting.playback.expectState({ button: 'Play', step: 'Step 0 of 11' }, again);
    const steps = await sorting.drawing.stepToTheEnd(again, { views: false });
    expect(
      steps.map((step) => step.line),
      `${again}: the code line after each step: only comparisons (line 5), never a swap (line 6), then break (line 11)`,
    ).toEqual([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 11]);
  });

  test('insertion sort after Add values sorts the new values in among the sorted ones', async ({ page, visualiser }) => {
    const start = [30, 10, 20];
    const sorting = new SortingPage(page, visualiser);
    await sorting.open(start);
    const ctx = describeRun('bubble', start, ' at 5×');
    await sorting.runSort('bubble', ctx);
    await sorting.expectEnded(10, [10, 20, 30], `${ctx}: the first sort should end with the values in order`);
    await visualiser.run('append', '25 5');
    const added = `${ctx}, then Add values "25 5" (narration, play button, step readout, values left to right, the drawing)`;
    await expect.poll(() => sorting.shown(added), { message: added, intervals: [100] }).toEqual(noSteps('Add values 25 5', [10, 20, 30, 25, 5]));
    const then = `${ctx}, then Add values "25 5", then insertion sort: it should play to its end in 34 steps with all five values in order, every bar plain, of its value's height, with its number centred under it (narration, play button, step readout, values left to right, the drawing)`;
    await visualiser.run('insertion');
    await expect
      .poll(() => sorting.shown(then), { message: then, timeout: 60_000, intervals: [100] })
      .toEqual({ narration: 'Insertion sort', button: 'Replay', step: 'Step 34 of 34', values: [5, 10, 20, 25, 30], drawing: plainRow([5, 10, 20, 25, 30]) });
  });
});
