import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { DatedCrumb } from '../support/crumbs-history';
import { DRIFT_26 } from '../support/crumbs-list-fixtures';
import { CrumbsMidRun, skipThenReloadView, type TryView } from '../support/crumbs-mid-run';
import type { CrumbsPage } from '../support/crumbs-page';
import type { CrumbsTemplatePage } from '../support/crumbs-template-page';
import { AVL_23, UPSET_25 } from '../support/crumbs-tree-fixtures';

/**
 * Pressing Run uses the try. Before this change a try was saved only when its run's animation ended, so a
 * player could press Run, watch the counter climb (or step through the run), reload before the end and get
 * the try back: a free preview. Now a reload at any point after Run (playing, paused, or after stepping)
 * keeps the try. After the reload the page looks exactly as if the player had pressed Skip and then
 * reloaded: Tries left one lower, the try in the Tries list with its score (or ✗ when unsolved), Score and
 * Goal reached from it, and the run restored at its end ("Step N of N", Replay enabled). Reloading mid-run
 * on the third try finishes the day (Share, the ended message, and the streak).
 *
 * Each test compares the mid-run reload with a reference page in a fresh browser context that played the
 * same input, pressed Skip, and reloaded. The running tab itself still updates only when the run ends or
 * Skip is pressed.
 *
 * The viewport is 1440 wide because the playback's "Step N of M" readout only shows on screens wider than 1360.
 * Runs are slowed to 0.25× so the reload lands part-way through.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const DATE = '2026-12-21';
const QUICKSORT_DAY: DatedCrumb = { ...CRUMBS_12.crumb, date: DATE };
const AVL_DAY: DatedCrumb = { ...AVL_23.crumb, date: DATE };
const UPSET_DAY: DatedCrumb = { ...UPSET_25.crumb, date: DATE };
const DRIFT_DAY: DatedCrumb = { ...DRIFT_26.crumb, date: DATE };
const MID = 'after reloading mid-run';
const SKIPPED = 'after pressing Skip and reloading (reference page)';

const runSkip = async (crumbsPage: CrumbsPage, swap: readonly [number, number] | null, context: string) => {
  if (swap) await crumbsPage.swap(swap[0], swap[1]);
  await crumbsPage.run();
  await crumbsPage.skip(context);
};

/** Opens /crumbs, swaps `swap` (if any), runs and skips: the reference play for a one-try arrangement day. */
const arrangementReference = (swap: readonly [number, number] | null, context: string) => async (crumbs: CrumbsPage) => {
  await crumbs.open();
  await runSkip(crumbs, swap, context);
};

const expectTryKept = async (crumbsPage: CrumbsPage, crumbsTemplate: CrumbsTemplatePage, triesLeft: number, chips: readonly string[], context: string) => {
  await crumbsPage.expectStatusNumber(
    'Tries left',
    triesLeft,
    `${context}: Run was pressed before the reload, so that try is used and Tries left should be ${triesLeft}, as after Skip and reload`,
  );
  await crumbsTemplate.expectTryChips(chips, `${context}: the try that was running when the page reloaded should be saved in the Tries list with its score`);
};

