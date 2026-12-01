import { test, expect } from '../support/test';
import { BUBBLE_21, INSERTION_22 } from '../support/crumbs-sorting-fixtures';

/** Checkpoint 2 step 2a-1: the bubble-exact-passes and insertion-beats-merge templates. Fixtures are worked in crumbs-sorting-fixtures.ts. */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

test.describe('crumbs bubble: exactly k passes', () => {
  const { crumb, start, solved, mostPasses } = BUBBLE_21;

  test('loads and plays, counting passes and swaps', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const ctx = `${BUBBLE_21.name} start ${fmt(start.values)}`;
    await crumbsTemplate.expectRules([/exactly 4 passes/i, /swaps/i], ctx);
    await crumbsPage.expectStatusNumber('Goal', crumb.goal, `${ctx}: Goal should show the served goal (${crumb.goal} swaps)`);
    await crumbsPage.expectStatusNumber('Target passes', crumb.targetPasses, `${ctx}: Target passes should show targetPasses ${crumb.targetPasses}`);
    expect(await crumbsPage.values(), `${ctx}: Crumb array should show the served values`).toEqual([...crumb.values]);
    expect(await crumbsPage.fixedIndices(), `${ctx}: fixed slots ${fmt(crumb.fixed)} should be disabled`).toEqual([...crumb.fixed]);
    await crumbsPage.expectStatusNumber('Passes', 0, `${ctx}: Passes should start at 0 before Run`);
    await crumbsPage.expectStatusNumber('Swaps', 0, `${ctx}: Swaps should start at 0 before Run`);

    await crumbsPage.run();
    await crumbsTemplate.expectCountersAnimate([{ name: 'Passes', final: start.passes }, { name: 'Swaps', final: start.swaps }], ctx);
    await crumbsPage.skip(ctx);
    await crumbsPage.expectStatusNumber('Passes', start.passes, `${ctx}: after Skip, Passes should be ${start.passes} (4 passes with swaps, then a pass with none)`);
    await crumbsPage.expectStatusNumber('Swaps', start.swaps, `${ctx}: after Skip, Swaps should be ${start.swaps} (6 + 4 + 3 + 1 + 0)`);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${ctx}: Tries left should be 2 after try 1`);

    await crumbsPage.transport.rewind();
    await crumbsPage.expectStatusNumber('Passes', 0, `${ctx}: Back to the start should reset Passes to 0`);
    await crumbsPage.expectStatusNumber('Swaps', 0, `${ctx}: Back to the start should reset Swaps to 0`);
    await crumbsPage.transport.skipToEnd(ctx);
    await crumbsPage.expectStatusNumber('Swaps', start.swaps, `${ctx}: Skip to the end should bring Swaps back to ${start.swaps}`);
    await crumbsPage.expectNoBestShown(ctx);
  });

  test('a try that misses the target passes is unsolved, and a solved try outranks it', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const try1 = `${BUBBLE_21.name} try 1 ${fmt(start.values)} (${start.passes} passes, ${start.swaps} swaps: unsolved)`;
    await crumbsTemplate.expectRules([/exactly 4 passes/i], try1);
    await crumbsPage.run();
    await crumbsPage.skip(try1);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${try1}: Tries left should be 2`);
    await crumbsTemplate.expectTryResult([start.passes, crumb.targetPasses], [/pass/i], try1);
    await crumbsPage.expectStatusNumber('Swaps', start.swaps, `${try1}: an unsolved try should still show its ${start.swaps} swaps`);
    await crumbsTemplate.expectNoScore(try1);
    await crumbsTemplate.expectGoalReached(false, `${try1}: ${start.swaps} swaps beat the goal of ${crumb.goal}, but the try took ${start.passes} passes, not ${crumb.targetPasses}`);
    await crumbsTemplate.expectTryChips(['✗'], try1);

    const try2 = `${BUBBLE_21.name} try 2 ${fmt(solved.values)} (${solved.passes} passes, ${solved.swaps} swaps: solved at goal ${crumb.goal})`;
    await crumbsTemplate.arrange(crumbsPage, solved.values, try2);
    await crumbsPage.run();
    await crumbsPage.skip(try2);
    await crumbsPage.expectStatusNumber('Tries left', 1, `${try2}: Tries left should be 1`);
    await crumbsPage.expectStatusNumber('Passes', solved.passes, `${try2}: Passes should be ${solved.passes}`);
    await crumbsPage.expectStatusNumber('Score', solved.swaps, `${try2}: a solved try scores its swaps (${solved.swaps})`);
    await crumbsTemplate.expectGoalReached(true, `${try2}: solved with ${solved.swaps} swaps >= goal ${crumb.goal}`);
    await crumbsTemplate.expectTryChips(['✗', `${solved.swaps} ⭐`], try2);

    const try3 = `${BUBBLE_21.name} try 3 ${fmt(mostPasses.values)} (${mostPasses.passes} passes = n - 1, ${mostPasses.swaps} swaps: unsolved)`;
    await crumbsTemplate.arrange(crumbsPage, mostPasses.values, try3);
    await crumbsPage.run();
    await crumbsPage.skip(try3);
    await crumbsPage.expectStatusNumber('Tries left', 0, `${try3}: Tries left should be 0`);
    await crumbsPage.expectStatusNumber(
      'Passes',
      mostPasses.passes,
      `${try3}: Passes should be ${mostPasses.passes} (n - 1, every pass swapping); bubble.ts's 8th outer iteration makes no comparisons and is not a pass, so 8 is wrong`,
    );
    await crumbsPage.expectStatusNumber('Swaps', mostPasses.swaps, `${try3}: Swaps should be ${mostPasses.swaps} (7 + 4 + 2 + 2 + 1 + 1 + 1)`);
    await crumbsTemplate.expectTryResult([mostPasses.passes, crumb.targetPasses], [/pass/i], `${try3}: Try result still describes this final try`);

    const end = `${BUBBLE_21.name} after tries [✗ ${start.swaps} swaps, ${solved.swaps} solved, ✗ ${mostPasses.swaps} swaps]`;
    await crumbsPage.expectStatusNumber('Score', solved.swaps, `${end}: the only solved try (${solved.swaps}) must outrank unsolved tries with more swaps (${start.swaps}, ${mostPasses.swaps})`);
    await crumbsTemplate.expectGoalReached(true, `${end}: once the crumb ends, Goal reached reports the best solved try, which meets the goal`);
    await crumbsTemplate.expectTryChips(['✗', `${solved.swaps} ⭐`, '✗'], end);
    expect(await crumbsPage.canShare(), `${end}: Share should be offered once the crumb ends`).toBe(true);
    const expected = [`Structs CRUMBS #21 · Bubble sort · Goal ${crumb.goal}`, '✗', `${solved.swaps} ⭐`, '✗', 'structs.sh/crumbs'].join('\n');
    expect((await crumbsPage.shareText()).trim(), `${end}: Share text should mark unsolved tries ✗`).toBe(expected);
  });
});

