import { test, expect } from '../support/test';
import { CRUMBS_7, CRUMBS_12 } from '../support/crumbs-fixtures';

// Running a try: playback, stepping, scoring, tries and the share text.
// Rules, swapping, keyboard and layout checks are in crumbs.spec.ts.

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

test.describe('crumbs game', () => {
  test('Run animates the sort, and the counter goes up with each comparison', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const ctx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    const sorted = [...CRUMBS_12.start.values].sort((a, b) => a - b);
    await crumbsPage.expectPlayDisabledBeforeRun(ctx);
    expect(await crumbsPage.transport.speed(), `${ctx}: default playback speed on /crumbs should be 1×`).toBe(1);
    const initialCounter = await crumbsPage.counter(ctx);
    expect(
      initialCounter,
      `${ctx} step 0 (counter ${initialCounter} -> expected 0): Comparisons counter should start at 0 before Run`,
    ).toBe(0);

    await crumbsPage.run();
    // Checked before Pause, because clicking Pause would itself scroll the page.
    await crumbsPage.expectVisualiserInViewport(`${ctx} after clicking Run`);
    await expect
      .poll(() => crumbsPage.counter(ctx), {
        intervals: [50],
        message: `${ctx} step 0 (before stepping, started at ${initialCounter}): Run should animate by itself and raise Comparisons counter above 0 without pressing Next step`,
      })
      .toBeGreaterThan(0);

    const runEnabledWhileAnimating = await crumbsPage.canRun();
    await crumbsPage.transport.pause();
    const midProgress = await crumbsPage.roundedProgress();
    const midCounter = await crumbsPage.counter(ctx);
    expect(
      midProgress,
      `${ctx}: after Run and Pause, rounded Animation progress should be below 100 before the run finishes`,
    ).toBeLessThan(100);
    expect(
      runEnabledWhileAnimating,
      `${ctx}: while Run is animating (checked before Pause at rounded progress ${midProgress}%, comparisons ${midCounter}/${CRUMBS_12.start.count}), Run button should be disabled`,
    ).toBe(false);

    await crumbsPage.transport.rewind();
    await crumbsPage.transport.setSpeed(5);
    await expect
      .poll(() => crumbsPage.counter(ctx), {
        intervals: [50],
        message: `${ctx} step 0 (after Pause and Back to the start): Comparisons counter should reset to 0`,
      })
      .toBe(0);
    await expect
      .poll(() => crumbsPage.drawnValues(), {
        intervals: [50],
        message: `${ctx}: after rewinding to the start, #visualiser-canvas should draw the served arrangement ${fmt(CRUMBS_12.start.values)}`,
      })
      .toEqual([...CRUMBS_12.start.values]);

    const startKey = fmt(CRUMBS_12.start.values);
    const sortedKey = fmt(sorted);
    let sawIntermediateArrangement = false;
    const maxSteps = 250;
    const result = await crumbsPage.stepToEnd(
      maxSteps,
      async ({ step, before, after, progress }) => {
        const delta = after - before;
        expect(
          delta,
          `${ctx} step ${step}: Comparisons counter went from ${before} to ${after} (delta ${delta}); must never go down`,
        ).toBeGreaterThanOrEqual(0);
        expect(
          delta,
          `${ctx} step ${step}: Comparisons counter went from ${before} to ${after} (delta ${delta}); must go up by at most 1 per step`,
        ).toBeLessThanOrEqual(1);

        const drawn = await crumbsPage.drawnValues();
        const drawnKey = fmt(drawn);
        const isPermutation = fmt([...drawn].sort((a, b) => a - b)) === sortedKey;
        sawIntermediateArrangement ||=
          progress < 100 && isPermutation && drawnKey !== startKey && drawnKey !== sortedKey;
      },
      ctx,
    );

    expect(
      result.atEnd,
      `${ctx} step ${result.steps}: timeline did not reach the end within ${maxSteps} Next step clicks (counter went from 0 to ${result.counter})`,
    ).toBe(true);
    expect(
      sawIntermediateArrangement,
      `${ctx} (${result.steps} steps): #visualiser-canvas drawing never showed an intermediate permutation between the endpoints (${startKey} and ${sortedKey}); expected at least one intermediate arrangement`,
    ).toBe(true);
    expect(
      result.counter,
      `${ctx} step ${result.steps}: Comparisons counter at end of timeline went from 0 to ${result.counter}, expected hand-worked count ${CRUMBS_12.start.count}`,
    ).toBe(CRUMBS_12.start.count);
    await expect
      .poll(() => crumbsPage.drawnValues(), {
        intervals: [50],
        message: `${ctx}: at the end of the timeline, #visualiser-canvas should draw the sorted array ${fmt(sorted)}`,
      })
      .toEqual(sorted);
  });

  test('the final count matches the score shown, and both match the hand-worked count', { tag: '@cross-browser' }, async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_7.crumb);
    await crumbsPage.open();

    await crumbsPage.transport.setSpeed(5);
    await crumbsPage.run();
    await crumbsPage.waitForRunToFinish();

    const ctx = `${CRUMBS_7.name} ${fmt(CRUMBS_7.start.values)}`;
    const finalCount = await crumbsPage.counter(ctx);
    expect(finalCount, `${ctx}: final Comparisons counter should match hand-worked count ${CRUMBS_7.start.count}`).toBe(CRUMBS_7.start.count);
    await crumbsPage.expectStatusNumber(
      'Score',
      finalCount,
      `${ctx}: Score status should match final Comparisons counter (${finalCount}) and hand-worked count ${CRUMBS_7.start.count}`,
    );
  });

  test('Skip jumps straight to the final count', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const ctx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    await crumbsPage.run();
    await crumbsPage.transport.pause();

    const pausedCounter = await crumbsPage.counter(ctx);
    expect(await crumbsPage.roundedProgress(), `${ctx}: after Run and Pause, rounded Animation progress should be below 100 before Play`).toBeLessThan(100);
    expect(pausedCounter, `${ctx}: after Run and Pause, Comparisons counter should be below ${CRUMBS_12.start.count} before Play`).toBeLessThan(CRUMBS_12.start.count);

    await crumbsPage.transport.play();
    await expect
      .poll(() => crumbsPage.counter(ctx), {
        intervals: [50],
        message: `${ctx}: after Pause, pressing Play should resume playback and raise Comparisons counter above ${pausedCounter} without Next step`,
      })
      .toBeGreaterThan(pausedCounter);
    await crumbsPage.transport.pause();

    expect(await crumbsPage.roundedProgress(), `${ctx}: after Play and Pause, rounded Animation progress should remain below 100 before Skip`).toBeLessThan(100);
    expect(await crumbsPage.counter(ctx), `${ctx}: after Play and Pause, Comparisons counter should remain below ${CRUMBS_12.start.count} before Skip`).toBeLessThan(CRUMBS_12.start.count);

    await crumbsPage.skip(ctx);

    expect(await crumbsPage.counter(ctx), `${ctx}: Skip while paused should jump Comparisons counter to ${CRUMBS_12.start.count}`).toBe(CRUMBS_12.start.count);
    await crumbsPage.expectStatusNumber('Score', CRUMBS_12.start.count, `${ctx}: Skip while paused should show final Score ${CRUMBS_12.start.count}`);
  });

  test('stepping back lowers the counter', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const ctx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    await crumbsPage.run();
    await crumbsPage.skip(ctx);

    const atEnd = await crumbsPage.counter(ctx);
    expect(atEnd, `${ctx}: setup after Skip should show Comparisons counter ${CRUMBS_12.start.count}`).toBe(CRUMBS_12.start.count);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${ctx}: Tries left should be 2 after try 1 finishes`);

    const stepped = await crumbsPage.stepBackUntilCounterDrops(atEnd, ctx);
    expect(stepped.progress, `${ctx}: Previous step (${stepped.steps} click(s)) should move rounded Animation progress below 100`).toBeLessThan(100);
    expect(stepped.counter, `${ctx}: Previous step (${stepped.steps} click(s)) from ${atEnd} should lower Comparisons counter below ${atEnd}`).toBeLessThan(atEnd);
    expect(stepped.counter, `${ctx}: Comparisons counter after stepping back should stay >= 0`).toBeGreaterThanOrEqual(0);

    await crumbsPage.transport.skipToEnd(ctx);
    await crumbsPage.transport.replay();
    let afterReplay = 100;
    await expect
      .poll(
        async () => {
          afterReplay = await crumbsPage.roundedProgress();
          return afterReplay;
        },
        {
          intervals: [25],
          message: `${ctx}: pressing Replay after a completed run should restart playback so rounded Animation progress drops below 100`,
        },
      )
      .toBeLessThan(100);
    await expect
      .poll(() => crumbsPage.roundedProgress(), {
        intervals: [50],
        message: `${ctx}: after Replay restarts playback at rounded Animation progress ${afterReplay}%, rounded Animation progress should rise above ${afterReplay}`,
      })
      .toBeGreaterThan(afterReplay);
    await crumbsPage.transport.skipToEnd(ctx);
    await crumbsPage.expectStatusNumber(
      'Tries left',
      2,
      `${ctx}: a replayed run that finishes must not use a try (Tries left should stay 2)`,
    );

    const speeds = await crumbsPage.transport.speeds();
    expect(
      speeds,
      `${ctx}: Speed combobox should offer 0.25× through 5× (got [${speeds.join(', ')}])`,
    ).toEqual([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4, 5]);
    await crumbsPage.transport.setSpeed(5);
    expect(await crumbsPage.transport.speed(), `${ctx}: selecting 5× in the Speed combobox should stick (expected 5)`).toBe(5);
  });

  test('reaching the goal is announced, and the next try is still offered', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const ctx = `${CRUMBS_12.name} try 1 ${fmt(CRUMBS_12.goal.values)} (score ${CRUMBS_12.goal.count} = goal ${CRUMBS_12.crumb.goal})`;
    await crumbsPage.swap(CRUMBS_12.goal.swap[0], CRUMBS_12.goal.swap[1]);
    await crumbsPage.run();
    await crumbsPage.skip(ctx);

    await crumbsPage.expectStatusNumber(
      'Score',
      CRUMBS_12.goal.count,
      `${ctx}: Score should be ${CRUMBS_12.goal.count}`,
    );
    expect(await crumbsPage.goalReached(), `${ctx}: "Goal reached" status should be visible when score ${CRUMBS_12.goal.count} >= goal ${CRUMBS_12.crumb.goal}`).toBe(true);
    await crumbsPage.expectStatusNumber(
      'Tries left',
      2,
      `${ctx}: 2 tries should remain after reaching the goal on try 1`,
    );
    expect(await crumbsPage.canRun(), `${ctx}: Run button should stay enabled for the next try after reaching the goal`).toBe(true);
    expect(await crumbsPage.canShare(), `${ctx}: Share should not be offered while tries remain`).toBe(false);
    expect(await crumbsPage.values(), `${ctx}: Crumb array should stay as the player left it`).toEqual([...CRUMBS_12.goal.values]);
    await crumbsPage.expectNoBestShown(ctx);
  });

  test('beating the goal still offers the next try and never reveals a best score', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const ctx = `${CRUMBS_12.name} try 1 ${fmt(CRUMBS_12.highFromStart.values)} (score ${CRUMBS_12.highFromStart.count} > goal ${CRUMBS_12.crumb.goal}; also the solver's best, which the page is never told)`;
    await crumbsPage.swap(CRUMBS_12.highFromStart.swap[0], CRUMBS_12.highFromStart.swap[1]);
    await crumbsPage.run();
    await crumbsPage.skip(ctx);

    await crumbsPage.expectStatusNumber(
      'Score',
      CRUMBS_12.highFromStart.count,
      `${ctx}: Score should be ${CRUMBS_12.highFromStart.count}`,
    );
    expect(await crumbsPage.goalReached(), `${ctx}: "Goal reached" status should be visible when score ${CRUMBS_12.highFromStart.count} >= goal ${CRUMBS_12.crumb.goal}`).toBe(true);
    await crumbsPage.expectStatusNumber(
      'Tries left',
      2,
      `${ctx}: beating the goal must not end the crumb early; Tries left should still be 2`,
    );
    expect(await crumbsPage.canRun(), `${ctx}: beating the goal must not end the crumb early; Run button should still be enabled`).toBe(true);
    expect(await crumbsPage.canShare(), `${ctx}: beating the goal must not end the crumb early; Share should not be offered while 2 tries remain`).toBe(false);
    await crumbsPage.expectNoBestShown(ctx);
  });

  test('after three tries, the crumb ends with the highest score', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const try1Ctx = `${CRUMBS_12.name} try 1 ${fmt(CRUMBS_12.goal.values)}`;
    const try2Ctx = `${CRUMBS_12.name} try 2 ${fmt(CRUMBS_12.lowFromGoal.values)}`;
    const try3Ctx = `${CRUMBS_12.name} try 3 ${fmt(CRUMBS_12.thirdFromLow.values)}`;
    const endCtx = `${CRUMBS_12.name} after tries [${CRUMBS_12.goal.count}, ${CRUMBS_12.lowFromGoal.count}, ${CRUMBS_12.thirdFromLow.count}]`;

    await crumbsPage.expectStatusNumber('Tries left', 3, `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}: new crumb should start with 3 tries left`);

    // Try 1: 34 (reaches goal; highest of the three tries)
    await crumbsPage.swap(CRUMBS_12.goal.swap[0], CRUMBS_12.goal.swap[1]);
    await crumbsPage.run();
    await crumbsPage.skip(try1Ctx);
    await crumbsPage.expectStatusNumber('Score', CRUMBS_12.goal.count, `${try1Ctx}: Score should be ${CRUMBS_12.goal.count}`);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${try1Ctx}: Tries left should be 2`);
    expect(await crumbsPage.values(), `${try1Ctx}: Crumb array should stay at ${fmt(CRUMBS_12.goal.values)}`).toEqual([...CRUMBS_12.goal.values]);

    // Try 2: 25 (lower than try 1; Score must show the last run while tries remain)
    await crumbsPage.swap(CRUMBS_12.lowFromGoal.swap[0], CRUMBS_12.lowFromGoal.swap[1]);
    await crumbsPage.run();
    await crumbsPage.skip(try2Ctx);
    await crumbsPage.expectStatusNumber(
      'Score',
      CRUMBS_12.lowFromGoal.count,
      `${try2Ctx}: while tries remain, Score must show the last run (${CRUMBS_12.lowFromGoal.count}), not the highest (${CRUMBS_12.goal.count})`,
    );
    await crumbsPage.expectStatusNumber('Tries left', 1, `${try2Ctx}: Tries left should be 1`);

    // Try 3: 31 (below goal and below try 1)
    await crumbsPage.swap(CRUMBS_12.thirdFromLow.swap[0], CRUMBS_12.thirdFromLow.swap[1]);
    await crumbsPage.run();
    await crumbsPage.skip(try3Ctx);

    expect(await crumbsPage.counter(try3Ctx), `${try3Ctx}: Comparisons counter should be ${CRUMBS_12.thirdFromLow.count}`).toBe(CRUMBS_12.thirdFromLow.count);
    await crumbsPage.expectStatusNumber('Tries left', 0, `${try3Ctx}: Tries left should be 0`);
    await crumbsPage.expectStatusNumber('Score', CRUMBS_12.goal.count, `${endCtx}: once the crumb ends, Score should be the highest try (${CRUMBS_12.goal.count}), not the last (${CRUMBS_12.thirdFromLow.count})`);
    expect(
      await crumbsPage.goalReached(),
      `${endCtx}: "Goal reached" should be visible at the end because the highest try ${CRUMBS_12.goal.count} >= goal ${CRUMBS_12.crumb.goal} (even though the last try ${CRUMBS_12.thirdFromLow.count} was below it)`,
    ).toBe(true);
    expect(await crumbsPage.canRun(), `${endCtx}: Run button should be disabled or hidden after the third try`).toBe(false);
    expect(await crumbsPage.canShare(), `${endCtx}: Share button should be visible and enabled once the crumb ends`).toBe(true);
    await crumbsPage.expectNoBestShown(endCtx);
  });

  test('the share text has one line per try with ⭐ marks, and does not include the arrangement', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    // Try 1: 30 (below goal), Try 2: 34 ⭐ (equals goal), Try 3: 36 ⭐ (beats goal)
    await crumbsPage.run();
    await crumbsPage.skip(`${CRUMBS_12.name} try 1 ${fmt(CRUMBS_12.start.values)}`);
    await crumbsPage.swap(CRUMBS_12.goal.swap[0], CRUMBS_12.goal.swap[1]);
    await crumbsPage.run();
    await crumbsPage.skip(`${CRUMBS_12.name} try 2 ${fmt(CRUMBS_12.goal.values)}`);
    await crumbsPage.swap(CRUMBS_12.highFromGoal.swap[0], CRUMBS_12.highFromGoal.swap[1]);
    await crumbsPage.run();
    await crumbsPage.skip(`${CRUMBS_12.name} try 3 ${fmt(CRUMBS_12.highFromGoal.values)}`);

    const expectedShare = [
      `Structs CRUMBS #12 · Quicksort · Goal ${CRUMBS_12.crumb.goal}`,
      `${CRUMBS_12.start.count}`,
      `${CRUMBS_12.goal.count} ⭐`,
      `${CRUMBS_12.highFromGoal.count} ⭐`,
      'structs.sh/crumbs',
    ].join('\n');

    const ctx = `${CRUMBS_12.name} tries [${CRUMBS_12.start.count}, ${CRUMBS_12.goal.count}, ${CRUMBS_12.highFromGoal.count}]`;
    const shared = (await crumbsPage.shareText()).trim();
    expect(
      shared,
      `${ctx}: Share text should be exactly ${JSON.stringify(expectedShare)} (header with goal, one bare score per try, " ⭐" at or above goal ${CRUMBS_12.crumb.goal}, no "/ best", no 🏆, no arrangement)`,
    ).toBe(expectedShare);
    for (const arrangement of [CRUMBS_12.start.values, CRUMBS_12.goal.values, CRUMBS_12.highFromGoal.values]) {
      expect(
        shared.includes(arrangement.join(', ')) || shared.includes(arrangement.join(',')) || shared.includes(arrangement.join(' ')),
        `${ctx}: Share text must not include the arrangement ${fmt(arrangement)}; got ${JSON.stringify(shared)}`,
      ).toBe(false);
    }
  });
});
