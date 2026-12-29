import { test, expect } from '../support/test';
import type { CrumbResponse } from '../support/crumbs-fixtures';
import type { DatedCrumb } from '../support/crumbs-history';
import type { CrumbsPage } from '../support/crumbs-page';
import { INSERTION_22 } from '../support/crumbs-sorting-fixtures';
import { AVL_23 } from '../support/crumbs-tree-fixtures';
import { cameraDifferences, describeCameras, StageCameras, type StageCamera } from '../support/crumbs-stage-cameras';
import { describeNodes, StageGeometry, type StageFrame } from '../support/stage-geometry';

/**
 * B59: a finished run on /crumbs comes back fitted to what it draws, as it was when the run ended.
 *
 * The camera of a stage is the translate and scale its drawing is shown with. When a run ends, each stage is
 * fitted to its last drawing with no room for a step to come. Coming back to the finished run (reloading
 * /crumbs, or Go back then the browser's Back) must show every stage with that same camera, within 1px and
 * 0.001 of scale, and a theme switch afterwards must not move it.
 *
 * Found on the broken build: a fit two animation frames after the layout still left room for "the step to
 * come", so after a reload or Back the merge sort drawing sat about 40px higher (1280x800: translate y -64.25
 * at the end of the run, -104.56 after coming back) and the AVL tree was drawn 0.5-0.7% smaller; the next
 * theme switch put it right. Each camera is read only once it has stayed the same over several reads, each
 * two animation frames after a 150 ms wait, so the late fit has had its turn.
 *
 * The guard at the end checks the other side: a run that is not finished is still fitted with room for the
 * step to come, before that step draws anything there. Merge sort's top row is all a stage at step 0 shows, so
 * at step 0 its camera must already differ from the camera fitted to the drawing alone (before Run, or at the
 * end of the run), and it must not move over the first five steps, which draw the lower row. Two ways to step 0
 * are checked: Back to the start straight after Run (Run has just made a new layout, so the two fits after a
 * layout give that room) and Back to the start from the end of the run (no new layout: the step fit gives it).
 * Measured at 1280x800 on the fixed build: merge camera before Run and at the end translate(-35.08, -64.25)
 * scale(0.79932), at step 0 to step 5 translate(-34.05, -104.56) scale(0.79593). With no room the camera stays
 * at -64.25 at step 0 and moves up by about 40px when step 1 or step 3 draws.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

interface Case {
  name: string;
  crumb: CrumbResponse;
  values: readonly number[];
}

const CASES: Case[] = [
  { name: `insertion and merge sort, ${INSERTION_22.name}`, crumb: INSERTION_22.crumb, values: INSERTION_22.start.values },
  { name: `AVL tree, ${AVL_23.name}`, crumb: AVL_23.crumb, values: AVL_23.start.values },
];

const VIEWPORTS = [
  { size: '1280x800', use: { viewport: { width: 1280, height: 800 } } },
  { size: '390x844 phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
];

const dated = (crumb: CrumbResponse): DatedCrumb => ({ ...crumb, date: '2026-12-21' });

/** Waits until the restored run is at its end (Animation progress 100), then until every camera is still. */
const settledAtEnd = async (crumbsPage: CrumbsPage, cameras: StageCameras, context: string): Promise<StageCamera[]> => {
  await expect
    .poll(() => crumbsPage.roundedProgress(context), { message: `${context}: the finished run should be shown at its end (Animation progress 100)` })
    .toBe(100);
  return cameras.settled(context);
};

/** Some bar is drawn well below the top row: merge sort has drawn into its lower row. */
const drawsLowerRow = (frame: StageFrame): boolean => {
  const top = Math.min(...frame.nodes.map((node) => node.y));
  return frame.nodes.some((node) => node.y > top + node.height * 2);
};

/** The merge sort stage's camera, alone, so the insertion stage (which never needs room) is not compared. */
const mergeCamera = (all: readonly StageCamera[], merge: number): StageCamera[] => all.slice(merge, merge + 1);

/**
 * From step 0 of a run that is not finished, presses Next step five times. At step 0 the merge stage's camera
 * must differ from `unroomed` (the camera fitted to the drawing alone), and after each step it must be the step 0
 * camera and every bar inside the stage. Soft checks, so both ways to step 0 report. Returns the frames, to check
 * that some step drew the lower row.
 */
const expectRoomBeforeLowerRow = async (
  { cameras, crumbsPage, stage, merge }: { cameras: StageCameras; crumbsPage: CrumbsPage; stage: StageGeometry; merge: number },
  unroomed: readonly StageCamera[],
  context: string,
): Promise<StageFrame[]> => {
  const atStart = mergeCamera(await cameras.settled(context), merge);
  expect.soft(
    cameraDifferences(unroomed, atStart),
    `${context}: at step 0 only merge sort's top row is drawn, but the run is not finished, so the merge stage should already leave room below it for the rows to come (a camera other than the one fitted to the drawing alone, ${describeCameras(unroomed)}); got ${describeCameras(atStart)}`,
  ).not.toEqual([]);
  const frames: StageFrame[] = [];
  for (let step = 1; step <= 5; step += 1) {
    const at = `${context}, then Next step x${step}`;
    await crumbsPage.transport.stepForward();
    const now = mergeCamera(await cameras.settled(at), merge);
    const frame = await stage.settled(at);
    frames.push(frame);
    expect.soft(
      cameraDifferences(atStart, now),
      `${sameCamera(at, atStart, now)}. The merge stage left room for this step at step 0, so it should not move (drawn: ${describeNodes(frame.nodes)})`,
    ).toEqual([]);
    expect.soft(
      frame.nodes.filter((node) => !node.inside).map((node) => node.value),
      `${at}: every merge bar should be inside the ${frame.stage.width}x${frame.stage.height} stage (drawn: ${describeNodes(frame.nodes)}; camera ${describeCameras(now)})`,
    ).toEqual([]);
  }
  return frames;
};

