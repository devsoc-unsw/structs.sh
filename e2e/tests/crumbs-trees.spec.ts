import { test, expect } from '../support/test';
import { AVL_23, UPSET_25 } from '../support/crumbs-tree-fixtures';
import type { CrumbsTemplatePage } from '../support/crumbs-template-page';

/** Checkpoint 2 step 2a-2: the avl-most-rotations and upset-bst-beats-avl templates. Fixtures are worked in crumbs-tree-fixtures.ts. */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

test.describe('crumbs AVL: most rotations', () => {
  const { crumb, start, doubles } = AVL_23;

  test('loads and plays, counting single rotations as keys are inserted in order', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const ctx = `${AVL_23.name} insert order ${fmt(start.values)}`;
    await crumbsTemplate.expectRules([/rotations/i], ctx);
    await crumbsPage.expectStatusNumber('Goal', crumb.goal, `${ctx}: Goal should show the served goal ${crumb.goal}`);
    expect(await crumbsPage.values(), `${ctx}: Crumb array should show the insert order`).toEqual([...crumb.values]);
    expect(await crumbsPage.fixedIndices(), `${ctx}: fixed slots ${fmt(crumb.fixed)} should be disabled`).toEqual([...crumb.fixed]);
    await crumbsPage.expectStatusNumber('Rotations', 0, `${ctx}: Rotations should start at 0 before Run`);

    await crumbsPage.transport.setSpeed(5);
    await crumbsPage.run();
    await crumbsTemplate.expectCountersAnimate([{ name: 'Rotations', final: start.rotations }], ctx);
    await crumbsPage.skip(ctx);
    await crumbsPage.expectStatusNumber(
      'Rotations',
      start.rotations,
      `${ctx}: after Skip, Rotations should be ${start.rotations} single rotations (LR at 5 = 2, RL at 5 = 2, RR at 3 = 1)`,
    );
    await crumbsPage.expectStatusNumber('Score', start.rotations, `${ctx}: Score should match Rotations (${start.rotations})`);
    await crumbsPage.expectStatusNumber('Goal', crumb.goal, `${ctx}: Goal should still show ${crumb.goal}`);
    await crumbsTemplate.expectGoalReached(false, `${ctx}: ${start.rotations} rotations is below the goal of ${crumb.goal}`);
    await crumbsTemplate.expectTryChips([`${start.rotations}`], ctx);

    await crumbsPage.transport.rewind();
    await crumbsPage.expectStatusNumber('Rotations', 0, `${ctx}: Back to the start should reset Rotations to 0`);
    await crumbsPage.transport.skipToEnd(ctx);
    await crumbsPage.expectStatusNumber('Rotations', start.rotations, `${ctx}: Skip to the end should bring Rotations back to ${start.rotations}`);
    await crumbsPage.expectNoBestShown(ctx);
  });

  test('a double rotation counts as two, and reaching the goal is announced', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const ctx = `${AVL_23.name} insert order ${fmt(doubles.values)} (swap slots ${doubles.swap.join(' and ')})`;
    await crumbsTemplate.expectRules([/rotations/i], ctx);
    await crumbsPage.swap(doubles.swap[0], doubles.swap[1]);
    expect(await crumbsPage.values(), `${ctx}: swapping slots ${doubles.swap.join(' and ')} should give ${fmt(doubles.values)}`).toEqual([...doubles.values]);
    await crumbsPage.run();
    await crumbsPage.skip(ctx);
    await crumbsPage.expectStatusNumber(
      'Rotations',
      doubles.rotations,
      `${ctx}: Rotations should be ${doubles.rotations}: three double rotations count 2 each (LR at 5, RL at 5, LR at 5) plus RR at 2`,
    );
    await crumbsPage.expectStatusNumber('Score', doubles.rotations, `${ctx}: Score should be ${doubles.rotations}`);
    await crumbsTemplate.expectGoalReached(true, `${ctx}: ${doubles.rotations} rotations >= goal ${crumb.goal}`);
    await crumbsTemplate.expectTryChips([`${doubles.rotations} ⭐`], ctx);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${ctx}: reaching the goal must not end the crumb early`);
    expect(await crumbsPage.canRun(), `${ctx}: Run should still be offered for the next try`).toBe(true);
  });
});

test.describe('crumbs upset: BST builds cheaper', () => {
  const { crumb, start, solved } = UPSET_25;
  const stages = ['BST', 'AVL tree'];
  const counters = [
    { name: 'BST nodes passed', final: start.bst },
    { name: 'AVL nodes passed', final: start.avl },
  ];
  const expectFinalTrees = async (crumbsTemplate: CrumbsTemplatePage, context: string) => {
    await crumbsTemplate.stages.expectTree('BST', start.bstTree, `${context}: the BST stage should draw every key inserted in order, unbalanced`);
    await crumbsTemplate.stages.expectTree('AVL tree', start.avlTree, `${context}: the AVL tree stage should draw every key, rebalanced by its 6 rotations`);
  };
  const expectEmptyTrees = async (crumbsTemplate: CrumbsTemplatePage, context: string) => {
    for (const stage of stages) await crumbsTemplate.stages.expectTree(stage, '', `${context}: the "${stage}" stage should draw no keys before the first insert`);
  };

  test('loads and plays BST and AVL side by side on one Playback toolbar, counting nodes passed', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const ctx = `${UPSET_25.name} insert order ${fmt(start.values)}`;
    await crumbsTemplate.expectRules([/\bBST\b/, /\bAVL\b/], ctx);
    await crumbsPage.expectStatusNumber('Goal', crumb.goal, `${ctx}: Goal should show the served goal ${crumb.goal}`);
    expect(await crumbsPage.fixedIndices(), `${ctx}: fixed slots ${fmt(crumb.fixed)} should be disabled`).toEqual([...crumb.fixed]);
    await crumbsTemplate.expectStagesSideBySide('BST', 'AVL tree', ctx);
    await crumbsTemplate.expectOnePlaybackToolbar(ctx);

    await expectEmptyTrees(crumbsTemplate, `${ctx} before Run`);

    await crumbsPage.run();
    await crumbsTemplate.expectCountersAnimate(counters, ctx);
    await crumbsPage.skip(ctx);
    await expectFinalTrees(crumbsTemplate, `${ctx} after Skip`);
    await crumbsPage.expectStatusNumber('BST nodes passed', start.bst, `${ctx}: Skip should finish the BST at ${start.bst} nodes passed (0+1+1+2+2+2+3+4+3+5+6+4+4+5)`);
    await crumbsPage.expectStatusNumber(
      'AVL nodes passed',
      start.avl,
      `${ctx}: Skip should finish the AVL tree at ${start.avl} nodes passed (0+1+1+2+2+2+3+4+4+4+4+3+4+4); its 6 rotations must not be counted`,
    );

    await crumbsPage.transport.rewind();
    await crumbsPage.expectStatusNumber('BST nodes passed', 0, `${ctx}: Back to the start on the shared toolbar should reset BST nodes passed to 0`);
    await crumbsPage.expectStatusNumber('AVL nodes passed', 0, `${ctx}: Back to the start on the shared toolbar should reset AVL nodes passed to 0`);
    await expectEmptyTrees(crumbsTemplate, `${ctx} Back to the start`);
    await crumbsTemplate.stages.stepUntilEveryStageChanges(stages, counters, ctx);
    await crumbsPage.transport.skipToEnd(ctx);
    await crumbsPage.expectStatusNumber('BST nodes passed', start.bst, `${ctx}: Skip to the end should finish the BST at ${start.bst}`);
    await crumbsPage.expectStatusNumber('AVL nodes passed', start.avl, `${ctx}: Skip to the end should finish the AVL tree at ${start.avl}`);
    await expectFinalTrees(crumbsTemplate, `${ctx} Skip to the end`);
    await crumbsTemplate.stages.expectReplayRedrawsEveryStage(stages, ctx);
    await crumbsPage.transport.skipToEnd(`${ctx} after Replay`);
    await expectFinalTrees(crumbsTemplate, `${ctx} Skip to the end after Replay`);
  });

  test('an unsolved order is marked, and a solved upset scores its margin', async ({ crumbsPage, crumbsTemplate }) => {
    await crumbsPage.serve(crumb);
    await crumbsPage.open();

    const try1 = `${UPSET_25.name} try 1 ${fmt(start.values)} (BST ${start.bst} >= AVL ${start.avl}: unsolved)`;
    await crumbsTemplate.expectRules([/\bBST\b/, /\bAVL\b/], try1);
    await crumbsPage.run();
    await crumbsPage.skip(try1);
    await crumbsPage.expectStatusNumber('Tries left', 2, `${try1}: Tries left should be 2`);
    await crumbsTemplate.expectTryResult([start.bst, start.avl], [/\bBST\b/, /\bAVL\b/], try1);
    await crumbsTemplate.expectNoScore(try1);
    await crumbsTemplate.expectGoalReached(false, `${try1}: the BST passed more nodes than the AVL tree`);
    await crumbsTemplate.expectTryChips(['✗'], try1);

    const try2 = `${UPSET_25.name} try 2 ${fmt(solved.values)} (BST ${solved.bst} < AVL ${solved.avl}: solved, margin ${solved.margin})`;
    await crumbsTemplate.arrange(crumbsPage, solved.values, try2);
    await crumbsPage.run();
    await crumbsPage.skip(try2);
    await crumbsPage.expectStatusNumber('BST nodes passed', solved.bst, `${try2}: BST nodes passed should be ${solved.bst}`);
    await crumbsPage.expectStatusNumber(
      'AVL nodes passed',
      solved.avl,
      `${try2}: AVL nodes passed should be ${solved.avl} (counting its 11 rotations too would wrongly give 52)`,
    );
    await crumbsPage.expectStatusNumber('Score', solved.margin, `${try2}: a solved upset scores the margin AVL - BST = ${solved.avl} - ${solved.bst} = ${solved.margin}`);
    await crumbsTemplate.expectGoalReached(true, `${try2}: margin ${solved.margin} >= goal ${crumb.goal}`);
    await crumbsTemplate.expectTryChips(['✗', `${solved.margin} ⭐`], try2);
    expect(await crumbsPage.values(), `${try2}: Crumb array should stay as the player left it`).toEqual([...solved.values]);
    await crumbsPage.expectNoBestShown(try2);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('the BST and AVL tree stack on a phone and share one Playback toolbar', async ({ crumbsPage, crumbsTemplate }) => {
      await crumbsPage.serve(crumb);
      await crumbsPage.open();

      const ctx = `${UPSET_25.name} insert order ${fmt(start.values)} at 390x844 touch`;
      await crumbsTemplate.expectRules([/\bBST\b/, /\bAVL\b/], ctx);
      await crumbsTemplate.expectStagesStacked('BST', 'AVL tree', ctx);
      await crumbsTemplate.expectOnePlaybackToolbar(ctx);
      expect(await crumbsPage.fixedIndices(), `${ctx}: fixed slots ${fmt(crumb.fixed)} should be disabled`).toEqual([...crumb.fixed]);
      await crumbsPage.expectAllSlotsInViewport(ctx, crumb.values.length);
      await crumbsPage.run();
      await crumbsPage.skip(ctx);
      await crumbsPage.expectStatusNumber('BST nodes passed', start.bst, `${ctx}: Skip should finish the BST at ${start.bst}`);
      await crumbsPage.expectStatusNumber('AVL nodes passed', start.avl, `${ctx}: Skip should finish the AVL tree at ${start.avl}`);
      await expectFinalTrees(crumbsTemplate, `${ctx} after Skip`);
    });
  });
});