test.describe('crumbs insertion beats merge', () => {
  const { crumb, start, tie, solved } = INSERTION_22;
  const stages = ['Insertion sort', 'Merge sort'];
  const sorted = [...start.values].sort((a, b) => a - b);
  const counters = [
    { name: 'Insertion comparisons', final: start.insertion },
    { name: 'Merge comparisons', final: start.merge },
  ];

  test('loads and plays both sorts side by side on one Playback toolbar', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const ctx = `${INSERTION_22.name} start ${fmt(start.values)}`;
    await crumbsTemplate.expectRules([/insertion sort/i, /merge sort/i], ctx);
    await crumbsPage.expectStatusNumber('Goal', crumb.goal, `${ctx}: Goal should show the served goal ${crumb.goal}`);
    expect(await crumbsPage.fixedIndices(), `${ctx}: fixed slots ${fmt(crumb.fixed)} should be disabled`).toEqual([...crumb.fixed]);
    await crumbsPage.expectStatusNumber('Out-of-order pairs', start.pairs, `${ctx}: Out-of-order pairs should count the current arrangement's inversions`);
    await crumbsTemplate.expectStagesSideBySide('Insertion sort', 'Merge sort', ctx);
    await crumbsTemplate.expectOnePlaybackToolbar(ctx);

    for (const stage of stages) await crumbsTemplate.stages.expectValues(stage, start.values, `${ctx}: before Run the "${stage}" stage should draw the arrangement`);

    await crumbsPage.run();
    await crumbsTemplate.expectCountersAnimate(counters, ctx);
    await crumbsPage.skip(ctx);
    await crumbsPage.expectStatusNumber('Insertion comparisons', start.insertion, `${ctx}: Skip should finish insertion sort at ${start.insertion} comparisons (1+1+3+2+5+3+5)`);
    await crumbsPage.expectStatusNumber('Merge comparisons', start.merge, `${ctx}: Skip should finish merge sort at ${start.merge} comparisons (1+1+3+1+1+3+7)`);
    for (const stage of stages) await crumbsTemplate.stages.expectValues(stage, sorted, `${ctx}: after Skip the "${stage}" stage should draw the sorted values`);

    await crumbsPage.transport.rewind();
    await crumbsPage.expectStatusNumber('Insertion comparisons', 0, `${ctx}: Back to the start on the shared toolbar should reset Insertion comparisons to 0`);
    await crumbsPage.expectStatusNumber('Merge comparisons', 0, `${ctx}: Back to the start on the shared toolbar should reset Merge comparisons to 0`);
    for (const stage of stages) await crumbsTemplate.stages.expectValues(stage, start.values, `${ctx}: Back to the start should redraw the arrangement in the "${stage}" stage`);
    await crumbsTemplate.stages.stepUntilEveryStageChanges(stages, counters, ctx);
    await crumbsPage.transport.skipToEnd(ctx);
    await crumbsPage.expectStatusNumber('Insertion comparisons', start.insertion, `${ctx}: Skip to the end should finish insertion sort at ${start.insertion}`);
    await crumbsPage.expectStatusNumber('Merge comparisons', start.merge, `${ctx}: Skip to the end should finish merge sort at ${start.merge}`);
    for (const stage of stages) await crumbsTemplate.stages.expectValues(stage, sorted, `${ctx}: Skip to the end should draw the sorted values in the "${stage}" stage`);
    await crumbsTemplate.stages.expectReplayRedrawsEveryStage(stages, ctx);
    await crumbsPage.transport.skipToEnd(`${ctx} after Replay`);
    for (const stage of stages) await crumbsTemplate.stages.expectValues(stage, sorted, `${ctx}: after Replay, Skip to the end should draw the sorted values in the "${stage}" stage`);
  });

  test('an unsolved try is marked, and a solved try scores its out-of-order pairs', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const try1 = `${INSERTION_22.name} try 1 ${fmt(tie.values)} (insertion ${tie.insertion} = merge ${tie.merge}: unsolved tie)`;
    await crumbsTemplate.expectRules([/insertion sort/i, /merge sort/i], try1);
    await crumbsTemplate.arrange(crumbsPage, tie.values, try1);
    await crumbsPage.expectStatusNumber('Out-of-order pairs', tie.pairs, `${try1}: Out-of-order pairs should follow the swaps to ${tie.pairs}`);
    await crumbsPage.run();
    await crumbsPage.skip(try1);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${try1}: Tries left should be 2`);
    await crumbsTemplate.expectTryResult([tie.insertion], [/insertion/i, /merge/i], try1);
    await crumbsTemplate.expectNoScore(try1);
    await crumbsTemplate.expectGoalReached(false, `${try1}: a tie is unsolved even with ${tie.pairs} out-of-order pairs >= goal ${crumb.goal}`);
    await crumbsTemplate.expectTryChips(['✗'], try1);

    const try2 = `${INSERTION_22.name} try 2 ${fmt(solved.values)} (insertion ${solved.insertion} < merge ${solved.merge}: solved)`;
    await crumbsTemplate.arrange(crumbsPage, solved.values, try2);
    await crumbsPage.run();
    await crumbsPage.skip(try2);
    await crumbsPage.expectStatusNumber('Insertion comparisons', solved.insertion, `${try2}: Insertion comparisons should be ${solved.insertion}`);
    await crumbsPage.expectStatusNumber('Merge comparisons', solved.merge, `${try2}: Merge comparisons should be ${solved.merge}`);
    await crumbsPage.expectStatusNumber('Score', solved.pairs, `${try2}: a solved try scores its out-of-order pairs (${solved.pairs}), not either comparison count`);
    await crumbsTemplate.expectGoalReached(true, `${try2}: solved with ${solved.pairs} out-of-order pairs >= goal ${crumb.goal}`);
    await crumbsTemplate.expectTryChips(['✗', `${solved.pairs} ⭐`], try2);
    expect(await crumbsPage.values(), `${try2}: Crumb array should stay as the player left it`).toEqual([...solved.values]);
    await crumbsPage.expectNoBestShown(try2);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('the two sorts stack on a phone and share one Playback toolbar', async ({ crumbsPage, crumbsTemplate }) => {
      await crumbsPage.serve(crumb);
      await crumbsPage.open();

      const ctx = `${INSERTION_22.name} start ${fmt(start.values)} at 390x844 touch`;
      await crumbsTemplate.expectRules([/insertion sort/i, /merge sort/i], ctx);
      await crumbsTemplate.expectStagesStacked('Insertion sort', 'Merge sort', ctx);
      await crumbsTemplate.expectOnePlaybackToolbar(ctx);
      expect(await crumbsPage.fixedIndices(), `${ctx}: fixed slots ${fmt(crumb.fixed)} should be disabled`).toEqual([...crumb.fixed]);
      await crumbsPage.expectAllSlotsInViewport(ctx, crumb.values.length);
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      await crumbsPage.expectStatusNumber('Insertion comparisons', start.insertion, `${ctx}: Skip should finish insertion sort at ${start.insertion}`);
      await crumbsPage.expectStatusNumber('Merge comparisons', start.merge, `${ctx}: Skip should finish merge sort at ${start.merge}`);
    });
  });
});
