import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { CrumbsPage } from '../support/crumbs-page';

/**
 * Checkpoint 3 step 3c: the whole stack. The page, the real crumbs-server and Postgres seeded by
 * `crumbs_db::seed` (fixtures on 2026-04-04..06 and 2026-10-03..05, 2026-10-07; 2026-10-06 is
 * left unscheduled). Nothing is mocked: the day moves only through the server's test-only clock control.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

/** Keys the server must never send to the browser. */
const PRIVATE_KEYS = ['best', 'bestScore', 'best_score', 'bestSolution', 'best_solution', 'seed', 'botGoalRate', 'botBestRate'];

/** Runs the current arrangement and skips the animation, three times, which finishes the day. */
const runThreeTimes = async (crumbsPage: CrumbsPage, context: string) => {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await crumbsPage.run();
    await crumbsPage.skip(`${context} try ${attempt}`);
  }
  await crumbsPage.expectStatusNumber('Tries left', 0, `${context}: after 3 tries`);
};

/** Sydney midnight on both 2026 daylight saving days, with the template the seeder schedules on each side. */
const MIDNIGHTS = [
  { instant: '2026-10-03T13:59:59Z', date: '2026-10-03', template: 'quicksort-most-comparisons', rules: /pivot/i, why: '23:59:59 AEST' },
  { instant: '2026-10-03T14:00:00Z', date: '2026-10-04', template: 'bubble-exact-passes', rules: /bubble|passes/i, why: '00:00:00 AEST, the 23-hour spring-forward day' },
  { instant: '2026-10-04T12:59:59Z', date: '2026-10-04', template: 'bubble-exact-passes', rules: /bubble|passes/i, why: '23:59:59 AEDT, 23 hours later' },
  { instant: '2026-10-04T13:00:00Z', date: '2026-10-05', template: 'avl-most-rotations', rules: /rotations/i, why: '00:00:00 AEDT, 1 second later' },
  { instant: '2026-04-04T12:59:59Z', date: '2026-04-04', template: 'insertion-beats-merge', rules: /insertion sort/i, why: '23:59:59 AEDT' },
  { instant: '2026-04-04T13:00:00Z', date: '2026-04-05', template: 'upset-bst-beats-avl', rules: /\bBST\b/, why: '00:00:00 AEDT, the 25-hour fall-back day' },
  { instant: '2026-04-05T13:59:59Z', date: '2026-04-05', template: 'upset-bst-beats-avl', rules: /\bBST\b/, why: '23:59:59 AEST, 25 hours later' },
  { instant: '2026-04-05T14:00:00Z', date: '2026-04-06', template: 'linked-list-index-drift', rules: /target list/i, why: '00:00:00 AEST, 1 second later' },
] as const;