test.describe('crumbs game: pressing Run uses the try', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('reloading while the run plays keeps the try, as Skip then reload does (quicksort, swapped arrangement)', async ({ browser, page, crumbsPage, crumbsHistory, crumbsTemplate }) => {
    const { goal } = CRUMBS_12;
    const counters = ['Comparisons'];
    const ctx = `${CRUMBS_12.name} dated ${DATE}, try 1 ${fmt(goal.values)} (swap slots ${goal.swap.join(' and ')}, ${goal.count} comparisons ⭐)`;
    const reference = await skipThenReloadView(browser, QUICKSORT_DAY, counters, 1, arrangementReference(goal.swap, ctx), ctx);

    const midRun = new CrumbsMidRun(page);
    await crumbsHistory.serveOnly(QUICKSORT_DAY);
    await crumbsPage.open();
    await crumbsPage.swap(goal.swap[0], goal.swap[1]);
    await crumbsPage.transport.setSpeed(0.25);
    await crumbsPage.run();
    await midRun.waitUntilPartWay(`${ctx}, playing`, 'Comparisons');
    await midRun.reload(`${ctx}, reloaded while the run plays`);

    const reloaded = `${ctx}, ${MID} while it played`;
    await expectTryKept(crumbsPage, crumbsTemplate, 2, [`${goal.count} ⭐`], reloaded);
    await crumbsPage.expectStatusNumber('Score', goal.count, `${reloaded}: Score should show the kept try's ${goal.count}`);
    await crumbsTemplate.expectGoalReached(true, `${reloaded}: the kept try's ${goal.count} reaches the goal of ${CRUMBS_12.crumb.goal}`);
    await crumbsPage.expectStatusNumber('Comparisons', goal.count, `${reloaded}: Comparisons should show the kept try's run at its end (${goal.count})`);
    await midRun.expectSameAs(reference, counters, MID, SKIPPED, reloaded);

    expect(await crumbsPage.canRun(), `${reloaded}: Run should stay enabled with 2 tries left`).toBe(true);
    await crumbsPage.transport.replay();
    await crumbsPage.transport.skipToEnd(`${reloaded}, after Replay`);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${reloaded}: replaying the restored try must not use another try`);
  });

  test('reloading while the run is paused keeps the try (AVL tree, swapped insert order)', async ({ browser, page, crumbsPage, crumbsTemplate }) => {
    const { doubles } = AVL_23;
    const counters = ['Rotations'];
    const ctx = `${AVL_23.name} dated ${DATE}, try 1 ${fmt(doubles.values)} (swap slots ${doubles.swap.join(' and ')}, ${doubles.rotations} rotations ⭐)`;
    const reference = await skipThenReloadView(browser, AVL_DAY, counters, 1, arrangementReference(doubles.swap, ctx), ctx);

    const midRun = new CrumbsMidRun(page);
    await crumbsPage.serve(AVL_DAY);
    await crumbsPage.open();
    await crumbsPage.swap(doubles.swap[0], doubles.swap[1]);
    await crumbsPage.transport.setSpeed(0.25);
    await crumbsPage.run();
    await midRun.waitUntilPartWay(`${ctx}, playing`);
    await crumbsPage.transport.pause();
    await midRun.expectStillRunning(`${ctx}, paused`);
    await midRun.reload(`${ctx}, reloaded while paused`);

    const reloaded = `${ctx}, ${MID} while paused`;
    await expectTryKept(crumbsPage, crumbsTemplate, 2, [`${doubles.rotations} ⭐`], reloaded);
    await crumbsPage.expectStatusNumber('Score', doubles.rotations, `${reloaded}: Score should show the kept try's ${doubles.rotations} rotations`);
    expect(await crumbsPage.values(), `${reloaded}: Crumb array should show the kept try's insert order ${fmt(doubles.values)}`).toEqual([...doubles.values]);
    await midRun.expectSameAs(reference, counters, MID, SKIPPED, reloaded);
  });

  test('reloading after stepping through part of the run keeps an unsolved try as ✗ (two-stage BST vs AVL)', async ({ browser, page, crumbsPage, crumbsTemplate }) => {
    const { start } = UPSET_25;
    const counters = ['BST nodes passed', 'AVL nodes passed'];
    const ctx = `${UPSET_25.name} dated ${DATE}, try 1 ${fmt(start.values)} (BST ${start.bst} >= AVL ${start.avl}: unsolved)`;
    const reference = await skipThenReloadView(browser, UPSET_DAY, counters, 1, arrangementReference(null, ctx), ctx);

    const midRun = new CrumbsMidRun(page);
    await crumbsPage.serve(UPSET_DAY);
    await crumbsPage.open();
    await crumbsPage.transport.setSpeed(0.25);
    await crumbsPage.run();
    await midRun.waitUntilPartWay(`${ctx}, playing`, 'BST nodes passed');
    await crumbsPage.transport.pause();
    await midRun.step('Next step', `${ctx}, paused`);
    await midRun.step('Next step', `${ctx}, paused`);
    await midRun.step('Previous step', `${ctx}, paused`);
    await midRun.expectStillRunning(`${ctx}, after stepping`);
    await midRun.reload(`${ctx}, reloaded after stepping`);

    const reloaded = `${ctx}, ${MID} after Next step, Next step, Previous step`;
    await expectTryKept(crumbsPage, crumbsTemplate, 2, ['✗'], reloaded);
    await crumbsTemplate.expectNoScore(reloaded);
    await crumbsTemplate.expectGoalReached(false, `${reloaded}: the kept try is unsolved`);
    await crumbsTemplate.expectTryResult([start.bst, start.avl], [/BST/, /AVL/], reloaded);
    await midRun.expectSameAs(reference, counters, MID, SKIPPED, reloaded);
    expect(await crumbsPage.canRun(), `${reloaded}: Run should stay enabled with 2 tries left`).toBe(true);
  });

  test('reloading mid-run keeps an Index drift try with its operation list', async ({ browser, page, crumbsPage, crumbsTemplate }) => {
    const { costly } = DRIFT_26;
    const counters = ['Operations', 'Nodes walked', 'Cost'];
    const ctx = `${DRIFT_26.name} dated ${DATE}, try 1 ${costly.listed.join(', ')} (solved, cost ${costly.cost} > goal ${DRIFT_26.crumb.goal})`;
    const reference = await skipThenReloadView(
      browser,
      DRIFT_DAY,
      counters,
      1,
      async (crumbs, template) => {
        await template.operations.open(ctx);
        await template.operations.build(costly.operations, costly.listed, ctx);
        await crumbs.run();
        await crumbs.skip(ctx);
      },
      ctx,
    );

    const midRun = new CrumbsMidRun(page);
    await crumbsPage.serve(DRIFT_DAY);
    await crumbsTemplate.operations.open(ctx);
    await crumbsTemplate.operations.build(costly.operations, costly.listed, ctx);
    await crumbsPage.transport.setSpeed(0.25);
    await crumbsPage.run();
    await midRun.waitUntilPartWay(`${ctx}, playing`);
    await crumbsPage.transport.pause();
    await midRun.step('Next step', `${ctx}, paused`);
    await midRun.expectStillRunning(`${ctx}, after stepping`);
    await midRun.reload(`${ctx}, reloaded after stepping`);

    const reloaded = `${ctx}, ${MID} after a Next step`;
    await expectTryKept(crumbsPage, crumbsTemplate, 2, [`${costly.cost}`], reloaded);
    await crumbsPage.expectStatusNumber('Score', costly.cost, `${reloaded}: Score should show the kept try's cost ${costly.cost}`);
    await crumbsPage.expectStatusNumber('Cost', costly.cost, `${reloaded}: Cost should show the kept try's run at its end (${costly.cost})`);
    await midRun.expectSameAs(reference, counters, MID, SKIPPED, reloaded);
    expect(await crumbsPage.canRun(), `${reloaded}: Run should stay enabled with 2 tries left`).toBe(true);
  });

  test('reloading mid-run on the third try ends the day, with Share, the ended message and the streak', async ({ browser, page, crumbsPage, crumbsHistory, crumbsTemplate }) => {
    const { start, goal, highFromGoal } = CRUMBS_12;
    const counters = ['Comparisons'];
    const ctx = `${CRUMBS_12.name} dated ${DATE}, tries ${start.count}, ${goal.count} ⭐, then try 3 ${fmt(highFromGoal.values)} (${highFromGoal.count} ⭐)`;
    const playFirstTwo = async (crumbs: CrumbsPage) => {
      await crumbs.open();
      await runSkip(crumbs, null, `${ctx} try 1 ${fmt(start.values)}`);
      await runSkip(crumbs, goal.swap, `${ctx} try 2 ${fmt(goal.values)}`);
    };
    const reference = await skipThenReloadView(
      browser,
      QUICKSORT_DAY,
      counters,
      3,
      async (crumbs) => {
        await playFirstTwo(crumbs);
        await runSkip(crumbs, highFromGoal.swap, `${ctx} try 3`);
      },
      ctx,
    );

    const midRun = new CrumbsMidRun(page);
    await crumbsHistory.serveOnly(QUICKSORT_DAY);
    await playFirstTwo(crumbsPage);
    await crumbsHistory.expectStreak(null, `${ctx}, before try 3: the day isn't finished yet`);
    await crumbsPage.swap(highFromGoal.swap[0], highFromGoal.swap[1]);
    await crumbsPage.transport.setSpeed(0.25);
    await crumbsPage.run();
    await midRun.waitUntilPartWay(`${ctx}, try 3 playing`, 'Comparisons');
    await midRun.reload(`${ctx}, reloaded while try 3 plays`);

    const reloaded = `${ctx}, ${MID} on try 3`;
    const chips = [`${start.count}`, `${goal.count} ⭐`, `${highFromGoal.count} ⭐`];
    await expectTryKept(crumbsPage, crumbsTemplate, 0, chips, reloaded);
    expect(await crumbsPage.canRun(), `${reloaded}: the third try was used, so the day is over and Run should be disabled`).toBe(false);
    expect(await crumbsPage.canShare(), `${reloaded}: the day is over, so Share should be enabled`).toBe(true);
    await crumbsPage.expectStatusNumber('Score', highFromGoal.count, `${reloaded}: Score should be the highest of the three tries, ${highFromGoal.count}`);
    await crumbsHistory.expectStreak(1, `${reloaded}: the day counts as finished, so the streak should be 1 day`);
    await midRun.expectSameAs(reference, counters, MID, SKIPPED, reloaded);
    const view = await midRun.view(counters, reloaded);
    expect(
      view.message,
      `${reloaded}: the line under the actions should give the ended message "You reached the goal! Your highest score was ${highFromGoal.count}."`,
    ).toBe(`You reached the goal! Your highest score was ${highFromGoal.count}.`);
    await crumbsHistory.expectArrayFrozen(CRUMBS_12.crumb.values.length, reloaded);

    const want = [`Structs CRUMBS #12 · Quicksort · Goal ${CRUMBS_12.crumb.goal}`, ...chips, 'Streak: 1 day 🔥', 'structs.sh/crumbs'].join('\n');
    const shared = (await crumbsPage.shareText()).trim();
    expect(shared, `${reloaded}: Share text should be ${JSON.stringify(want)}, got ${JSON.stringify(shared)}`).toBe(want);
  });

  test('pressing Run leaves Tries left, Score, the Tries list and the message alone until the run ends', async ({ page, crumbsPage, crumbsHistory, crumbsTemplate }) => {
    const { goal, lowFromGoal, thirdFromLow } = CRUMBS_12;
    const counters = ['Comparisons'];
    const ctx = `${CRUMBS_12.name} dated ${DATE}, tries ${goal.count} ⭐ and ${lowFromGoal.count}, then try 3 ${fmt(thirdFromLow.values)} (${thirdFromLow.count})`;
    const midRun = new CrumbsMidRun(page);
    await crumbsHistory.serveOnly(QUICKSORT_DAY);
    await crumbsPage.open();
    await runSkip(crumbsPage, goal.swap, `${ctx} try 1`);
    await runSkip(crumbsPage, lowFromGoal.swap, `${ctx} try 2`);
    await crumbsPage.swap(thirdFromLow.swap[0], thirdFromLow.swap[1]);
    await crumbsPage.transport.setSpeed(0.25);

    const before = await midRun.view(counters, `${ctx}, before Run`);
    expect(before.triesLeft, `${ctx}, before Run: test setup: Tries left should read 1`).toMatch(/^\D*1(?!\d)/);
    expect(before.message, `${ctx}, before Run: test setup: the last try (${lowFromGoal.count}) missed the goal, so no line under the actions`).toBe('');

    await crumbsPage.run();
    await midRun.expectUnchangedWhilePlaying(before, 2, thirdFromLow.count, counters, 5, `${ctx}, right after Run`);
    await midRun.waitUntilPartWay(`${ctx}, playing`, 'Comparisons');
    await midRun.expectUnchangedWhilePlaying(before, 2, thirdFromLow.count, counters, 3, `${ctx}, with Comparisons climbing`);
    await crumbsPage.transport.pause();
    await midRun.step('Next step', `${ctx}, paused`);
    const pausedCtx = `${ctx}, paused mid-run after a Next step`;
    const paused = await midRun.view(counters, pausedCtx);
    midRun.expectSavedStateUnchanged(paused, before, 2, thirdFromLow.count, pausedCtx);
    expect(
      `Comparisons: ${paused.chips[2]}`,
      `${pausedCtx}: while paused, the running try's chip should show the live Comparisons count, as today`,
    ).toBe(paused.counters[0]);

    await crumbsPage.skip(`${ctx}, Skip`);
    const ended = `${ctx}, after Skip on try 3`;
    await crumbsPage.expectStatusNumber('Tries left', 0, `${ended}: Skip ends the run, so Tries left should drop to 0`);
    await crumbsTemplate.expectTryChips([`${goal.count} ⭐`, `${lowFromGoal.count}`, `${thirdFromLow.count}`], ended);
    await crumbsPage.expectStatusNumber('Score', goal.count, `${ended}: Score should be the highest try, ${goal.count}`);
    expect(await crumbsPage.canShare(), `${ended}: the day is over, so Share should be enabled`).toBe(true);
    await expect
      .poll(async () => (await midRun.view(counters, ended)).message, { message: `${ended}: the line under the actions should give the ended message` })
      .toBe(`You reached the goal! Your highest score was ${goal.count}.`);
  });
});