/** The failure message for a camera that should not have changed: the action, then the expected and actual cameras. */
const sameCamera = (action: string, expected: readonly StageCamera[], actual: readonly StageCamera[]) =>
  `${action}: every stage should keep its camera within 1px and 0.001 of scale; expected ${describeCameras(expected)}, got ${describeCameras(actual)}`;

for (const { size, use } of VIEWPORTS) {
  test.describe(`crumbs finished run fit at ${size}`, () => {
    test.use({ colorScheme: 'light', ...use });

    for (const { name, crumb, values } of CASES) {
      test(`${name}: a finished run comes back with the camera it ended with, and a theme switch keeps it`, async ({
        page,
        crumbsPage,
        crumbsHistory,
        crumbsStage,
      }) => {
        const cameras = new StageCameras(page);
        await crumbsHistory.serveOnly(dated(crumb));
        await crumbsPage.open();
        const ctx = `${name} at ${size}, try 1 ${fmt(values)} run, then Skip`;
        await crumbsPage.run();
        await crumbsPage.skip(ctx);
        await crumbsPage.expectStatusNumber('Tries left', 2, `${ctx}: try 1 should be scored and saved before the reload`);
        const ended = await settledAtEnd(crumbsPage, cameras, `${ctx}, at the end of the run`);

        const reloaded = `${ctx}, then reloading /crumbs`;
        await crumbsHistory.reload(reloaded);
        const afterReload = await settledAtEnd(crumbsPage, cameras, reloaded);
        expect.soft(cameraDifferences(ended, afterReload), sameCamera(reloaded, ended, afterReload)).toEqual([]);

        const returned = `${reloaded}, then Go back and the browser's Back`;
        await crumbsPage.goBack();
        await expect(page, `${returned}: Go back should leave /crumbs`).not.toHaveURL(/\/crumbs$/);
        await crumbsHistory.browserBackToCrumbs(returned);
        const afterBack = await settledAtEnd(crumbsPage, cameras, returned);
        expect.soft(cameraDifferences(ended, afterBack), sameCamera(returned, ended, afterBack)).toEqual([]);

        const switched = `${returned}, then switching light to dark`;
        const [{ background }] = await crumbsStage.looks();
        await crumbsStage.switchTheme('dark', switched);
        await crumbsStage.expectStageBackgroundChanged(background, `${switched}: the stages should redraw in dark`);
        const afterSwitch = await settledAtEnd(crumbsPage, cameras, switched);
        expect.soft(cameraDifferences(afterBack, afterSwitch), sameCamera(switched, afterBack, afterSwitch)).toEqual([]);
      });
    }
  });
}

test.describe('crumbs unfinished run fit at 1280x800', () => {
  test.use({ colorScheme: 'light', viewport: { width: 1280, height: 800 } });

  test(`insertion and merge sort, ${INSERTION_22.name}: at step 0 the merge stage already leaves room for the lower row, after Run and after the end`, async ({
    page,
    crumbsPage,
    crumbsHistory,
  }) => {
    const { values } = INSERTION_22.start;
    const cameras = new StageCameras(page);
    await crumbsHistory.serveOnly(dated(INSERTION_22.crumb));
    await crumbsPage.open();
    const ctx = `insertion and merge sort, ${INSERTION_22.name} at 1280x800, try 1 ${fmt(values)}`;
    const beforeRun = await cameras.settled(`${ctx}, before Run`);
    const merge = beforeRun.findIndex((camera) => /merge/i.test(camera.stage));
    expect(merge, `${ctx}: test setup: /crumbs should draw a "Merge sort drawing" stage (stages: ${describeCameras(beforeRun)})`).toBeGreaterThanOrEqual(0);
    const guard = { cameras, crumbsPage, stage: new StageGeometry(page, merge), merge };

    // 0.25x, so Back to the start lands before the first step plays and refits.
    await crumbsPage.transport.setSpeed(0.25);
    await crumbsPage.run();
    await crumbsPage.transport.rewind();
    const afterRun = `${ctx} at 0.25x, Run, then Back to the start straight away (a new layout, no Skip)`;
    const fromRun = await expectRoomBeforeLowerRow(guard, mergeCamera(beforeRun, merge), afterRun);
    expect(fromRun.filter(drawsLowerRow).length, `${afterRun}: test setup: the first 5 steps should draw bars in merge sort's lower row, or this test checks nothing`).toBeGreaterThan(0);

    await crumbsPage.transport.skipToEnd(`${ctx}, Skip to the end`);
    const ended = await settledAtEnd(crumbsPage, cameras, `${ctx}, Skip to the end`);
    await crumbsPage.transport.rewind();
    await expectRoomBeforeLowerRow(guard, mergeCamera(ended, merge), `${ctx}, Skip to the end, then Back to the start (no new layout)`);
  });
});