test.describe('crumbs game live stack', () => {
  test.describe.configure({ mode: 'serial' });

  test("today's crumb comes from the live server without leaking private fields and survives a refresh", async ({ crumbsStack, crumbsPage, crumbsHistory }) => {
    const clock = await crumbsStack.setClock('2026-10-03T13:59:59Z');
    expect(clock.sydneyDate, `PUT clock 2026-10-03T13:59:59Z (23:59:59 AEST): sydneyDate should be 2026-10-03, got ${JSON.stringify(clock)}`).toBe('2026-10-03');

    const reply = await crumbsStack.fetchCrumbsRaw();
    const call = `GET /api/crumbs at 2026-10-03T13:59:59Z, got ${reply.status} ${JSON.stringify(reply.body)}`;
    expect(reply.status, `${call}: should answer 200 with the seeded crumb`).toBe(200);
    expect(reply.cacheControl ?? '', `${call}: Cache-Control should contain no-store, got ${reply.cacheControl}`).toContain('no-store');
    expect(reply.body.date, `${call}: date should be the server's Sydney day 2026-10-03`).toBe('2026-10-03');
    expect(reply.body.template, `${call}: template should be the seeded quicksort-most-comparisons`).toBe('quicksort-most-comparisons');
    const leaked = PRIVATE_KEYS.filter((key) => key in reply.body);
    expect(leaked, `${call}: none of ${JSON.stringify(PRIVATE_KEYS)} may reach the browser`).toEqual([]);

    const ctx = `/crumbs on 2026-10-03 (${CRUMBS_12.name}, from the live server)`;
    await crumbsStack.openCrumbs(ctx);
    expect(await crumbsPage.values(), `${ctx}: Crumb array should show the seeded values ${fmt(CRUMBS_12.start.values)}`).toEqual([...CRUMBS_12.start.values]);
    expect(await crumbsPage.goal(ctx), `${ctx}: Goal should show the seeded goal ${CRUMBS_12.crumb.goal}`).toBe(CRUMBS_12.crumb.goal);

    await crumbsPage.run();
    await crumbsPage.skip(`${ctx} try 1 ${fmt(CRUMBS_12.start.values)}`);
    await crumbsPage.swap(...CRUMBS_12.goal.swap);
    await crumbsPage.run();
    await crumbsPage.skip(`${ctx} try 2 ${fmt(CRUMBS_12.goal.values)}`);
    await crumbsPage.swap(...CRUMBS_12.highFromGoal.swap);
    await crumbsPage.run();
    await crumbsPage.skip(`${ctx} try 3 ${fmt(CRUMBS_12.highFromGoal.values)}`);
    const end = `${ctx} after tries ${CRUMBS_12.start.count}, ${CRUMBS_12.goal.count}, ${CRUMBS_12.highFromGoal.count}`;
    await crumbsPage.expectStatusNumber('Tries left', 0, `${end}: Tries left`);
    await crumbsHistory.expectStreak(1, `${end}: finishing today's crumb should start a streak`);

    await crumbsStack.reloadCrumbs(`${end} then reload`);
    const after = `${end}, after reloading /crumbs`;
    await crumbsPage.expectStatusNumber('Tries left', 0, `${after}: the finished crumb should come back finished`);
    await crumbsPage.expectStatusNumber('Score', CRUMBS_12.highFromGoal.count, `${after}: Score should be the best saved try`);
    await crumbsHistory.expectStreak(1, after);
    expect(await crumbsPage.canShare(), `${after}: Share should be enabled for the finished crumb`).toBe(true);
  });

  test('the crumb changes at midnight in Sydney, including spring-forward (23h) and fall-back (25h) daylight saving days', async ({ crumbsStack }) => {
    for (const step of MIDNIGHTS) {
      const ctx = `server clock ${step.instant} (Sydney ${step.date} ${step.why})`;
      const clock = await crumbsStack.setClock(step.instant);
      expect(clock.sydneyDate, `${ctx}: PUT clock should report sydneyDate ${step.date}, got ${JSON.stringify(clock)}`).toBe(step.date);

      const reply = await crumbsStack.fetchCrumbsRaw();
      const call = `${ctx}: GET /api/crumbs answered ${reply.status} ${JSON.stringify(reply.body)}`;
      expect(reply.status, `${call}; expected 200`).toBe(200);
      expect(reply.body.date, `${call}; expected date ${step.date}`).toBe(step.date);
      expect(reply.body.template, `${call}; expected template ${step.template}`).toBe(step.template);

      await crumbsStack.openCrumbs(`${ctx}, ${step.template}`);
      await crumbsStack.expectRulesContain(step.rules, `${ctx}, ${step.template}`);
    }
  });

  test('consecutive server days build a streak, an unscheduled day shows not-ready, and skipping a day resets the streak', async ({ crumbsStack, crumbsPage, crumbsHistory }) => {
    const day3 = await crumbsStack.setClock('2026-10-03T01:00:00Z');
    expect(day3.sydneyDate, `PUT clock 2026-10-03T01:00:00Z: sydneyDate should be 2026-10-03, got ${JSON.stringify(day3)}`).toBe('2026-10-03');
    const ctx3 = '2026-10-03 (quicksort-most-comparisons)';
    await crumbsStack.openCrumbs(ctx3);
    await runThreeTimes(crumbsPage, ctx3);
    await crumbsHistory.expectStreak(1, `${ctx3} finished`);

    const day4 = await crumbsStack.setClock('2026-10-04T01:00:00Z');
    expect(day4.sydneyDate, `PUT clock 2026-10-04T01:00:00Z: sydneyDate should be 2026-10-04, got ${JSON.stringify(day4)}`).toBe('2026-10-04');
    const ctx4 = '2026-10-04 (bubble-exact-passes, the spring-forward day), the day after finishing 2026-10-03';
    await crumbsStack.reloadCrumbs(ctx4);
    await crumbsStack.expectRulesContain(/bubble|passes/i, ctx4);
    await crumbsHistory.expectStreak(1, `${ctx4}, before playing: yesterday's streak should still show`);
    await runThreeTimes(crumbsPage, ctx4);
    await crumbsHistory.expectStreak(2, `${ctx4}, after finishing: two server days in a row`);
    const shared = (await crumbsPage.shareText()).trim();
    expect(shared, `${ctx4}: Share text should include "Streak: 2 days 🔥", got ${JSON.stringify(shared)}`).toContain('Streak: 2 days 🔥');

    const day6 = await crumbsStack.setClock('2026-10-06T01:00:00Z');
    expect(day6.sydneyDate, `PUT clock 2026-10-06T01:00:00Z: sydneyDate should be 2026-10-06, got ${JSON.stringify(day6)}`).toBe('2026-10-06');
    await crumbsHistory.goto();
    await crumbsHistory.expectNotReady('2026-10-06 has no seeded crumb, so the live server answers GET /api/crumbs with 404');

    const day7 = await crumbsStack.setClock('2026-10-07T01:00:00Z');
    expect(day7.sydneyDate, `PUT clock 2026-10-07T01:00:00Z: sydneyDate should be 2026-10-07, got ${JSON.stringify(day7)}`).toBe('2026-10-07');
    const ctx7 = '2026-10-07 (bst-forced-order), after missing 2026-10-06';
    await crumbsStack.tryAgain(`${ctx7}: Try again on the not-ready page`);
    await crumbsStack.expectRulesContain(/target tree/i, ctx7);
    await crumbsHistory.expectStreak(null, `${ctx7}, before playing: missing 2026-10-06 should reset the streak`);
    await runThreeTimes(crumbsPage, ctx7);
    await crumbsHistory.expectStreak(1, `${ctx7}, after finishing: the streak should restart at 1`);
  });
});
