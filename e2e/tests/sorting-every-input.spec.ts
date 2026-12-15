import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { describeRun, SORTS, SortingPage, sortingRecording } from '../support/sorting-runs';

/**
 * Every sort on every kind of input: the values it ends with, how many steps it takes, and the code line
 * marked after each step. What each run shows is compared with e2e/fixtures/sorting-runs/every-input.json,
 * recorded from today's build at 5× (the file's `about` says how, and which runs were checked by hand
 * against the sort code). The 30-value list is in sorting-long-list.spec.ts, which also checks the work
 * stays on screen.
 *
 * Quirks pinned here, as today's build does them: selection sort on the empty list takes 1 step and quick
 * sort 2, while bubble, insertion and merge sort show "No steps yet"; merge sort on one value shows
 * "No steps yet" while the other four take a step or two.
 */

const recording = sortingRecording();
const SMALL_INPUTS = Object.keys(recording.inputs).filter((name) => name !== 'long');

test.describe('sorting on every kind of input', () => {
  test.use({ viewport: WIDE });

  for (const sort of SORTS) {
    test.describe(`${sort} sort`, () => {
      for (const input of SMALL_INPUTS) {
        const values = recording.inputs[input];
        const recorded = recording.runs[sort][input];
        const ctx = describeRun(sort, values, ` (${input}) at 5×`);

        test(`on ${input}: ${recorded.lines ? `ends with the recorded values in ${recorded.steps} steps, marking the recorded code line after each` : 'ends with the recorded values and shows "No steps yet"'}`, async ({ page, visualiser }) => {
          const sorting = new SortingPage(page, visualiser);
          await sorting.open(values);
          await sorting.runSort(sort, ctx);
          await sorting.expectEnded(
            recorded.steps,
            recorded.end,
            `${ctx}: the run should play to its end by itself in ${recorded.steps} steps (${recorded.steps === 0 ? '"No steps yet"' : 'Replay offered'}) and leave [${recorded.end.join(', ')}]`,
          );
          const lines = recorded.lines ?? [];
          const steps = await sorting.stepFromTheStart(ctx, { views: false });
          expect(
            steps.map((step) => step.line),
            `${ctx}, Back to the start, then Next step ${recorded.steps} times: the code line marked after each step (1-based; null is no line; none for a run with no steps)`,
          ).toEqual(lines);
          await sorting.expectEnded(recorded.steps, recorded.end, `${ctx}, Back to the start, then stepped one step at a time to the last step: it should end where playing it did`);
        });
      }
    });
  }
});
