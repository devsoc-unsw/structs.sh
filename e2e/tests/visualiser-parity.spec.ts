import { test, expect } from '../support/visualiser-test';
import { test as crumbsTest } from '../support/test';
import { CrumbsRecording, type CrumbsCase, type CrumbsPlayed } from '../support/crumbs-recording';
import { WIDE } from '../support/stage-playback';
import { CRUMBS_CASES, VISUALISER_CASES, type VisualiserCase } from '../support/visualiser-cases';
import { describeCase, VisualiserRecording, type PlayedRun } from '../support/visualiser-recording';
import { firstDifference, recordedCases, recordingOf } from '../support/visualiser-steps-files';

/**
 * Visualiser rewrite 0g: every case in visualiser-cases.ts replayed at 1440x900, light theme, Speed 5×, compared
 * exactly with its recording in e2e/fixtures/visualiser-steps/<topic>/<case>.json at every step: the readout, the code
 * line marked, the narration and the drawing (on /crumbs: each stage's drawing, every readout and quicksort's Step
 * card), then what the page shows once Run has played it to the end by itself. The recordings come from today's
 * TypeScript engine (`pnpm run e2e:record-visualiser`; each file's `about` says how and from which commit), so on
 * it this checks they are still current. A recording is never edited to make another engine pass.
 */

/** Every step, then the end, compared with the recording; each failure names the case, the step and the first difference. */
const compare = (recorded: { ended: unknown; steps: unknown[] }, replayed: { ended: unknown; steps: unknown[] }, ctx: string) => {
  const of = `${recorded.steps.length} recorded (${replayed.steps.length} replayed)`;
  for (let i = 0; i < Math.max(recorded.steps.length, replayed.steps.length); i += 1) {
    const difference = firstDifference(recorded.steps[i], replayed.steps[i]);
    if (!difference) continue;
    expect(replayed.steps[i] ?? '(no such step)', `${ctx}: after step ${i + 1} of ${of} the page should show what was recorded; first difference at ${difference}`).toEqual(recorded.steps[i] ?? '(no such step)');
  }
  const difference = firstDifference(recorded.ended, replayed.ended);
  expect(replayed.ended, `${ctx}: once Run had played to the end by itself (${of} steps) the page should show what was recorded; first difference at ${difference}`).toEqual(recorded.ended);
};

/** A case as the page plays it, as JSON: everything but `from`, which only names the specs the run comes from. */
const played = ({ from: _from, ...rest }: { from: unknown }): unknown => JSON.parse(JSON.stringify(rest));

/** Room for the slowest step of a long run on a busy CI runner. */
const timeoutFor = (steps: number) => 120_000 + steps * 1_500;

test.describe('every visualiser case replays as recorded', () => {
  test.use({ viewport: WIDE, colorScheme: 'light' });

  for (const c of VISUALISER_CASES) {
    test(`${c.topic}/${c.name}`, async ({ page }) => {
      const ctx = describeCase(c);
      const recording = recordingOf<VisualiserCase, PlayedRun>(c.topic, c.name, ctx);
      expect(played(recording.case), `${ctx}: the recording should play this case as visualiser-cases.ts lists it now (which specs it comes from may change)`).toEqual(played(c));
      test.setTimeout(timeoutFor(recording.played.steps.length));
      compare(
        recording.played,
        await new VisualiserRecording(page).play(c, ctx, c.topic === 'sorting-algorithms' ? 'desktop-sorting' : 'record'),
        ctx,
      );
    });
  }
});

crumbsTest.describe('every crumbs case replays as recorded', () => {
  crumbsTest.use({ viewport: WIDE, colorScheme: 'light' });

  for (const c of CRUMBS_CASES) {
    crumbsTest(`crumbs/${c.name}`, async ({ page }) => {
      const ctx = `crumbs/${c.name}: ${c.crumb.template} ${JSON.stringify(c.crumb)}`;
      const recording = recordingOf<CrumbsCase, CrumbsPlayed>('crumbs', c.name, ctx);
      expect(played(recording.case), `${ctx}: the recording should play this case as visualiser-cases.ts lists it now (which specs it comes from may change)`).toEqual(played(c));
      crumbsTest.setTimeout(timeoutFor(recording.played.steps.length));
      compare(recording.played, await new CrumbsRecording(page, c).play(ctx), ctx);
    });
  }
});

test('every recording in e2e/fixtures/visualiser-steps is of a case in visualiser-cases.ts', () => {
  const cases = new Set([...VISUALISER_CASES.map((c) => `${c.topic}/${c.name}`), ...CRUMBS_CASES.map((c) => `crumbs/${c.name}`)]);
  expect(
    recordedCases().filter((recorded) => !cases.has(recorded)),
    'each recording (as <topic>/<case>) should belong to a case in e2e/support/visualiser-cases.ts; a case removed or renamed leaves its old recording behind',
  ).toEqual([]);
});
