import { test, expect } from '../support/visualiser-test';
import { SHELL_RUNS } from '../support/shell-topics';
import { StageGeometry } from '../support/stage-geometry';
import { StagePlayback, VisualiserStageView, WIDE } from '../support/stage-playback';
import type { VisualiserPage } from '../support/visualiser-page';

/**
 * The Playback toolbar, timeline and Speed picker on each of the four visualisers. 1440 wide, so the
 * "Step N of M" readout shows (it is hidden at 1360px and narrower).
 */

/** Waits until playback stops moving, and returns where it stopped. */
const settledProgress = async (visualiser: VisualiserPage, context: string): Promise<number> => {
  let previous = -1;
  await expect
    .poll(
      async () => {
        const now = await visualiser.progress();
        const still = now === previous;
        previous = now;
        return still;
      },
      { intervals: [500], message: `${context}: Animation progress should stop changing (two equal readings 500 ms apart)` },
    )
    .toBe(true);
  return previous;
};

test.describe('playback', () => {
  test.use({ viewport: WIDE });

  for (const op of SHELL_RUNS) {
    test.describe(op.topic, () => {
      test.beforeEach(async ({ visualiser }) => {
        await visualiser.open(op.topic, op.data);
      });

      test('an operation plays to the end by itself', { tag: '@cross-browser' }, async ({ page, visualiser }) => {
        const playback = new StagePlayback(page);
        await visualiser.run(op.command, ...op.args);
        await expect
          .poll(() => visualiser.progress(), { timeout: 30_000, message: `${op.name}: Animation progress should reach 100 without pressing Play` })
          .toBe(100);
        await playback.expectState(
          { button: 'Replay', step: `Step ${op.steps} of ${op.steps}` },
          `${op.name} played by itself: the readout should end at the run's last step, with Replay offered`,
        );
        await expect
          .poll(() => visualiser.values(), { message: `${op.name} played to the end: the values drawn, left to right` })
          .toEqual(op.after);
      });

      test('pause stops the animation and play resumes it', async ({ page, visualiser }) => {
        const playback = new StagePlayback(page);
        await visualiser.run(op.command, ...op.args);
        await expect
          .poll(() => visualiser.progress(), { intervals: [50], message: `${op.name}: Animation progress should pass 10 as the run plays, before Pause` })
          .toBeGreaterThanOrEqual(10);
        await visualiser.transport.pause();
        const paused = await settledProgress(visualiser, `${op.name}, then Pause`);
        const at = await playback.position(`${op.name}, then Pause`);
        expect(paused, `${op.name} then Pause: Animation progress should stop before 100`).toBeLessThan(100);
        await playback.expectState({ button: 'Play', step: `Step ${at?.step} of ${at?.of}` }, `${op.name} paused at ${paused}: Play should be offered`);
        await playback.expectProgressStays(`${op.name} paused at ${paused}`, 1_000);

        await visualiser.transport.play();
        await expect
          .poll(() => visualiser.progress(), { intervals: [50], message: `${op.name} paused at ${paused} then Play: Animation progress should move again` })
          .not.toBe(paused);
        expect(
          await visualiser.progress(),
          `${op.name} paused at ${paused} (Step ${at?.step} of ${at?.of}) then Play: playback should resume from where it paused, not start again`,
        ).toBeGreaterThan(paused);
        expect(
          (await playback.position(`${op.name}, resumed`))?.step,
          `${op.name} paused at Step ${at?.step} of ${at?.of} then Play: the readout should not go back before step ${at?.step}`,
        ).toBeGreaterThanOrEqual(at?.step ?? 0);
        await playback.expectState(
          { button: 'Replay', step: `Step ${at?.of} of ${at?.of}` },
          `${op.name} paused at Step ${at?.step} of ${at?.of} then Play: the run should play on to its end`,
          30_000,
        );
      });

      test('rewind shows the data as it was before the operation', async ({ visualiser }) => {
        await visualiser.runToEnd(op.command, ...op.args);
        // Only the drawing is checked here; the timeline has its own test below.
        await visualiser.transport.clickBackToStart();
        await expect
          .poll(() => visualiser.values(), { message: `${op.name} then Back to the start: the drawing should show the values from before the run again` })
          .toEqual(op.before);
      });

      test('rewind moves the timeline to the start', async ({ page, visualiser }) => {
        const playback = new StagePlayback(page);
        await visualiser.runToEnd(op.command, ...op.args);
        const end = await playback.position(op.name);
        await visualiser.transport.clickBackToStart();
        await expect
          .poll(() => visualiser.progress(), { message: `${op.name} then Back to the start: Animation progress should be 0` })
          .toBe(0);
        await playback.expectState(
          { button: 'Play', step: `Step 0 of ${end?.of}` },
          `${op.name} at the end then Back to the start: the readout should show step 0 of the run's ${end?.of} steps, paused`,
        );
      });

      test('replay plays the operation again', async ({ page, visualiser }) => {
        const playback = new StagePlayback(page);
        await visualiser.runToEnd(op.command, ...op.args);
        const end = await playback.position(op.name);
        await visualiser.transport.replay();
        await expect
          .poll(() => visualiser.progress(), { message: `${op.name} at the end then Replay: Animation progress should drop below 100` })
          .toBeLessThan(100);
        await expect
          .poll(async () => (await playback.position(`${op.name}, Replay`))?.step, {
            message: `${op.name} at the end then Replay: the readout should start again from an early step (below ${end?.of})`,
          })
          .toBeLessThan(end?.of ?? 0);
        await playback.expectState({ button: 'Replay', step: `Step ${end?.of} of ${end?.of}` }, `${op.name} replayed: the run should play to its end again`, 30_000);
        await expect.poll(() => visualiser.values(), { message: `${op.name} replayed to the end: the values drawn` }).toEqual(op.after);
      });

      test('step back and step forward move one step at a time', async ({ page, visualiser }) => {
        const playback = new StagePlayback(page);
        const { steps: of, stepsBack: back } = op;
        await visualiser.runToEnd(op.command, ...op.args);
        await playback.expectState({ button: 'Replay', step: `Step ${of} of ${of}` }, `${op.name}, Skip to the end: the run has ${of} steps`);

        await visualiser.transport.stepBack();
        await playback.expectState(
          { button: 'Play', step: `Step ${back[0]} of ${of}` },
          `${op.name} at Step ${of} of ${of}, then Previous step: should stop at step ${back[0]}, paused${back[0] === of - 2 ? ' (today it skips a step: the last two steps are less than 25 ms apart)' : ''}`,
        );
        const oneBack = await settledProgress(visualiser, `${op.name}, one step back`);
        expect(oneBack, `${op.name}, one step back: Animation progress should be below 100`).toBeLessThan(100);

        await visualiser.transport.stepBack();
        await playback.expectState({ button: 'Play', step: `Step ${back[1]} of ${of}` }, `${op.name}, Previous step twice: should stop at step ${back[1]}, paused`);
        const twoBack = await settledProgress(visualiser, `${op.name}, two steps back`);
        expect(twoBack, `${op.name}: two steps back should be earlier on the timeline than one step back (${oneBack})`).toBeLessThan(oneBack);

        await visualiser.transport.stepForward();
        await playback.expectState(
          { button: 'Play', step: `Step ${back[0]} of ${of}` },
          `${op.name}, Previous step twice (step ${back[1]}) then Next step: one step on, paused`,
          20_000,
        );
        const stopped = await settledProgress(visualiser, `${op.name}, two steps back then one forward`);
        expect(
          Math.abs(stopped - oneBack),
          `${op.name}: two steps back then one forward should stop within 3 of one step back (${oneBack}), stopped at ${stopped}`,
        ).toBeLessThanOrEqual(3);
      });

      test('two quick clicks on Next step move two steps', async ({ page, visualiser }) => {
        const playback = new StagePlayback(page);
        await visualiser.runToEnd(op.command, ...op.args);
        // At 0.25× a step lasts long enough that the second click comes while the first step plays.
        await visualiser.transport.setSpeed(0.25);
        await visualiser.transport.rewind();
        const ctx = `${op.name} at 0.25×, Back to the start, then Next step clicked twice in quick succession`;
        await playback.expectState({ button: 'Play', step: `Step 0 of ${op.steps}` }, `${op.name}, Back to the start: paused at step 0`);
        await visualiser.transport.stepForward();
        await visualiser.transport.stepForward();
        await playback.expectState(
          { button: 'Play', step: `Step 2 of ${op.steps}` },
          `${ctx}: the second click should finish the step under way at once and play the next, so playback stops two steps on, paused (Play offered). "Step 1" means the second click did nothing (B53)`,
          20_000,
        );
        await playback.expectProgressStays(`${ctx}, stopped at Step 2 of ${op.steps}`);
        await playback.expectState({ button: 'Play', step: `Step 2 of ${op.steps}` }, `${ctx}: it should stay at step 2`);
      });

      test('clicking the timeline jumps to that point', async ({ page, visualiser }) => {
        const playback = new StagePlayback(page);
        const view = new VisualiserStageView(page);
        const stage = new StageGeometry(page);
        await visualiser.runToEnd(op.command, ...op.args);
        await stage.settled(`${op.name}, at the end`);
        const [end] = await view.looks();
        const ctx = `${op.name}, played to the end, then the timeline clicked at 50%`;
        await visualiser.transport.seek(0.5, ctx);
        await expect
          .poll(async () => Math.abs((await visualiser.progress()) - 50), { message: `${ctx}: Animation progress should be within 25 of 50` })
          .toBeLessThan(25);
        const at = await playback.position(ctx);
        const k = at?.step ?? 0;
        expect(at?.of, `${ctx}: the readout should still count the run's ${op.steps} steps`).toBe(op.steps);
        expect(k, `${ctx}: the readout should show a step after the start`).toBeGreaterThan(0);
        expect(k, `${ctx}: the readout should show a step before the end`).toBeLessThan(op.steps);
        await playback.expectState({ button: 'Play', step: `Step ${k} of ${op.steps}` }, `${ctx}: playback should stay paused there (Play offered)`);

        // The click lands inside step k + 1's animation, so the drawing there is step k's or step k + 1's.
        await stage.settled(ctx);
        const seekShape = await visualiser.tree();
        const [seekLook] = await view.looks();
        expect(
          seekLook?.colours,
          `${ctx}: the drawing at Step ${k} should look different from the end of the run (mid-run highlights); the end's colours were [${end?.colours.join('; ')}]`,
        ).not.toEqual(end?.colours);

        const stepped = `${op.name}, Back to the start, then Next step ${k} time(s)`;
        await visualiser.transport.rewind();
        await playback.stepTo(k, stepped);
        await stage.settled(stepped);
        const atK = await visualiser.tree();
        await playback.stepOnce(`${stepped} and once more`);
        await stage.settled(`${stepped} and once more`);
        const atNext = await visualiser.tree();
        expect(
          [atK, atNext],
          `${ctx}: the drawing at the seek point (values and tree shape, written value(left, right): "${seekShape}") should be the one Next step reaches at step ${k} ("${atK}") or step ${k + 1} ("${atNext}")`,
        ).toContain(seekShape);
      });

      test('offers speeds from 0.25x to 5x', async ({ visualiser }) => {
        expect(await visualiser.transport.speed(), `/visualiser/${op.topic} on open: the Speed picker should show 1×`).toBe(1);
        expect(
          await visualiser.transport.speeds(),
          `/visualiser/${op.topic}: the Speed picker should offer 0.25× to 5× in this order`,
        ).toEqual([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4, 5]);
      });

      test('a speed can be chosen', async ({ visualiser }) => {
        /** Opens the page afresh, picks `speed`, runs the operation and times how long progress takes to advance 20 points. */
        const msToAdvance = async (speed: number): Promise<number> => {
          await visualiser.open(op.topic, op.data);
          await visualiser.transport.setSpeed(speed);
          expect(await visualiser.transport.speed(), `/visualiser/${op.topic}: after choosing ${speed}×, the Speed picker should show ${speed}×`).toBe(speed);
          await visualiser.run(op.command, ...op.args);
          const from = await visualiser.progress();
          const start = Date.now();
          await expect
            .poll(() => visualiser.progress(), {
              intervals: [50],
              timeout: 60_000,
              message: `${op.name} at ${speed}×: Animation progress should advance 20 points from ${from} within 60 s`,
            })
            .toBeGreaterThanOrEqual(from + 20);
          return Date.now() - start;
        };

        const fast = await msToAdvance(2);
        const slow = await msToAdvance(0.25);
        expect(
          slow,
          `${op.name}: advancing 20 points took ${fast} ms at 2× and ${slow} ms at 0.25×; 0.25× should take more than 3 times as long`,
        ).toBeGreaterThan(fast * 3);
      });
    });
  }
});
