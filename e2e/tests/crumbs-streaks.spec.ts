import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import { HISTORY_STORAGE_KEY, type DatedCrumb } from '../support/crumbs-history';
import { CrumbsPage } from '../support/crumbs-page';

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const dated = (number: number, date: string): DatedCrumb => ({ ...CRUMBS_12.crumb, number, date });
const header = (number: number) => `Structs CRUMBS #${number} · Quicksort · Goal ${CRUMBS_12.crumb.goal}`;

const DAY_20 = dated(11, '2026-12-20');
const DAY_21 = dated(12, '2026-12-21');
const DAY_22 = dated(13, '2026-12-22');
const DAY_24 = dated(15, '2026-12-24');

const swapRunSkip = async (crumbsPage: CrumbsPage, swap: readonly [number, number] | null, context: string) => {
  if (swap) await crumbsPage.swap(swap[0], swap[1]);
  await crumbsPage.run();
  await crumbsPage.skip(context);
};

/** Tries 30 (start), 34 ⭐ (2<->7) and 36 ⭐ (5<->7), as in the share text test in crumbs-run.spec.ts. */
const finishDay = async (crumbsPage: CrumbsPage, context: string) => {
  await swapRunSkip(crumbsPage, null, `${context} try 1 ${fmt(CRUMBS_12.start.values)}`);
  await swapRunSkip(crumbsPage, CRUMBS_12.goal.swap, `${context} try 2 ${fmt(CRUMBS_12.goal.values)}`);
  await swapRunSkip(crumbsPage, CRUMBS_12.highFromGoal.swap, `${context} try 3 ${fmt(CRUMBS_12.highFromGoal.values)}`);
  await crumbsPage.expectStatusNumber('Tries left', 0, `${context}: after 3 tries`);
};

const finishedShare = (number: number, streakLine: string) =>
  [header(number), `${CRUMBS_12.start.count}`, `${CRUMBS_12.goal.count} ⭐`, `${CRUMBS_12.highFromGoal.count} ⭐`, streakLine, 'structs.sh/crumbs'].join('\n');

