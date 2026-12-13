import { test, expect } from '../support/visualiser-test';
import { StagePlayback, WIDE } from '../support/stage-playback';
import type { TopicSlug } from '../support/topics';
import { codeRecording } from '../support/visualiser-code';

/**
 * The code panel and its narration line, for every operation in each topic's menu. What each shows is
 * compared with e2e/fixtures/visualiser-code/<topic>.json, recorded from today's build by a script that ran
 * every operation and stepped through it (the file's `about` says how). Checked against the C snippets in
 * the client's codeSnippets.ts files, typos included (`struce node`, `a[j-1]))`).
 * Runs play at 5× to keep the suite quick; the lines marked are the same at 1×, where they were recorded.
 */

/** The play button after Next step reaches `step`: Replay at the last step, Play before it. */
const AFTER_STEP = (step: number, of: number): 'Play' | 'Replay' => (step === of ? 'Replay' : 'Play');

const TOPICS: TopicSlug[] = ['linked-lists', 'binary-search-trees', 'avl-trees', 'sorting-algorithms'];

test.describe('code panel', () => {
  test.use({ viewport: WIDE });

  for (const topic of TOPICS) {
    const recording = codeRecording(topic);
    const where = `/visualiser/${topic} [${recording.data.join(', ')}]`;

    test.describe(topic, () => {
      test.beforeEach(async ({ visualiser }) => {
        await visualiser.open(topic, recording.data);
      });

      test('before any operation the panel shows no code and no narration', async ({ visualiser }) => {
        expect(await visualiser.codeListing(), `${where}, freshly opened: the code panel should show no code`).toEqual([]);
        expect(await visualiser.highlightedLine(), `${where}, freshly opened: no code line should be highlighted`).toBeNull();
        expect(await visualiser.narration(), `${where}, freshly opened: there should be no narration line`).toBe('');
      });

      for (const [command, recorded] of Object.entries(recording.operations)) {
        const ctx = `${where}, ${command}(${recorded.args.join(', ')}) at 5×`;
        const steps = recorded.highlightedAtEachStep;

        if (!steps) {
          test(`${command} shows its narration, no code and no steps`, async ({ page, visualiser }) => {
            const playback = new StagePlayback(page);
            await visualiser.transport.setSpeed(5);
            await visualiser.run(command, ...recorded.args);
            await expect.poll(() => visualiser.narration(), { message: `${ctx}: the narration line should name the operation and its arguments` }).toBe(recorded.narration);
            await playback.expectState({ button: 'Play', step: 'No steps yet' }, `${ctx}: this operation runs without steps`);
            expect(await visualiser.codeListing(), `${ctx}: the code panel should show no code for this operation`).toEqual(recorded.code);
            expect(await visualiser.highlightedLine(), `${ctx}: with no code, no line should be highlighted`).toBeNull();
          });

          continue;
        }

        test(`${command} shows its code and narration, and highlights a line at every step`, async ({ page, visualiser }) => {
          const playback = new StagePlayback(page);
          await visualiser.transport.setSpeed(5);
          await visualiser.run(command, ...recorded.args);
          await expect.poll(() => visualiser.narration(), { message: `${ctx}: the narration line should name the operation and its arguments` }).toBe(recorded.narration);
          await expect.poll(() => visualiser.codeListing(), { message: `${ctx}: the code panel should show this operation's C code, line by line` }).toEqual(recorded.code);

          const of = steps.length;
          await playback.expectState({ button: 'Replay', step: `Step ${of} of ${of}` }, `${ctx}: the run should play to its end by itself`, 30_000);
          expect(await visualiser.highlightedLine(), `${ctx}, played to its end: the last step's line should stay highlighted`).toBe(steps[of - 1]);
          expect(await visualiser.narration(), `${ctx}, played to its end: the narration line should still name the operation`).toBe(recorded.narration);

          await visualiser.transport.rewind();
          await playback.expectState({ button: 'Play', step: `Step 0 of ${of}` }, `${ctx}, then Back to the start`);
          expect(await visualiser.highlightedLine(), `${ctx}, then Back to the start (Step 0 of ${of}): no line should be highlighted yet`).toBeNull();

          const seen: (number | null)[] = [];
          for (let step = 1; step <= of; step += 1) {
            await visualiser.transport.stepForward();
            await playback.expectState(
              { button: AFTER_STEP(step, of), step: `Step ${step} of ${of}` },
              `${ctx}, Back to the start, then Next step ${step} time(s)`,
              20_000,
            );
            seen.push(await visualiser.highlightedLine());
            expect(
              seen,
              `${ctx}, Back to the start, then Next step to Step ${step} of ${of}: the lines highlighted after each step so far (expected for every step: [${steps.join(', ')}])`,
            ).toEqual(steps.slice(0, step));
          }
        });
      }
    });
  }
});
