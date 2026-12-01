import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { CrumbResponse } from '../support/crumbs-fixtures';
import type { DatedCrumb } from '../support/crumbs-history';
import type { CrumbsPage } from '../support/crumbs-page';
import type { CrumbsStageView } from '../support/crumbs-stage-view';
import { contentDifferences, viewInFreshPage, type Theme } from '../support/crumbs-stage-view';
import { FORCED_24, UPSET_25 } from '../support/crumbs-tree-fixtures';

/**
 * Switching light/dark mode with the header's theme toggle redraws every stage in the new theme at once,
 * keeping what it shows (the same step of the same run). Found by the 3e exploratory run: after a finished
 * forced-order day on a phone, switching dark to light left the drawing area dark navy until the next Run.
 *
 * The expected look in each theme is read from a fresh page loaded in that theme (a new browser context
 * with that system colour scheme) and played to the same point: the stage's background colour and the
 * fill and stroke of every visible shape drawn in it must match.
 *
 * The viewport is 1440 wide because the playback's "Step N of M" readout only shows on screens wider than 1360.
 */

const WIDE = { width: 1440, height: 900 };
const QUICKSORT_DAY: DatedCrumb = { ...CRUMBS_12.crumb, date: '2026-12-21' };

type Play = (crumbs: CrumbsPage, context: string) => Promise<void>;

const other = (theme: Theme): Theme => (theme === 'light' ? 'dark' : 'light');

const runAndSkip: Play = async (crumbs, context) => {
  await crumbs.run();
  await crumbs.skip(context);
};

/** Back to the start of the first try, then 12 Next steps: partway through the first partition, with bars highlighted. */
const pausedMidRun: Play = async (crumbs, context) => {
  await runAndSkip(crumbs, context);
  await crumbs.transport.rewind();
  const { steps, atEnd } = await crumbs.stepToEnd(12, () => {}, `${context} stepping from the start`);
  expect(atEnd, `${context}: 12 Next steps from the start should still be mid-run (took ${steps} steps)`).toBe(false);
};

/** Tries 34 (2<->7), 25 (0<->2) and 31 (0<->7), so the day is finished and the stage shows the third run's end. */
const finishedDay: Play = async (crumbs, context) => {
  for (const { swap } of [CRUMBS_12.goal, CRUMBS_12.lowFromGoal, CRUMBS_12.thirdFromLow]) {
    await crumbs.swap(swap[0], swap[1]);
    await runAndSkip(crumbs, context);
  }
  await crumbs.expectStatusNumber('Tries left', 0, `${context}: the day should be finished after 3 tries`);
};

interface Scenario {
  template: string;
  crumb: CrumbResponse;
  point: string;
  play: Play;
  starts: Theme[];
}

const scenarios: Scenario[] = [
  { template: `quicksort bars, ${CRUMBS_12.name}`, crumb: CRUMBS_12.crumb, point: 'before any run', play: async () => {}, starts: ['light', 'dark'] },
  { template: `quicksort bars, ${CRUMBS_12.name}`, crumb: CRUMBS_12.crumb, point: 'after a run (Run, then Skip)', play: runAndSkip, starts: ['light', 'dark'] },
  { template: `quicksort bars, ${CRUMBS_12.name}`, crumb: CRUMBS_12.crumb, point: 'paused mid-run (12 steps in)', play: pausedMidRun, starts: ['light'] },
  { template: `quicksort bars, ${CRUMBS_12.name}`, crumb: CRUMBS_12.crumb, point: 'on a finished day (3 tries)', play: finishedDay, starts: ['dark'] },
  { template: `one BST, ${FORCED_24.name}`, crumb: FORCED_24.crumb, point: 'before any run', play: async () => {}, starts: ['light', 'dark'] },
  { template: `one BST, ${FORCED_24.name}`, crumb: FORCED_24.crumb, point: 'after a run (Run, then Skip)', play: runAndSkip, starts: ['light', 'dark'] },
  { template: `BST and AVL tree stages, ${UPSET_25.name}`, crumb: UPSET_25.crumb, point: 'before any run', play: async () => {}, starts: ['light', 'dark'] },
  { template: `BST and AVL tree stages, ${UPSET_25.name}`, crumb: UPSET_25.crumb, point: 'after a run (Run, then Skip)', play: runAndSkip, starts: ['light', 'dark'] },
];

