import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import { HISTORY_STORAGE_KEY, type DatedCrumb } from '../support/crumbs-history';
import { CrumbsReadouts } from '../support/crumbs-readouts';
import { CrumbsTab, expectRecorded, openTab, withoutBroadcastChannel } from '../support/crumbs-tabs';

/**
 * B66: when another tab uses the last try and this tab hears of it from `localStorage` alone (no
 * BroadcastChannel), this tab shows the final try's run ended on the stage, as reloading a finished game does.
 * Before the fix it drew the final arrangement's starting values with no run, so the counters, and on a phone the
 * strip above the array, read 0 instead of the last try's score.
 *
 * Both tabs are pages of one Playwright browser context, so they share localStorage as real tabs do.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const DATE = '2026-12-21';
const QUICKSORT_DAY: DatedCrumb = { ...CRUMBS_12.crumb, date: DATE };

test.describe('crumbs: a game another tab finished, seen from storage on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the strip shows the last try\'s score, not 0, and Replay plays the final try again (B66)', async ({ page }) => {
    const { goal, lowFromGoal, thirdFromLow } = CRUMBS_12;
    const ctx = `${CRUMBS_12.name} dated ${DATE} at 390x844 touch, BroadcastChannel unavailable, tab A plays all 3 tries (${goal.count}, ${lowFromGoal.count}, then ${fmt(thirdFromLow.values)} for ${thirdFromLow.count}) with Skip`;
    await withoutBroadcastChannel(page.context());
    const a = new CrumbsTab(page, 'tab A');
    await a.crumbs.serve(QUICKSORT_DAY);
    await a.open(ctx);
    const b = await openTab(page.context(), QUICKSORT_DAY, 'tab B', ctx);
    const strip = new CrumbsReadouts(b.page);
    await b.history.expectNoBroadcastChannel(`${ctx} (tab B)`);
    const before = await strip.readPhoneStrip(`${ctx}, tab B before any try`);
    expect({ shown: before.shown, count: before.count, left: before.left }, `${ctx}: test setup: tab B's phone strip should start at 0 with 3 tries left`).toEqual({
      shown: true,
      count: '0',
      left: '3 left',
    });

    for (const [i, { swap }] of [goal, lowFromGoal, thirdFromLow].entries()) {
      await a.crumbs.swap(swap[0], swap[1]);
      await a.crumbs.run();
      await a.crumbs.skip(`${ctx}, try ${i + 1}`);
    }
    const doneCtx = `${ctx}, after tab A finished try 3`;
    await expectRecorded(b, DATE, 3, doneCtx);
    await b.crumbs.expectStatusNumber('Tries left', 0, `${doneCtx}: test setup: tab B should end from storage`);

    await expect
      .poll(
        async () => {
          const { shown, count } = await strip.readPhoneStrip(`${doneCtx} (tab B)`);
          return { shown, count };
        },
        { message: `${doneCtx}: tab B's phone strip should show the final try's ${thirdFromLow.count}, as after a reload, not 0 (B66)` },
      )
      .toEqual({ shown: true, count: String(thirdFromLow.count) });
    await b.crumbs.expectStatusNumber('Comparisons', thirdFromLow.count, `${doneCtx}: tab B's Comparisons should show the final try's ${thirdFromLow.count}, not 0 (B66)`);
    await expect
      .poll(
        async () => {
          const play = await b.crumbs.transport.playButton();
          const progress = await b.crumbs.roundedProgress(doneCtx);
          return `${play?.name ?? 'none'}(${play?.enabled ? 'enabled' : 'disabled'}) at Animation progress ${progress}`;
        },
        { message: `${doneCtx}: tab B should show the final try's run ended: Replay enabled at Animation progress 100 (B66)` },
      )
      .toBe('Replay(enabled) at Animation progress 100');

    const replayCtx = `${doneCtx}, then Replay in tab B`;
    const historyWrites = await b.history.watchHistoryWrites();
    await b.crumbs.transport.replay();
    await expect
      .poll(() => b.crumbs.transport.playButton(), {
        message: `${replayCtx}: Replay should start playing the final try (Pause enabled)`,
      })
      .toEqual({ name: 'Pause', enabled: true });
    const startProgress = await b.crumbs.roundedProgress(replayCtx);
    expect(startProgress, `${replayCtx}: Replay should restart below Animation progress 100`).toBeLessThan(100);
    await expect
      .poll(() => b.crumbs.roundedProgress(replayCtx), {
        message: `${replayCtx}: Replay should advance Animation progress past ${startProgress} rather than stay paused`,
      })
      .toBeGreaterThan(startProgress);
    await b.crumbs.transport.skipToEnd(`${replayCtx} (tab B)`);
    await b.crumbs.expectStatusNumber('Comparisons', thirdFromLow.count, `${replayCtx}, then Skip to the end: tab B's Comparisons should end at the final try's ${thirdFromLow.count} again`);
    await expect
      .poll(async () => (await strip.readPhoneStrip(`${replayCtx} (tab B)`)).count, {
        message: `${replayCtx}, then Skip to the end: tab B's phone strip should show ${thirdFromLow.count} again`,
      })
      .toBe(String(thirdFromLow.count));
    expect(await historyWrites(), `${replayCtx}: replaying a synced final try must not write crumbs.history to localStorage`).toBe(0);
  });
});

test.describe('crumbs: storage-restored final try leaves an earlier shared run (B66)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('after sharing try 1 over BroadcastChannel, syncing try 3 from storage drops try 1\'s key', async ({ page }) => {
    const { goal, lowFromGoal, thirdFromLow } = CRUMBS_12;
    const ctx = `${CRUMBS_12.name} dated ${DATE}, tab A and tab B share try 1 (${goal.count}), then tab B learns tries 2 and 3 (${lowFromGoal.count}, ${thirdFromLow.count}) from storage`;
    const a = new CrumbsTab(page, 'tab A');
    await a.crumbs.serve(QUICKSORT_DAY);
    await a.open(ctx);
    const b = await openTab(page.context(), QUICKSORT_DAY, 'tab B', ctx);

    await a.crumbs.swap(goal.swap[0], goal.swap[1]);
    await a.crumbs.run();
    await a.crumbs.skip(`${ctx}, try 1`);
    await b.crumbs.expectStatusNumber('Comparisons', goal.count, `${ctx}: setup: tab B should have followed try 1 (${goal.count})`);

    // Writing from tab A leaves tab A on try 1 while firing a real `storage` event in tab B.
    await a.history.writeSavedDays(HISTORY_STORAGE_KEY, [
      {
        crumb: QUICKSORT_DAY,
        tries: [
          { values: goal.values, score: goal.count },
          { values: lowFromGoal.values, score: lowFromGoal.count },
          { values: thirdFromLow.values, score: thirdFromLow.count },
        ],
        completed: true,
      },
    ]);
    await b.crumbs.expectStatusNumber('Comparisons', thirdFromLow.count, `${ctx}: tab B should show try 3's ${thirdFromLow.count}`);

    // Tab A is still on try 1: rewinding tab A must not rewind tab B's restored try 3 to 0.
    await a.crumbs.transport.rewind();
    await a.crumbs.expectStatusNumber('Comparisons', 0, `${ctx}: setup: tab A rewound try 1 to 0`);
    await expect
      .poll(() => b.crumbs.roundedProgress(`${ctx}, after tab A rewound try 1`), {
        message: `${ctx}: rewinding try 1 in tab A must not move tab B's storage-restored try 3 off 100`,
      })
      .toBe(100);
    await b.crumbs.expectStatusNumber('Comparisons', thirdFromLow.count, `${ctx}: rewinding try 1 in tab A must leave tab B's Comparisons at ${thirdFromLow.count}`);

    // Replaying try 3 in tab B must not broadcast under try 1's key and start tab A playing.
    await b.crumbs.transport.replay();
    await expect
      .poll(() => b.crumbs.transport.playButton(), { message: `${ctx}: Replay in tab B should start playing try 3` })
      .toEqual({ name: 'Pause', enabled: true });
    await b.crumbs.transport.skipToEnd(`${ctx}, after Replay in tab B`);
    expect(await a.crumbs.roundedProgress(`${ctx}, after tab B replayed try 3`), `${ctx}: replaying try 3 in tab B must not move tab A off rewound progress 0`).toBe(0);
    await a.crumbs.expectStatusNumber('Comparisons', 0, `${ctx}: replaying try 3 in tab B must leave tab A at 0 comparisons`);
  });
});
