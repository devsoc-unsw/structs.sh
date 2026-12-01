import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { DatedCrumb } from '../support/crumbs-history';
import type { CrumbsPage } from '../support/crumbs-page';
import { contentDifferences, type CrumbsStageView, type StageView } from '../support/crumbs-stage-view';
import { UPSET_25 } from '../support/crumbs-tree-fixtures';

/**
 * Step 3b promised that a refresh shows the finished crumb again. After a reload, a day with saved tries
 * shows its most recent try's run as it looked right after that run ended: the live counter shows that
 * try's count, the playback sits at the run's last step ("Step N of N"), the stage draws the run's last
 * frame, and Replay, rewinding and stepping back work as they did before the reload. This holds whether the
 * day is finished or still has tries left. A day with no tries is unchanged.
 *
 * Found by the 3e exploratory run: after reloading a finished quicksort day, COMPARISONS read 0, the
 * playback said "No steps yet" and Play/Replay were disabled, while the tries, Score and Goal reached
 * were right.
 *
 * The viewport is 1440 wide because the playback's "Step N of M" readout only shows on screens wider than 1360.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const QUICKSORT_DAY: DatedCrumb = { ...CRUMBS_12.crumb, date: '2026-12-21' };
const UPSET_DAY: DatedCrumb = { ...UPSET_25.crumb, date: '2026-12-21' };

const swapRunSkip = async (crumbsPage: CrumbsPage, swap: readonly [number, number], context: string) => {
  await crumbsPage.swap(swap[0], swap[1]);
  await crumbsPage.run();
  await crumbsPage.skip(context);
};

/** From the end of the run: steps back until Comparisons drops, notes the step readout there, then skips back to the end. */
const stepBackFromEnd = async (crumbsPage: CrumbsPage, crumbsStage: CrumbsStageView, from: number, context: string) => {
  const back = await crumbsPage.stepBackUntilCounterDrops(from, context);
  const step = await crumbsStage.stepText(`${context}, after stepping back`);
  await crumbsPage.transport.skipToEnd(`${context}, back to the end`);
  return { counter: back.counter, steps: back.steps, step };
};

/** After the reload: the same last frame, the same step readout, and the playback complete with Replay enabled. */
const expectRunRestored = async (crumbsPage: CrumbsPage, crumbsStage: CrumbsStageView, before: StageView, context: string) => {
  await crumbsStage.expectStepText(
    before.step,
    `${context}: the playback should sit at the last try's last step, as it did before the reload ("${before.step}", not "No steps yet")`,
  );
  expect(await crumbsPage.roundedProgress(context), `${context}: Animation progress should be at the end (100) of the last try's run`).toBe(100);
  await crumbsStage.expectPlaybackButton('Replay', true, `${context}: the last try's run is complete, so the play button should offer Replay, enabled`);
  const after = await crumbsStage.settledView(context);
  expect(
    contentDifferences(before.contents, after.contents),
    `${context}: each stage should draw the last frame of the last try's run, as it did before the reload`,
  ).toEqual([]);
  expect(after.looks, `${context}: each stage should be coloured as it was at the end of the run before the reload`).toEqual(before.looks);
};

