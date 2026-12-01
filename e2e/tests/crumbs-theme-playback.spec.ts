import { test, expect } from '../support/test';
import { CRUMBS_12, type CrumbResponse } from '../support/crumbs-fixtures';
import type { CrumbsPage } from '../support/crumbs-page';
import { DRIFT_26 } from '../support/crumbs-list-fixtures';
import { expectPanAndZoomSurviveSwitch, StageGeometry, type PanAndZoom } from '../support/stage-geometry';
import { StagePlayback, WIDE } from '../support/stage-playback';
import { FORCED_24 } from '../support/crumbs-tree-fixtures';

/**
 * Step 3f: a theme switch on /crumbs keeps the playback as it was. The session rebuilds the shown run in
 * place in the new theme, under the same run id, at the same point. 3f closed two gaps the reviews of #88
 * left open:
 *
 * 1. Before 3f, switching theme while the one step of a Next step animated turned it into continuous
 *    playback. It must stop at the end of the step ("Step N+1 of M", Play offered), as it would without the switch.
 * 2. Manual pan and zoom of the stage (dragging it, the mouse wheel) must survive the switch: after a run,
 *    before any run, and after editing the input (which draws the new arrangement).
 *
 * Pages load in light and switch to dark. 1440 wide, for the "Step N of M" readout (shown above 1360px).
 * Steps are played at 0.25× so one Next step lasts about 3 seconds, long enough to switch theme during it.
 */

interface Template {
  name: string;
  crumb: CrumbResponse;
}

const TEMPLATES: Template[] = [
  { name: `quicksort bars, ${CRUMBS_12.name}`, crumb: CRUMBS_12.crumb },
  { name: `one BST, ${FORCED_24.name}`, crumb: FORCED_24.crumb },
];

/** Opens the crumb, runs try 1 on the served arrangement and skips to its end. */
const runAndSkip = async (crumbsPage: CrumbsPage, crumb: CrumbResponse, context: string) => {
  await crumbsPage.serve(crumb);
  await crumbsPage.open();
  await crumbsPage.run();
  await crumbsPage.skip(context);
};

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

/** The /crumbs stage has no zoom buttons: the player drags it and turns the mouse wheel over it. */
const DRAG_AND_WHEEL: PanAndZoom = {
  how: 'stage dragged 70px right and 25px down, then mouse wheel turned 240 up (zoom in) over its centre',
  apply: async (stage) => {
    await stage.drag(70, 25);
    await stage.wheel(-240);
  },
};

test.describe('crumbs game theme switch keeps playback', () => {
  test.use({ colorScheme: 'light', viewport: WIDE });

  for (const { name, crumb } of TEMPLATES) {
    test(`${name}: switching theme while one Next step animates stops at the end of that step`, async ({ page, crumbsPage }) => {
      const ctx = `${name}, try 1 run and skipped`;
      await runAndSkip(crumbsPage, crumb, ctx);
      const stopped = await new StagePlayback(page).expectOneStepSurvivesSwitch(ctx);
      expect(stopped.button, `${ctx}: switching theme during Next step should leave playback paused with Play offered`).toBe('Play');
    });
  }

  test(`quicksort bars, ${CRUMBS_12.name}: switching theme right after Previous step keeps that step, paused`, async ({ page, crumbsPage, crumbsStage }) => {
    const ctx = `quicksort bars, ${CRUMBS_12.name}, try 1 run and skipped, Back to the start, Next step to step 3, then Previous step`;
    const playback = new StagePlayback(page);
    await runAndSkip(crumbsPage, CRUMBS_12.crumb, ctx);
    await crumbsPage.transport.rewind();
    await playback.stepTo(3, ctx);
    const at = await playback.position(ctx);
    expect(at?.step, `${ctx}: the playback should show "Step 3 of M"`).toBe(3);
    await crumbsPage.transport.stepBack();
    await playback.expectState({ button: 'Play', step: `Step 2 of ${at?.of}` }, `${ctx}: Previous step from step 3 should show step 2, paused`);
    await crumbsStage.switchTheme('dark', `${ctx}, switching light to dark`);
    await playback.expectState(
      { button: 'Play', step: `Step 2 of ${at?.of}` },
      `${ctx}, then switching light to dark: playback should stay paused at "Step 2 of ${at?.of}"`,
    );
    await playback.expectProgressStays(`${ctx}, after the switch`);
  });

  for (const { name, crumb } of TEMPLATES) {
    test(`${name}: a stage the player dragged and zoomed keeps its pan and zoom through a theme switch`, async ({ page, crumbsPage, crumbsStage }) => {
      const ctx = `${name}, try 1 run and skipped`;
      await runAndSkip(crumbsPage, crumb, ctx);
      expect(await crumbsPage.roundedProgress(ctx), `${ctx}: test setup: the run should be at its end (Animation progress 100)`).toBe(100);
      await expectPanAndZoomSurviveSwitch(new StageGeometry(page), crumbsStage, DRAG_AND_WHEEL, ctx);
    });
  }

  test(`quicksort bars, ${CRUMBS_12.name}: a stage dragged and zoomed before any run keeps its pan and zoom through a theme switch`, async ({ page, crumbsPage, crumbsStage }) => {
    const ctx = `quicksort bars, ${CRUMBS_12.name}, before any run (the served ${fmt(CRUMBS_12.start.values)} drawn)`;
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();
    await expect.poll(() => crumbsPage.drawnValues(), { message: `${ctx}: test setup: the stage should draw the served arrangement` }).toEqual([...CRUMBS_12.start.values]);
    await expectPanAndZoomSurviveSwitch(new StageGeometry(page), crumbsStage, DRAG_AND_WHEEL, ctx);
  });

  test(`index drift, ${DRIFT_26.name}: a stage dragged and zoomed before any run keeps its pan and zoom through a theme switch`, async ({ page, crumbsPage, crumbsTemplate, crumbsStage }) => {
    const ctx = `index drift, ${DRIFT_26.name}, before any run (the start list ${fmt(DRIFT_26.crumb.start)} drawn)`;
    const stage = new StageGeometry(page);
    await crumbsPage.serve(DRIFT_26.crumb);
    await crumbsTemplate.operations.open(ctx);
    expect((await stage.settled(ctx)).nodes.map((node) => node.value), `${ctx}: test setup: the stage should draw the start list`).toEqual([...DRIFT_26.crumb.start]);
    await expectPanAndZoomSurviveSwitch(stage, crumbsStage, DRAG_AND_WHEEL, ctx);
  });

  test(`quicksort bars, ${CRUMBS_12.name}: a stage dragged and zoomed after editing the input keeps its pan and zoom through a theme switch`, async ({ page, crumbsPage, crumbsStage }) => {
    const { goal } = CRUMBS_12;
    const ctx = `quicksort bars, ${CRUMBS_12.name}, before any run, slots ${goal.swap.join(' and ')} swapped so the stage draws ${fmt(goal.values)}`;
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();
    await crumbsPage.swap(goal.swap[0], goal.swap[1]);
    await expect.poll(() => crumbsPage.drawnValues(), { message: `${ctx}: test setup: the stage should draw the edited arrangement` }).toEqual([...goal.values]);
    await expectPanAndZoomSurviveSwitch(new StageGeometry(page), crumbsStage, DRAG_AND_WHEEL, ctx);
  });
});
