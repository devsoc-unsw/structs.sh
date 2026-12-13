import { test, expect } from '../support/visualiser-test';
import { contentDifferences } from '../support/crumbs-stage-view';
import { expectPanAndZoomSurviveSwitch, StageGeometry, type PanAndZoom } from '../support/stage-geometry';
import { StagePlayback, unchangedColours, viewVisualiserInFreshPage, VisualiserStageView, WIDE } from '../support/stage-playback';
import { SHELL_RUNS, type ShellRun } from '../support/shell-topics';
import type { VisualiserPage } from '../support/visualiser-page';

/**
 * Step 3f: a visualiser page keeps its run on a theme switch, as /crumbs does since #88. Before 3f switching
 * light/dark after or during an operation's run redrew the drawing in the new theme but dropped the run
 * (the readout went back to "No steps yet"). Expected: the drawing redraws in the new theme at once and
 * the run stays at the same step, playing if it was playing and paused if it was paused, and Replay,
 * stepping and seeking still work. The /crumbs fixes of step 3f apply too: a single Next step stays a single
 * step through a switch, and the player's pan and zoom survive it.
 *
 * The new theme's look is read from a fresh page loaded in that theme (a new browser context with that
 * system colour scheme) and played to the same point: the stage's background and the fill and stroke of
 * every visible shape must match. Pages load in light. 1440 wide, for the "Step N of M" readout.
 *
 * Every run is checked on all four visualisers: linked list, BST, AVL tree and sorting. Pan and zoom are
 * checked on each with one of the two ways a player zooms (the "Zoom in" button or the mouse wheel).
 */

type Operation = ShellRun;

/** The same run on each of the four visualisers that the other shell specs use. */
const OPERATIONS: Operation[] = SHELL_RUNS;