test.describe('crumbs game theme switching', () => {
  for (const { template, crumb, point, play, starts } of scenarios) {
    for (const start of starts) {
      const end = other(start);

      test.describe(`${template}, loaded in ${start}`, () => {
        test.use({ colorScheme: start, viewport: WIDE });

        test(`switching ${start} to ${end} and back ${point} redraws the stage in each theme at the same step`, async ({ browser, crumbsPage, crumbsStage }) => {
          const ctx = `${template}, loaded in ${start}, ${point}`;
          const fresh = {
            [start]: await viewInFreshPage(browser, start, crumb, (crumbs) => play(crumbs, `${ctx} (fresh ${start} reference)`), ctx),
            [end]: await viewInFreshPage(browser, end, crumb, (crumbs) => play(crumbs, `${ctx} (fresh ${end} reference)`), ctx),
          } as Record<Theme, Awaited<ReturnType<typeof viewInFreshPage>>>;
          expect(
            fresh[start].looks,
            `${ctx}: a fresh ${start} page and a fresh ${end} page should draw the stage differently, or this test checks nothing`,
          ).not.toEqual(fresh[end].looks);

          await crumbsPage.serve(crumb);
          await crumbsPage.open();
          await crumbsStage.expectTheme(start, ctx);
          await play(crumbsPage, ctx);
          const before = await crumbsStage.settledView(`${ctx}, before switching theme`);
          expect(
            before.looks,
            `${ctx}: before any switch, the stage should look like a fresh ${start} page at the same point (${before.step})`,
          ).toEqual(fresh[start].looks);

          for (const [from, to] of [[start, end], [end, start]] as const) {
            const switched = `${ctx}, after switching ${from} to ${to} at "${before.step}"`;
            await crumbsStage.switchTheme(to, switched);
            await crumbsStage.expectLooks(
              fresh[to].looks,
              `${switched}: every stage should redraw in ${to} at once, so its background and the fill and stroke of each drawn shape equal a fresh ${to} page at the same point. Still showing the ${from} look means the stage kept the old theme. The fresh ${from} look was ${JSON.stringify(fresh[from].looks)}`,
            );
            const after = await crumbsStage.settledView(switched);
            expect(after.step, `${switched}: switching theme must keep the playback where it was`).toBe(before.step);
            expect(
              contentDifferences(before.contents, after.contents),
              `${switched}: switching theme must keep what each stage shows (each drawn number and where it is), only recoloured`,
            ).toEqual([]);
          }
        });
      });
    }
  }

  /**
   * Switching theme while the first try is still being played for the first time (not yet scored).
   * The try is the served arrangement [8, 1, 6, 3, 2, 7, 4, 5], 30 comparisons, played at 5× so it ends in about 12 s.
   */
  test.describe(`quicksort bars, ${CRUMBS_12.name}, switching theme during the first try`, () => {
    test.use({ colorScheme: 'light', viewport: WIDE });

    type MidTry = { name: string; finalTheme: Theme; act: (crumbs: CrumbsPage, stage: CrumbsStageView, context: string) => Promise<void> };
    const midTry: MidTry[] = [
      {
        name: 'while it plays',
        finalTheme: 'dark',
        act: async (_crumbs, stage, context) => stage.switchTheme('dark', context),
      },
      {
        name: 'while it is paused, then resuming',
        finalTheme: 'dark',
        act: async (crumbs, stage, context) => {
          await crumbs.transport.pause();
          await stage.expectPlaybackButton('Play', true, `${context}: after Pause, the play button should offer Play`);
          const step = await stage.stepText(`${context}, paused`);
          await stage.switchTheme('dark', `${context}, paused at "${step}"`);
          await stage.expectStepText(step, `${context}: switching theme while paused must keep the playback at "${step}"`);
          await stage.expectPlaybackButton('Play', true, `${context}: switching theme while paused must leave the try paused (Play offered)`);
          await crumbs.transport.play();
        },
      },
      {
        name: 'twice in a row while it plays',
        finalTheme: 'light',
        act: async (_crumbs, stage, context) => {
          await stage.switchTheme('dark', `${context}, first switch`);
          await stage.switchTheme('light', `${context}, second switch`);
        },
      },
    ];

    for (const { name, finalTheme, act } of midTry) {
      test(`switching theme ${name} records exactly one try, with its count, drawn in the new theme`, async ({ browser, crumbsPage, crumbsHistory, crumbsStage, crumbsTemplate }) => {
        const { start } = CRUMBS_12;
        const ctx = `${CRUMBS_12.name} try 1 [${start.values.join(', ')}] (${start.count} comparisons), switching theme ${name}`;
        const fresh = await viewInFreshPage(browser, finalTheme, QUICKSORT_DAY, (crumbs) => runAndSkip(crumbs, `${ctx} (fresh ${finalTheme} reference)`), ctx);

        await crumbsHistory.serveOnly(QUICKSORT_DAY);
        await crumbsPage.open();
        await crumbsStage.expectTheme('light', ctx);
        await crumbsPage.expectStatusNumber('Tries left', 3, `${ctx}: before Run`);
        await crumbsPage.transport.setSpeed(5);
        await crumbsPage.run();
        await crumbsStage.expectPlaybackButton('Pause', true, `${ctx}: right after Run the try should be playing (Pause offered)`);
        await act(crumbsPage, crumbsStage, ctx);
        expect(
          await crumbsPage.roundedProgress(ctx),
          `${ctx}: the theme switch should have happened mid-try (Animation progress below 100), or this test checks nothing`,
        ).toBeLessThan(100);

        await crumbsPage.waitForRunToFinish();
        const done = `${ctx}, after the try played to its end`;
        await crumbsPage.expectStatusNumber('Tries left', 2, `${done}: switching theme mid-try must not use a second try or lose the first, so Tries left goes 3 -> 2`);
        await crumbsTemplate.expectTryChips([`${start.count}`], done);
        const { raw, parsed } = await crumbsHistory.savedHistory();
        expect(
          parsed?.results?.[QUICKSORT_DAY.date]?.tries?.map((saved) => saved.score),
          `${done}: localStorage history should hold exactly one try for ${QUICKSORT_DAY.date}, scored ${start.count}, got ${raw}`,
        ).toEqual([start.count]);
        await crumbsPage.expectStatusNumber('Comparisons', start.count, `${done}: Comparisons should show the try's ${start.count}`);
        await crumbsPage.expectStatusNumber('Score', start.count, `${done}: Score should show the try's ${start.count}`);
        await expect.poll(() => crumbsPage.canRun(), { message: `${done}: Run should be enabled again for try 2` }).toBe(true);
        await crumbsStage.expectTheme(finalTheme, done);
        await crumbsStage.expectLooks(
          fresh.looks,
          `${done}: the stage should be drawn in ${finalTheme}, like a fresh ${finalTheme} page at the end of the same run`,
        );
      });
    }

    for (const key of ['Enter', 'Space'] as const) {
      test(`pressing ${key} on the theme toggle while the try plays keeps keyboard focus on the toggle`, async ({ crumbsPage, crumbsStage }) => {
        const ctx = `${CRUMBS_12.name} try 1, pressing ${key} on the focused "Dark mode" toggle while the try plays`;
        await crumbsPage.serve(CRUMBS_12.crumb);
        await crumbsPage.open();
        await crumbsPage.run();
        await crumbsStage.expectPlaybackButton('Pause', true, `${ctx}: right after Run the try should be playing (Pause offered)`);
        const [{ background }] = await crumbsStage.looks();
        await crumbsStage.pressThemeToggle('dark', key, ctx);
        await crumbsStage.expectStageBackgroundChanged(background, `${ctx}: the stage should redraw in dark`);
        await crumbsStage.expectThemeToggleFocused(
          `${ctx}: after the stage redraws, keyboard focus should stay on the "Dark mode" toggle where the player put it, not move to Skip or anywhere else`,
        );
        const progress = await crumbsPage.progress(ctx);
        expect(progress, `${ctx}: the switch should happen mid-try (Animation progress below 100)`).toBeLessThan(100);
        await expect
          .poll(() => crumbsPage.progress(ctx), { message: `${ctx}: the try should keep playing after the switch (Animation progress above ${progress})` })
          .toBeGreaterThan(progress);
        await crumbsStage.expectThemeToggleFocused(`${ctx}: as the try keeps playing, keyboard focus should still be on the "Dark mode" toggle`);
      });
    }
  });
});
