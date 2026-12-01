import { test, expect } from '../support/test';
import { FORCED_24 } from '../support/crumbs-tree-fixtures';

/** Checkpoint 2 step 2a-2: the bst-forced-order template. The fixture is worked in crumbs-tree-fixtures.ts. */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

test.describe('crumbs forced order', () => {
  const { crumb, start, solved, longRun, ascending } = FORCED_24;

  test('shows the target tree, then loads and plays', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const ctx = `${FORCED_24.name} insert order ${fmt(start.values)}, target preorder ${fmt(crumb.targetTree)}`;
    await crumbsTemplate.expectRules([/target tree/i], ctx);
    await crumbsTemplate.expectTargetTree(crumb.targetTree, ctx);
    await crumbsPage.expectStatusNumber('Goal', crumb.goal, `${ctx}: Goal should show the served goal ${crumb.goal}`);
    expect(await crumbsPage.values(), `${ctx}: Crumb array should show the served insert order`).toEqual([...crumb.values]);
    expect(await crumbsPage.fixedIndices(), `${ctx}: the crumb has no fixed field, so no slot should be disabled`).toEqual([]);
    await crumbsPage.expectStatusNumber('Increasing run', start.run, `${ctx}: Increasing run should show the current order's longest increasing run (4, 7, 8, 10)`);

    await crumbsPage.run();
    await crumbsPage.expectVisualiserInViewport(`${ctx} after clicking Run`);
    await crumbsPage.skip(ctx);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${ctx}: Tries left should be 2 after try 1`);
    await crumbsTemplate.expectTargetTree(crumb.targetTree, `${ctx} after try 1`);
    await crumbsPage.transport.rewind();
    await crumbsPage.transport.skipToEnd(ctx);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${ctx}: rewinding and replaying to the end must not use a try`);
  });

  test('a non-matching order is unsolved, and a matching order scores its longest increasing run', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const try1 = `${FORCED_24.name} try 1 ${fmt(start.values)} (root 3, not the target: unsolved)`;
    await crumbsPage.run();
    await crumbsPage.skip(try1);
    await crumbsTemplate.expectTryResult([], [/target/i], try1);
    await crumbsTemplate.expectNoScore(try1);
    await crumbsTemplate.expectGoalReached(false, `${try1}: the tree does not match the target`);
    await crumbsTemplate.expectTryChips(['✗'], try1);

    const try2 = `${FORCED_24.name} try 2 ${fmt(solved.values)} (rebuilds the target, run ${solved.run})`;
    await crumbsTemplate.arrange(crumbsPage, solved.values, try2);
    await crumbsPage.expectStatusNumber('Increasing run', solved.run, `${try2}: Increasing run should follow the swaps to ${solved.run} (1, 2, 4, 7, 8, 10)`);
    await crumbsPage.run();
    await crumbsPage.skip(try2);
    await crumbsPage.expectStatusNumber('Score', solved.run, `${try2}: a matching order scores its longest increasing run (${solved.run})`);
    await crumbsTemplate.expectGoalReached(true, `${try2}: solved with run ${solved.run} >= goal ${crumb.goal}`);
    await crumbsTemplate.expectTryChips(['✗', `${solved.run} ⭐`], try2);

    const try3 = `${FORCED_24.name} try 3 ${fmt(longRun.values)} (5 lands right of 4: unsolved, run ${longRun.run})`;
    await crumbsTemplate.arrange(crumbsPage, longRun.values, try3);
    await crumbsPage.run();
    await crumbsPage.skip(try3);
    await crumbsTemplate.expectTryResult([], [/target/i], try3);
    expect(await crumbsPage.values(), `${try3}: Crumb array should stay as the player left it`).toEqual([...longRun.values]);

    const end = `${FORCED_24.name} after tries [✗, ${solved.run} solved, ✗ with run ${longRun.run}]`;
    await crumbsPage.expectStatusNumber('Tries left', 0, `${end}: Tries left should be 0`);
    await crumbsPage.expectStatusNumber('Score', solved.run, `${end}: the solved run ${solved.run} must outrank the unsolved try's longer run ${longRun.run}`);
    await crumbsTemplate.expectGoalReached(true, `${end}: the winning try is solved and meets the goal`);
    await crumbsTemplate.expectTryChips(['✗', `${solved.run} ⭐`, '✗'], end);
  });

  test('three unsolved tries end the crumb with no score', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const orders = [start.values, longRun.values, ascending.values];
    for (const [i, order] of orders.entries()) {
      const ctx = `${FORCED_24.name} try ${i + 1} ${fmt(order)} (not the target)`;
      await crumbsTemplate.arrange(crumbsPage, order, ctx);
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      await crumbsPage.expectStatusNumber('Tries left', 2 - i, `${ctx}: Tries left should be ${2 - i}`);
    }

    const end = `${FORCED_24.name} after three unsolved tries (runs ${start.run}, ${longRun.run}, ${ascending.run})`;
    await crumbsTemplate.expectNoScore(end);
    await crumbsTemplate.expectGoalReached(false, `${end}: no try was solved`);
    await crumbsTemplate.expectTryChips(['✗', '✗', '✗'], end);
    expect(await crumbsPage.canRun(), `${end}: Run should be disabled or hidden once the crumb ends`).toBe(false);
    expect(await crumbsPage.canShare(), `${end}: Share should be offered once the crumb ends`).toBe(true);
    const expected = [`Structs CRUMBS #24 · Forced order · Goal ${crumb.goal}`, '✗', '✗', '✗', 'structs.sh/crumbs'].join('\n');
    expect((await crumbsPage.shareText()).trim(), `${end}: Share text should list three unsolved tries as ✗`).toBe(expected);
  });
});