test.describe('crumbs game reload', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('after a reload with tries left, the last try is shown at its end and its playback still works', async ({ crumbsPage, crumbsHistory, crumbsStage }) => {
    const { goal } = CRUMBS_12;
    await crumbsHistory.serveOnly(QUICKSORT_DAY);
    await crumbsPage.open();
    const ctx = `${CRUMBS_12.name} dated ${QUICKSORT_DAY.date}, try 1 ${fmt(goal.values)} (${goal.count} comparisons)`;
    await swapRunSkip(crumbsPage, goal.swap, ctx);
    await crumbsPage.expectStatusNumber('Comparisons', goal.count, `${ctx}: before the reload, Comparisons should show the run's ${goal.count}`);
    const before = await crumbsStage.settledView(`${ctx}, before the reload`);
    expect(before.step, `${ctx}: before the reload, the playback should be at the run's last step`).toMatch(/^Step (\d+) of \1$/);
    const backBefore = await stepBackFromEnd(crumbsPage, crumbsStage, goal.count, `${ctx}, before the reload`);

    await crumbsHistory.reload(`${ctx}, then reload`);
    const reloaded = `${ctx}, after reloading /crumbs with 2 tries left`;
    await crumbsPage.expectStatusNumber(
      'Comparisons',
      goal.count,
      `${reloaded}: Comparisons should show the last try's ${goal.count}, as right after that run ended, not 0`,
    );
    await expectRunRestored(crumbsPage, crumbsStage, before, reloaded);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${reloaded}: Tries left should still be 2`);
    expect(await crumbsPage.canRun(), `${reloaded}: Run should stay enabled with 2 tries left`).toBe(true);

    const backAfter = await stepBackFromEnd(crumbsPage, crumbsStage, goal.count, `${reloaded}, stepping back from the end`);
    expect(
      backAfter,
      `${reloaded}: Previous step from the end should step back through the restored run as it did before the reload (step readout and Comparisons where it first drops below ${goal.count})`,
    ).toEqual(backBefore);
    await crumbsPage.transport.rewind();
    await crumbsPage.expectStatusNumber('Comparisons', 0, `${reloaded}: Back to the start should rewind the restored run to 0 comparisons`);
    await crumbsPage.transport.skipToEnd(reloaded);
    await crumbsPage.expectStatusNumber('Comparisons', goal.count, `${reloaded}: Skip to the end should bring Comparisons back to ${goal.count}`);

    await crumbsPage.transport.replay();
    await expect
      .poll(() => crumbsPage.roundedProgress(reloaded), { message: `${reloaded}: Replay should play the restored run again from the start (Animation progress below 100)` })
      .toBeLessThan(100);
    await crumbsPage.transport.skipToEnd(`${reloaded}, after Replay`);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${reloaded}: replaying the restored run must not use a try`);
  });

  test('after a reload of a finished day, the counter shows the most recent try, not the best', async ({ crumbsPage, crumbsHistory, crumbsStage, crumbsTemplate }) => {
    const tries = [CRUMBS_12.goal, CRUMBS_12.lowFromGoal, CRUMBS_12.thirdFromLow];
    const last = CRUMBS_12.thirdFromLow;
    await crumbsHistory.serveOnly(QUICKSORT_DAY);
    await crumbsPage.open();
    const ctx = `${CRUMBS_12.name} dated ${QUICKSORT_DAY.date}, finished with tries ${tries.map((t) => t.count).join(', ')} (last ${fmt(last.values)})`;
    for (const [i, attempt] of tries.entries()) await swapRunSkip(crumbsPage, attempt.swap, `${ctx} try ${i + 1}`);
    await crumbsPage.expectStatusNumber('Tries left', 0, `${ctx}: the day should be finished`);
    await crumbsPage.expectStatusNumber('Comparisons', last.count, `${ctx}: before the reload, Comparisons should show the last run's ${last.count}`);
    const before = await crumbsStage.settledView(`${ctx}, before the reload`);
    expect(before.step, `${ctx}: before the reload, the playback should be at the last run's last step`).toMatch(/^Step (\d+) of \1$/);
    const backBefore = await stepBackFromEnd(crumbsPage, crumbsStage, last.count, `${ctx}, before the reload`);

    await crumbsHistory.reload(`${ctx}, then reload`);
    const reloaded = `${ctx}, after reloading /crumbs`;
    await crumbsPage.expectStatusNumber(
      'Comparisons',
      last.count,
      `${reloaded}: Comparisons should show the most recent try's ${last.count} (not 0, and not the highest score ${CRUMBS_12.goal.count})`,
    );
    await crumbsPage.expectStatusNumber('Score', CRUMBS_12.goal.count, `${reloaded}: Score should still be the highest try, ${CRUMBS_12.goal.count}`);
    await crumbsTemplate.expectGoalReached(true, reloaded);
    await expectRunRestored(crumbsPage, crumbsStage, before, reloaded);

    const backAfter = await stepBackFromEnd(crumbsPage, crumbsStage, last.count, `${reloaded}, stepping back from the end`);
    expect(
      backAfter,
      `${reloaded}: Previous step from the end should step back through the restored run as it did before the reload`,
    ).toEqual(backBefore);
    await crumbsPage.transport.rewind();
    await crumbsPage.expectStatusNumber('Comparisons', 0, `${reloaded}: Back to the start should rewind the restored run to 0 comparisons`);
    await crumbsPage.transport.skipToEnd(reloaded);
    await crumbsPage.expectStatusNumber('Comparisons', last.count, `${reloaded}: Skip to the end should bring Comparisons back to ${last.count}`);
    expect(await crumbsPage.canShare(), `${reloaded}: Share should stay enabled on the finished day`).toBe(true);
  });

  test('after a reload, both stages of a two-stage template show the last try at its end', async ({ crumbsPage, crumbsHistory, crumbsStage, crumbsTemplate }) => {
    const { start } = UPSET_25;
    await crumbsHistory.serveOnly(UPSET_DAY);
    await crumbsPage.open();
    const ctx = `${UPSET_25.name} dated ${UPSET_DAY.date}, try 1 ${fmt(start.values)} (BST ${start.bst}, AVL ${start.avl})`;
    await crumbsPage.run();
    await crumbsPage.skip(ctx);
    const before = await crumbsStage.settledView(`${ctx}, before the reload`);
    expect(before.step, `${ctx}: before the reload, the playback should be at the run's last step`).toMatch(/^Step (\d+) of \1$/);

    await crumbsHistory.reload(`${ctx}, then reload`);
    const reloaded = `${ctx}, after reloading /crumbs with 2 tries left`;
    await crumbsPage.expectStatusNumber('BST nodes passed', start.bst, `${reloaded}: BST nodes passed should show the last try's ${start.bst}, not 0`);
    await crumbsPage.expectStatusNumber('AVL nodes passed', start.avl, `${reloaded}: AVL nodes passed should show the last try's ${start.avl}, not 0`);
    await crumbsTemplate.stages.expectTree('BST', start.bstTree, `${reloaded}: the BST stage should draw the last try's final BST`);
    await crumbsTemplate.stages.expectTree('AVL tree', start.avlTree, `${reloaded}: the AVL tree stage should draw the last try's final AVL tree`);
    await expectRunRestored(crumbsPage, crumbsStage, before, reloaded);
    await crumbsPage.transport.rewind();
    await crumbsPage.expectStatusNumber('BST nodes passed', 0, `${reloaded}: Back to the start should rewind both stages (BST nodes passed 0)`);
    await crumbsPage.expectStatusNumber('AVL nodes passed', 0, `${reloaded}: Back to the start should rewind both stages (AVL nodes passed 0)`);
  });

  test('after a reload with no tries, the playback is still empty', async ({ crumbsPage, crumbsHistory, crumbsStage }) => {
    await crumbsHistory.serveOnly(QUICKSORT_DAY);
    await crumbsPage.open();
    await crumbsHistory.reload(`${CRUMBS_12.name} dated ${QUICKSORT_DAY.date}, reloaded before any try`);
    const ctx = `${CRUMBS_12.name} dated ${QUICKSORT_DAY.date}, reloaded before any try`;
    await crumbsPage.expectStatusNumber('Comparisons', 0, `${ctx}: Comparisons should be 0 with no try played`);
    await crumbsPage.expectStatusNumber('Tries left', 3, `${ctx}: Tries left should be 3`);
    await crumbsStage.expectStepText('No steps yet', `${ctx}: the playback should have no steps with no try played`);
    await crumbsStage.expectPlaybackButton('Play', false, `${ctx}: Play should be disabled with no try played`);
    expect(await crumbsPage.values(), `${ctx}: Crumb array should show the served arrangement ${fmt(CRUMBS_12.start.values)}`).toEqual([...CRUMBS_12.start.values]);
  });
});