test.describe('visualiser theme switch keeps the run', () => {
  test.use({ colorScheme: 'light', viewport: WIDE });

  for (const op of OPERATIONS) {
    const runToEnd = (visualiser: VisualiserPage) => visualiser.runToEnd(op.command, ...op.args);
    /** The run, skipped to its end, then Back to the start and two Next steps: paused mid-run. */
    const pausedAtStep2 = async (visualiser: VisualiserPage, context: string) => {
      await runToEnd(visualiser);
      await visualiser.transport.rewind();
      await new StagePlayback(visualiser.page).stepTo(2, context);
    };

    test(`${op.name}: switching theme after the run keeps it at its end, and Replay and stepping still work`, async ({ browser, page, visualiser }) => {
      const ctx = `${op.name}, played to its end (Skip to the end)`;
      const view = new VisualiserStageView(page);
      const playback = new StagePlayback(page);
      const fresh = await viewVisualiserInFreshPage(browser, 'dark', op.topic, op.data, runToEnd, ctx);
      await visualiser.open(op.topic, op.data);
      await runToEnd(visualiser);
      const before = await view.settledView(ctx);

      const switched = `${ctx}, then switching light to dark`;
      await view.switchTheme('dark', switched);
      await view.expectLooks(fresh.looks, `${switched}: the drawing should redraw in dark at once, like a fresh dark page at the end of the same run`);
      const after = await view.settledView(switched);
      expect(
        unchangedColours(before.looks, after.looks),
        `${switched}: every coloured fill and every coloured stroke should change from its light colour at the same step; these are still drawn in light (light looks: ${before.looks[0]?.colours.join('; ')})`,
      ).toEqual([]);
      expect(after.step, `${switched}: the run should stay at its end ("${before.step}"); "No steps yet" means the switch dropped the run`).toBe(before.step);
      expect(contentDifferences(before.contents, after.contents), `${switched}: the drawing should show the same numbers in the same places, only recoloured`).toEqual([]);
      await playback.expectState({ button: 'Replay', step: before.step }, `${switched}: the play button should still offer Replay`);

      await playback.transport.replay();
      await expect
        .poll(() => playback.transport.progress(switched), { message: `${switched}, then Replay: Animation progress should drop below 100 as the run plays again` })
        .toBeLessThan(100);
      await playback.expectState({ button: 'Replay', step: before.step }, `${switched}, then Replay: the run should play to its end again`, 30_000);
      await playback.transport.stepBack();
      await playback.expectState(
        { button: 'Play', step: `Step ${op.stepsBack[0]} of ${op.steps}` },
        `${switched}, Replay to the end, then Previous step: should stop at step ${op.stepsBack[0]}, paused, as it does without a theme switch`,
      );
    });

    test(`${op.name}: switching theme while the run plays keeps it playing on to its end`, async ({ browser, page, visualiser }) => {
      const ctx = `${op.name}, run at 0.25× and switched light to dark while it plays, past step 1`;
      const view = new VisualiserStageView(page);
      const playback = new StagePlayback(page);
      const fresh = await viewVisualiserInFreshPage(browser, 'dark', op.topic, op.data, runToEnd, ctx);
      await visualiser.open(op.topic, op.data);
      await visualiser.transport.setSpeed(0.25);
      await visualiser.run(op.command, ...op.args);
      await view.expectPlaybackButton('Pause', true, `${ctx}: right after Run the operation should be playing (Pause offered)`);
      await expect
        .poll(async () => (await playback.position(ctx))?.step, { intervals: [50], timeout: 30_000, message: `${ctx}: the run should reach step 2 before the switch` })
        .toBeGreaterThanOrEqual(2);
      const at = await playback.position(ctx);
      const progress = await playback.transport.progress(ctx);
      expect(at?.step ?? 0, `${ctx}: the switch should happen before the last step (${at?.of}), or this test checks nothing`).toBeLessThan(at?.of ?? 0);

      await view.switchTheme('dark', ctx);
      await expect
        .poll(async () => (await playback.state(ctx)).button, {
          timeout: 2_000,
          message: `${ctx}: right after the switch the run should still be playing (Pause offered); Play with "No steps yet" means the switch dropped the run`,
        })
        .toBe('Pause');
      const after = await playback.position(ctx);
      expect(after?.of, `${ctx}: right after the switch the readout should still count the run's ${at?.of} steps ("No steps yet" means the run was dropped)`).toBe(at?.of);
      expect(
        after?.step ?? -1,
        `${ctx}: the switch happened at "Step ${at?.step} of ${at?.of}"; right after it the readout should not be at an earlier step (now at step ${after?.step}; an earlier step means the switch restarted the run)`,
      ).toBeGreaterThanOrEqual(at?.step ?? 0);
      await expect
        .poll(() => playback.transport.progress(ctx), { message: `${ctx}: the run should keep playing after the switch (Animation progress above ${progress})` })
        .toBeGreaterThan(progress);
      await playback.expectState({ button: 'Replay', step: fresh.step }, `${ctx}: the run should play on to its end ("${fresh.step}", Replay offered)`, 60_000);
      await view.expectLooks(fresh.looks, `${ctx}, at the end: the drawing should be in dark, like a fresh dark page at the end of the same run`);
    });

    test(`${op.name}: switching theme while the run is paused keeps it paused at that step, and stepping and Play still work`, async ({ browser, page, visualiser }) => {
      const ctx = `${op.name}, played to its end, Back to the start, Next step to step 2 (paused)`;
      const view = new VisualiserStageView(page);
      const playback = new StagePlayback(page);
      const fresh = await viewVisualiserInFreshPage(browser, 'dark', op.topic, op.data, (v) => pausedAtStep2(v, `${ctx} (fresh dark page)`), ctx);
      await visualiser.open(op.topic, op.data);
      await pausedAtStep2(visualiser, ctx);
      const before = await view.settledView(ctx);

      const switched = `${ctx}, then switching light to dark`;
      await view.switchTheme('dark', switched);
      await view.expectLooks(fresh.looks, `${switched}: the drawing should redraw in dark at once, like a fresh dark page paused at the same step. Missing highlight colours mean the switch dropped the run and redrew the plain structure`);
      const after = await view.settledView(switched);
      expect(
        unchangedColours(before.looks, after.looks),
        `${switched}: every coloured fill and every coloured stroke should change from its light colour at the same step; these are still drawn in light (light looks: ${before.looks[0]?.colours.join('; ')})`,
      ).toEqual([]);
      expect(after.step, `${switched}: the run should stay at "${before.step}"; "No steps yet" means the switch dropped the run`).toBe(before.step);
      expect(contentDifferences(before.contents, after.contents), `${switched}: the drawing should show the same numbers in the same places, only recoloured`).toEqual([]);
      await playback.expectState({ button: 'Play', step: before.step }, `${switched}: the run should stay paused (Play offered)`);

      const at = await playback.position(switched);
      await playback.transport.stepForward();
      await playback.expectState(
        { button: 'Play', step: `Step ${(at?.step ?? 0) + 1} of ${at?.of}` },
        `${switched}, then Next step: should move one step on and stop`,
        20_000,
      );
      await playback.transport.play();
      await playback.expectState({ button: 'Replay', step: `Step ${at?.of} of ${at?.of}` }, `${switched}, then Play: the run should play on to its end`, 30_000);
    });

    test(`${op.name}: switching theme while one Next step animates stops at the end of that step`, async ({ page, visualiser }) => {
      const ctx = `${op.name}, played to its end`;
      await visualiser.open(op.topic, op.data);
      await runToEnd(visualiser);
      await new StagePlayback(page).expectOneStepSurvivesSwitch(ctx);
    });
  }

  const byButton: PanAndZoom = {
    how: 'the "Zoom in" button clicked, then the drawing dragged 60px left and 30px down',
    apply: async (stage, context) => {
      await stage.clickZoomIn(context);
      await stage.drag(-60, 30);
    },
  };
  const byWheel: PanAndZoom = {
    how: 'the mouse wheel turned 240 up over the stage, then the drawing dragged 60px left and 30px down',
    apply: async (stage) => {
      await stage.wheel(-240);
      await stage.drag(-60, 30);
    },
  };
  const zooms: { op: Operation; zoom: PanAndZoom }[] = [
    { op: OPERATIONS[0], zoom: byButton },
    { op: OPERATIONS[1], zoom: byWheel },
    { op: OPERATIONS[2], zoom: byButton },
    { op: OPERATIONS[3], zoom: byWheel },
  ];
  for (const { op, zoom } of zooms) {
    test(`${op.name}: a drawing the player dragged and zoomed keeps its pan and zoom through a theme switch`, async ({ page, visualiser }) => {
      const ctx = `${op.name}, played to its end`;
      await visualiser.open(op.topic, op.data);
      await visualiser.runToEnd(op.command, ...op.args);
      await expectPanAndZoomSurviveSwitch(new StageGeometry(page), new VisualiserStageView(page), zoom, ctx);
    });
  }
});
