import { test, expect } from '../support/test';
import { DRIFT_26 } from '../support/crumbs-list-fixtures';

/** Checkpoint 2 step 2a-3: the linked-list-index-drift template. The fixture is worked in crumbs-list-fixtures.ts. */

test.describe('crumbs index drift', () => {
  const { crumb, unsolved, cheap, costly } = DRIFT_26;
  const lists = `start [${crumb.start.join(', ')}] -> target [${crumb.target.join(', ')}]`;

  test('loads and plays an operation list, counting operations, nodes walked and cost', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    const ctx = `${DRIFT_26.name} ${lists}, operations ${costly.listed.join(', ')}`;
    await crumbsTemplate.operations.open(ctx);

    await crumbsTemplate.expectRules([/target list/i], ctx);
    await crumbsPage.expectStatusNumber('Goal', crumb.goal, `${ctx}: Goal should show the served goal ${crumb.goal}`);
    expect(await crumbsTemplate.operations.listValues('Start list', ctx), `${ctx}: Start list should show the served start`).toEqual([...crumb.start]);
    expect(await crumbsTemplate.operations.listValues('Target list', ctx), `${ctx}: Target list should show the served target`).toEqual([...crumb.target]);
    expect(await crumbsPage.canRun(), `${ctx}: Run should be disabled while the Operation list is empty`).toBe(false);

    await crumbsTemplate.operations.build(costly.operations, costly.listed, ctx);
    for (const name of ['Operations', 'Nodes walked', 'Cost']) {
      await crumbsPage.expectStatusNumber(name, 0, `${ctx}: ${name} should start at 0 before Run`);
    }
    await crumbsPage.run();
    await crumbsTemplate.expectCountersAnimate(
      [
        { name: 'Operations', final: costly.count },
        { name: 'Nodes walked', final: costly.walked },
        { name: 'Cost', final: costly.cost },
      ],
      ctx,
    );
    await crumbsPage.skip(ctx);
    await crumbsPage.expectStatusNumber('Operations', costly.count, `${ctx}: Operations should be ${costly.count}`);
    await crumbsPage.expectStatusNumber('Nodes walked', costly.walked, `${ctx}: Nodes walked should be ${costly.walked} (delete(3) 4 + delete(0) 1 + insert(5, 2) 2 + insert(1, 3) 3)`);
    await crumbsPage.expectStatusNumber('Cost', costly.cost, `${ctx}: Cost should be operations + nodes walked = ${costly.count} + ${costly.walked} = ${costly.cost}`);
    await crumbsPage.expectStatusNumber('Score', costly.cost, `${ctx}: a solved try scores its cost (${costly.cost})`);
    await crumbsTemplate.expectGoalReached(false, `${ctx}: cost ${costly.cost} is above the goal of ${crumb.goal} (lower wins)`);
    await crumbsTemplate.expectTryChips([`${costly.cost}`], ctx);
    await crumbsTemplate.operations.expectListed(costly.listed, `${ctx}: after try 1 the Operation list should stay as the player left it`);

    await crumbsPage.transport.rewind();
    await crumbsPage.expectStatusNumber('Cost', 0, `${ctx}: Back to the start should reset Cost to 0`);
    await crumbsPage.transport.skipToEnd(ctx);
    await crumbsPage.expectStatusNumber('Cost', costly.cost, `${ctx}: Skip to the end should bring Cost back to ${costly.cost}`);
    await crumbsPage.expectNoBestShown(ctx);
  });

  test('the lowest solved cost wins, and an unsolved try never outranks a solved one', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsTemplate.operations.open(`${DRIFT_26.name} ${lists}`);

    const try1 = `${DRIFT_26.name} try 1 ${unsolved.listed.join(', ')} (cost ${unsolved.cost}, final list is not the target: unsolved)`;
    await crumbsTemplate.operations.build(unsolved.operations, unsolved.listed, try1);
    await crumbsPage.run();
    await crumbsPage.skip(try1);
    await crumbsPage.expectStatusNumber('Cost', unsolved.cost, `${try1}: an unsolved try should still show its cost ${unsolved.cost}`);
    await crumbsTemplate.expectTryResult([], [/target/i], try1);
    await crumbsTemplate.expectNoScore(try1);
    await crumbsTemplate.expectGoalReached(false, `${try1}: cost ${unsolved.cost} <= goal ${crumb.goal}, but the final list is not the target`);
    await crumbsTemplate.expectTryChips(['✗'], try1);

    const try2 = `${DRIFT_26.name} try 2 ${cheap.listed.join(', ')} (solved, cost ${cheap.cost} <= goal ${crumb.goal})`;
    await crumbsTemplate.operations.clear(try2);
    await crumbsTemplate.operations.build(cheap.operations, cheap.listed, try2);
    await crumbsPage.run();
    await crumbsPage.skip(try2);
    await crumbsPage.expectStatusNumber('Nodes walked', cheap.walked, `${try2}: Nodes walked should be ${cheap.walked} (delete(0) 1 + insert(5, 2) 2)`);
    await crumbsPage.expectStatusNumber('Score', cheap.cost, `${try2}: Score should be cost ${cheap.cost}`);
    await crumbsTemplate.expectGoalReached(true, `${try2}: solved with cost ${cheap.cost} <= goal ${crumb.goal}`);
    await crumbsTemplate.expectTryChips(['✗', `${cheap.cost} ⭐`], try2);

    const try3 = `${DRIFT_26.name} try 3 ${costly.listed.join(', ')} (solved, cost ${costly.cost} > goal ${crumb.goal})`;
    await crumbsTemplate.operations.clear(try3);
    await crumbsTemplate.operations.build(costly.operations, costly.listed, try3);
    await crumbsPage.run();
    await crumbsPage.skip(try3);
    await crumbsPage.expectStatusNumber('Cost', costly.cost, `${try3}: Cost should be ${costly.cost}`);

    const end = `${DRIFT_26.name} after tries [✗ cost ${unsolved.cost}, ${cheap.cost}, ${costly.cost}]`;
    await crumbsPage.expectStatusNumber('Tries left', 0, `${end}: Tries left should be 0`);
    await crumbsPage.expectStatusNumber(
      'Score',
      cheap.cost,
      `${end}: lower wins, so Score should be the lowest solved cost ${cheap.cost}, not the last (${costly.cost}) or the unsolved try's ${unsolved.cost}`,
    );
    await crumbsTemplate.expectGoalReached(true, `${end}: the winning try (cost ${cheap.cost}) is solved and at or below the goal`);
    await crumbsTemplate.expectTryChips(['✗', `${cheap.cost} ⭐`, `${costly.cost}`], end);
    expect(await crumbsPage.canShare(), `${end}: Share should be offered once the crumb ends`).toBe(true);
    const expected = [`Structs CRUMBS #26 · Index drift · Goal ${crumb.goal}`, '✗', `${cheap.cost} ⭐`, `${costly.cost}`, 'structs.sh/crumbs'].join('\n');
    expect((await crumbsPage.shareText()).trim(), `${end}: Share text should mark the unsolved try ✗ and ⭐ only at or below the goal`).toBe(expected);
  });
});