test.describe('crumbs game streaks and history', () => {
  test('a history saved under the old daily.history key is ignored, and crumbs.history is read', async ({
    crumbsPage,
    crumbsTemplate,
    crumbsHistory,
  }) => {
    await crumbsHistory.serveOnly(DAY_21);
    await crumbsPage.open();
    const saved = [
      {
        crumb: DAY_20,
        tries: [
          { values: CRUMBS_12.start.values, score: CRUMBS_12.start.count },
          { values: CRUMBS_12.goal.values, score: CRUMBS_12.goal.count },
          { values: CRUMBS_12.highFromGoal.values, score: CRUMBS_12.highFromGoal.count },
        ],
        completed: true,
      },
      { crumb: DAY_21, tries: [{ values: CRUMBS_12.goal.values, score: CRUMBS_12.goal.count }], completed: false },
    ];
    const what = `${DAY_20.date} finished with 3 tries and ${DAY_21.date} (today) with 1 try ${fmt(CRUMBS_12.goal.values)}`;

    await crumbsHistory.writeSavedDays('daily.history', saved);
    const oldCtx = `${CRUMBS_12.name} dated ${DAY_21.date}, localStorage['daily.history'] holding ${what}, after reload`;
    await crumbsHistory.reload(oldCtx);
    await crumbsPage.expectStatusNumber('Tries left', 3, `${oldCtx}: the old key is not migrated, so no try should carry over`);
    await crumbsHistory.expectStreak(null, `${oldCtx}: the old key is not migrated, so no streak should carry over`);
    expect(
      await crumbsPage.values(),
      `${oldCtx}: Crumb array should show the served start ${fmt(CRUMBS_12.start.values)}, not the old saved try`,
    ).toEqual([...CRUMBS_12.start.values]);

    await crumbsHistory.writeSavedDays(HISTORY_STORAGE_KEY, saved);
    const newCtx = `${CRUMBS_12.name} dated ${DAY_21.date}, localStorage['${HISTORY_STORAGE_KEY}'] holding ${what}, after reload`;
    await crumbsHistory.reload(newCtx);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${newCtx}: today's saved try should be restored`);
    await crumbsTemplate.expectTryChips([`${CRUMBS_12.goal.count} ⭐`], newCtx);
    await crumbsHistory.expectStreak(1, `${newCtx}: yesterday finished, so the streak should be 1 day`);
  });

  test('a finished crumb survives a refresh and keeps its saved inputs in versioned localStorage', async ({ crumbsPage, crumbsTemplate, crumbsHistory }) => {
    await crumbsHistory.serveOnly(DAY_21);
    await crumbsPage.open();
    const ctx = `${CRUMBS_12.name} dated ${DAY_21.date}`;
    await crumbsHistory.expectStreak(null, `${ctx} before any try, with no finished days`);

    const try1 = `${ctx} try 1 ${fmt(CRUMBS_12.goal.values)} (score ${CRUMBS_12.goal.count})`;
    await swapRunSkip(crumbsPage, CRUMBS_12.goal.swap, try1);
    await crumbsHistory.reload(`${try1} then reload`);
    const midCtx = `${try1}, after reloading /crumbs`;
    await crumbsPage.expectStatusNumber('Tries left', 2, `${midCtx}: the saved try should still count`);
    await crumbsTemplate.expectTryChips([`${CRUMBS_12.goal.count} ⭐`], midCtx);
    await crumbsPage.expectStatusNumber('Score', CRUMBS_12.goal.count, `${midCtx}: Score should show the saved try`);
    await crumbsTemplate.expectGoalReached(true, midCtx);
    expect(await crumbsPage.values(), `${midCtx}: Crumb array should show the saved try's arrangement ${fmt(CRUMBS_12.goal.values)}`).toEqual([...CRUMBS_12.goal.values]);
    expect(await crumbsPage.canRun(), `${midCtx}: Run should stay enabled with 2 tries left`).toBe(true);
    expect(await crumbsPage.canShare(), `${midCtx}: Share should not be offered with 2 tries left`).toBe(false);
    await crumbsHistory.expectStreak(null, `${midCtx} (today is not finished and yesterday was not played)`);

    await swapRunSkip(crumbsPage, CRUMBS_12.lowFromGoal.swap, `${ctx} try 2 ${fmt(CRUMBS_12.lowFromGoal.values)}`);
    await swapRunSkip(crumbsPage, CRUMBS_12.thirdFromLow.swap, `${ctx} try 3 ${fmt(CRUMBS_12.thirdFromLow.values)}`);
    const chips = [`${CRUMBS_12.goal.count} ⭐`, `${CRUMBS_12.lowFromGoal.count}`, `${CRUMBS_12.thirdFromLow.count}`];
    const endCtx = `${ctx} after tries ${JSON.stringify(chips)}`;
    await crumbsPage.expectStatusNumber('Tries left', 0, `${endCtx}: Tries left`);
    await crumbsPage.expectStatusNumber('Score', CRUMBS_12.goal.count, `${endCtx}: Score should be the highest try`);
    await crumbsTemplate.expectGoalReached(true, endCtx);
    await crumbsHistory.expectStreak(1, `${endCtx}: finishing today's crumb should start a streak`);

    const { raw, parsed } = await crumbsHistory.savedHistory();
    expect(parsed?.version, `${endCtx}: localStorage['crumbs.history'] should be saved with version 1, got ${raw}`).toBe(1);
    const days = Object.values(parsed?.results ?? {}).filter((result) => result.date === DAY_21.date);
    expect(days, `${endCtx}: localStorage history should hold one result dated ${DAY_21.date}, got ${raw}`).toHaveLength(1);
    expect(days[0]?.completed, `${endCtx}: the saved ${DAY_21.date} result should be completed, got ${raw}`).toBe(true);
    expect(
      days[0]?.tries?.map((saved) => saved.input),
      `${endCtx}: each saved try should keep its arrangement input, got ${raw}`,
    ).toEqual([CRUMBS_12.goal.values, CRUMBS_12.lowFromGoal.values, CRUMBS_12.thirdFromLow.values].map((values) => ({ kind: 'arrangement', arrangement: [...values] })));
    expect(
      days[0]?.tries?.map((saved) => saved.score),
      `${endCtx}: each saved try should keep its score, got ${raw}`,
    ).toEqual([CRUMBS_12.goal.count, CRUMBS_12.lowFromGoal.count, CRUMBS_12.thirdFromLow.count]);

    await crumbsHistory.reload(`${endCtx} then reload`);
    const afterCtx = `${endCtx}, after reloading /crumbs`;
    await crumbsPage.expectStatusNumber('Tries left', 0, `${afterCtx}: the finished crumb should come back finished`);
    await crumbsTemplate.expectTryChips(chips, afterCtx);
    await crumbsPage.expectStatusNumber('Score', CRUMBS_12.goal.count, `${afterCtx}: Score should be the highest saved try`);
    await crumbsTemplate.expectGoalReached(true, afterCtx);
    expect(await crumbsPage.canRun(), `${afterCtx}: Run should be disabled with no tries left`).toBe(false);
    expect(await crumbsPage.canShare(), `${afterCtx}: Share should be enabled for the finished crumb`).toBe(true);
    expect(await crumbsPage.values(), `${afterCtx}: Crumb array should show the last try's arrangement ${fmt(CRUMBS_12.thirdFromLow.values)}`).toEqual([...CRUMBS_12.thirdFromLow.values]);
    await crumbsHistory.expectArrayFrozen(CRUMBS_12.crumb.values.length, afterCtx);
    await crumbsHistory.expectStreak(1, afterCtx);

    const want = [header(12), ...chips, 'Streak: 1 day 🔥', 'structs.sh/crumbs'].join('\n');
    const shared = (await crumbsPage.shareText()).trim();
    expect(shared, `${afterCtx}: Share text should be ${JSON.stringify(want)}, got ${JSON.stringify(shared)}`).toBe(want);
  });

  test('playing on consecutive days builds a streak, and missing a day resets it', async ({ crumbsPage, crumbsHistory }) => {
    await crumbsHistory.serveOnly(DAY_21);
    await crumbsPage.open();
    await finishDay(crumbsPage, `${DAY_21.date} (#12)`);
    await crumbsHistory.expectStreak(1, `${DAY_21.date} (#12) finished`);

    await crumbsHistory.serveOnly(DAY_22);
    await crumbsHistory.reload(`opening ${DAY_22.date} (#13)`);
    const day22 = `${DAY_22.date} (#13), the day after finishing ${DAY_21.date}`;
    await crumbsPage.expectStatusNumber('Tries left', 3, `${day22}: a new day's crumb should start with 3 tries`);
    await crumbsHistory.expectStreak(1, `${day22}, before playing: yesterday's streak should still show`);
    await finishDay(crumbsPage, day22);
    await crumbsHistory.expectStreak(2, `${day22}, after finishing: two days in a row`);
    const share22 = (await crumbsPage.shareText()).trim();
    const want22 = finishedShare(13, 'Streak: 2 days 🔥');
    expect(share22, `${day22}: Share text should be ${JSON.stringify(want22)}, got ${JSON.stringify(share22)}`).toBe(want22);

    await crumbsHistory.serveOnly(DAY_24);
    await crumbsHistory.reload(`opening ${DAY_24.date} (#15)`);
    const day24 = `${DAY_24.date} (#15), after skipping 2026-12-23`;
    await crumbsPage.expectStatusNumber('Tries left', 3, `${day24}: a new day's crumb should start with 3 tries`);
    await crumbsHistory.expectStreak(null, `${day24}, before playing: missing 2026-12-23 should reset the streak`);
    await finishDay(crumbsPage, day24);
    await crumbsHistory.expectStreak(1, `${day24}, after finishing: the streak should restart at 1`);
    const share24 = (await crumbsPage.shareText()).trim();
    const want24 = finishedShare(15, 'Streak: 1 day 🔥');
    expect(share24, `${day24}: Share text should be ${JSON.stringify(want24)}, got ${JSON.stringify(share24)}`).toBe(want24);
  });

  test("when the server can't be reached, the page says so and Try again recovers", async ({ crumbsPage, crumbsHistory }) => {
    await crumbsHistory.abort();
    await crumbsHistory.goto();
    await crumbsHistory.expectUnreachable('GET /api/crumbs failed at the network layer');

    await crumbsHistory.serveOnly(DAY_21);
    await crumbsHistory.tryAgain('Try again after the network failure, with the server back');
    const ctx = `Try again after the network failure, serving ${CRUMBS_12.name}`;
    await crumbsHistory.expectNoLoadError(ctx);
    expect(await crumbsPage.values(), `${ctx}: Crumb array should show ${fmt(CRUMBS_12.start.values)}`).toEqual([...CRUMBS_12.start.values]);
    expect(await crumbsPage.goal(ctx), `${ctx}: Goal should be ${CRUMBS_12.crumb.goal}`).toBe(CRUMBS_12.crumb.goal);

    await crumbsHistory.failWith(503);
    await crumbsHistory.goto();
    await crumbsHistory.expectUnreachable('GET /api/crumbs answered 503 Service Unavailable');
    await crumbsHistory.serveOnly(DAY_21);
    await crumbsHistory.tryAgain('Try again after 503, with the server back');
    await crumbsHistory.expectNoLoadError(`Try again after 503, serving ${CRUMBS_12.name}`);
  });

  test("when today's crumb isn't ready, the page says so and Try again loads it", async ({ crumbsPage, crumbsHistory }) => {
    await crumbsHistory.failWith(404);
    await crumbsHistory.goto();
    await crumbsHistory.expectNotReady('GET /api/crumbs answered 404 Not Found');

    await crumbsHistory.serveOnly(DAY_21);
    await crumbsHistory.tryAgain('Try again after 404, with the crumb now scheduled');
    const ctx = `Try again after 404, serving ${CRUMBS_12.name}`;
    await crumbsHistory.expectNoLoadError(ctx);
    expect(await crumbsPage.values(), `${ctx}: Crumb array should show ${fmt(CRUMBS_12.start.values)}`).toEqual([...CRUMBS_12.start.values]);
  });

  test('a stale tab reconciles with another tab instead of counting rejected tries', async ({ crumbsPage, crumbsTemplate, crumbsHistory }) => {
    await crumbsHistory.serveOnly(DAY_21);
    await crumbsPage.open();

    // Another tab saves its first try before this tab presses Run. The seed writes from this same page, so no
    // storage event reaches it: this tab is stale and still shows 3 tries left when it presses Run.
    await crumbsHistory.seedSavedTry(DAY_21, CRUMBS_12.goal.values, CRUMBS_12.goal.count);
    await crumbsPage.run();
    await crumbsPage.skip('stale tab try 1, run after missing another tab’s save of goal');

    const syncedCtx = 'stale tab after reconciling with another tab’s first try';
    await crumbsPage.expectStatusNumber('Tries left', 2, `${syncedCtx}: should reflect the saved try`);
    await crumbsTemplate.expectTryChips([`${CRUMBS_12.goal.count} ⭐`], syncedCtx);
    await crumbsHistory.expectSyncedNotice(syncedCtx);

    await swapRunSkip(crumbsPage, CRUMBS_12.goal.swap, `${syncedCtx} try 2`);
    await swapRunSkip(crumbsPage, CRUMBS_12.highFromGoal.swap, `${syncedCtx} try 3`);
    const endCtx = `${syncedCtx}, after finishing remaining 2 tries`;
    const chips = [`${CRUMBS_12.goal.count} ⭐`, `${CRUMBS_12.goal.count} ⭐`, `${CRUMBS_12.highFromGoal.count} ⭐`];
    await crumbsPage.expectStatusNumber('Tries left', 0, `${endCtx}: Tries left`);
    await crumbsTemplate.expectTryChips(chips, endCtx);

    await crumbsHistory.reload(`${endCtx} then reload`);
    await crumbsTemplate.expectTryChips(chips, `${endCtx}, after reload: tries must survive`);
    expect(await crumbsPage.canShare(), `${endCtx}, after reload: Share should stay enabled`).toBe(true);
  });

  test('another day saving in another tab does not erase an unsaved in-memory try after a quota error', async ({ context, crumbsPage, crumbsTemplate, crumbsHistory }) => {
    await crumbsHistory.serveOnly(DAY_21);
    await crumbsPage.open();
    await swapRunSkip(crumbsPage, null, `${DAY_21.date} try 1`);
    await swapRunSkip(crumbsPage, CRUMBS_12.goal.swap, `${DAY_21.date} try 2`);

    await crumbsHistory.failStorageWrites();
    await swapRunSkip(crumbsPage, CRUMBS_12.highFromGoal.swap, `${DAY_21.date} try 3 with quota full`);
    const chips = [`${CRUMBS_12.start.count}`, `${CRUMBS_12.goal.count} ⭐`, `${CRUMBS_12.highFromGoal.count} ⭐`];
    const failedCtx = `${DAY_21.date} after 3rd try failed to save`;
    await crumbsHistory.expectSaveFailedAlert(failedCtx);
    await crumbsHistory.expectStreak(null, `${failedCtx}: streak must not increase for an unsaved 3rd try`);
    await crumbsTemplate.expectTryChips(chips, failedCtx);

    const secondPage = await context.newPage();
    try {
      await secondPage.route('**/api/crumbs', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DAY_20) }),
      );
      const secondCrumbs = new CrumbsPage(secondPage);
      await secondCrumbs.open();
      await finishDay(secondCrumbs, `${DAY_20.date} in second tab`);

      const afterCtx = `${DAY_21.date} tab after another tab finished ${DAY_20.date}`;
      await crumbsHistory.expectStreak(1, `${afterCtx}: storage event should deliver yesterday's streak`);
      await crumbsPage.expectStatusNumber('Tries left', 0, `${afterCtx}: in-memory finished state must stay`);
      await crumbsTemplate.expectTryChips(chips, afterCtx);
      expect(await crumbsPage.canShare(), `${afterCtx}: Share must stay enabled`).toBe(true);
    } finally {
      await secondPage.close();
    }
  });

  test('a deferred same-day prefix sync keeps an unsaved third try and clears the alert once saved', async ({ context, crumbsPage, crumbsTemplate, crumbsHistory }) => {
    await crumbsHistory.serveOnly(DAY_21);
    await crumbsPage.open();
    await swapRunSkip(crumbsPage, null, `${DAY_21.date} try 1`);

    await crumbsHistory.failStorageWrites();
    await swapRunSkip(crumbsPage, CRUMBS_12.goal.swap, `${DAY_21.date} try 2 with quota full`);
    await crumbsHistory.expectSaveFailedAlert('after try 2 failed to save');

    await crumbsPage.swap(CRUMBS_12.highFromGoal.swap[0], CRUMBS_12.highFromGoal.swap[1]);
    await crumbsPage.run();

    const secondPage = await context.newPage();
    try {
      await secondPage.route('**/api/crumbs', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DAY_21) }),
      );
      const secondCrumbs = new CrumbsPage(secondPage);
      await secondCrumbs.open();
      await swapRunSkip(secondCrumbs, CRUMBS_12.goal.swap, `${DAY_21.date} second tab saves try 2 while first tab runs try 3`);

      await crumbsPage.skip(`${DAY_21.date} try 3 finishing with quota full after second tab saved try 2`);
      const chips = [`${CRUMBS_12.start.count}`, `${CRUMBS_12.goal.count} ⭐`, `${CRUMBS_12.highFromGoal.count} ⭐`];
      const deferredCtx = `${DAY_21.date} tab after deferred prefix sync`;
      await crumbsPage.expectStatusNumber('Tries left', 0, `${deferredCtx}: third try must not be discarded`);
      await crumbsTemplate.expectTryChips(chips, deferredCtx);
      await crumbsHistory.expectSaveFailedAlert(`${deferredCtx}: third try is still unsaved`);
      expect(await crumbsPage.canShare(), `${deferredCtx}: Share must stay enabled`).toBe(true);

      await swapRunSkip(secondCrumbs, CRUMBS_12.highFromGoal.swap, `${DAY_21.date} second tab saves matching try 3`);
      const clearedCtx = `${DAY_21.date} tab after second tab persisted matching try 3`;
      await crumbsHistory.expectNoSaveFailedAlert(clearedCtx);
      await crumbsHistory.expectStreak(1, `${clearedCtx}: streak should reflect completed day`);
      await crumbsTemplate.expectTryChips(chips, clearedCtx);
    } finally {
      await secondPage.close();
    }
  });
});
