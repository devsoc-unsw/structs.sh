import { describe, expect, it } from 'vitest';
import { evaluateCrumb, scoreCrumb, type ArrayEvalCrumbInstance } from './crumbs';

/** Needs the crumbs wasm built first: `pnpm run crumbs` from the repo root. Counts are worked by hand in e2e/support/crumbs-tree-fixtures.ts. */

const AVL_23: ArrayEvalCrumbInstance = {
  template: 'avl-most-rotations',
  values: [5, 1, 3, 8, 6, 7, 2, 4],
  fixed: [0, 5],
};

const FORCED_24: ArrayEvalCrumbInstance = {
  template: 'bst-forced-order',
  values: [3, 6, 9, 1, 2, 5, 4, 7, 8, 10],
  targetTree: [6, 3, 1, 2, 5, 4, 9, 7, 8, 10],
};

const UPSET_25: ArrayEvalCrumbInstance = {
  template: 'upset-bst-beats-avl',
  values: [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9],
  fixed: [0, 1, 5, 9, 11, 12],
};

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

const describeCall = (crumb: object, arrangement: readonly number[]) =>
  `evaluateCrumb(${JSON.stringify(crumb)}, ${fmt(arrangement)})`;

const evaluate = (crumb: ArrayEvalCrumbInstance, arrangement: readonly number[]) =>
  evaluateCrumb(crumb, [...arrangement]);

const settle = <T>(promise: Promise<T>) =>
  promise.then(
    (result) => ({ rejected: false as const, result }),
    (error: unknown) => ({ rejected: true as const, error })
  );

const rejection = async (crumb: ArrayEvalCrumbInstance, arrangement: readonly number[]) => {
  const call = describeCall(crumb, arrangement);
  const outcome = await settle(evaluate(crumb, arrangement));
  expect(
    outcome.rejected,
    `${call}: should reject, but resolved with ${outcome.rejected ? '' : JSON.stringify(outcome.result)}`
  ).toBe(true);
  if (!outcome.rejected) return '';
  expect(outcome.error, `${call}: rejection reason should be an Error`).toBeInstanceOf(Error);
  return (outcome.error as Error).message;
};

type Case = {
  label: string;
  crumb: ArrayEvalCrumbInstance;
  arrangement: readonly number[];
  expected: Record<string, unknown>;
};

const avl = (rotations: number) => ({
  template: 'avl-most-rotations',
  solved: true,
  score: rotations,
  rotations,
});

const forced = (solved: boolean, run: number) => ({
  template: 'bst-forced-order',
  solved,
  score: solved ? run : null,
  longestIncreasingRun: run,
});

const upset = (bst: number, avlPassed: number) => {
  const solved = bst < avlPassed;
  return {
    template: 'upset-bst-beats-avl',
    solved,
    score: solved ? avlPassed - bst : null,
    bstNodesPassed: bst,
    avlNodesPassed: avlPassed,
    margin: Math.max(avlPassed - bst, 0),
  };
};

const CASES: Case[] = [
  {
    label: 'AVL #23 start: LR, RL and RR make 5 rotations, always solved',
    crumb: AVL_23,
    arrangement: [5, 1, 3, 8, 6, 7, 2, 4],
    expected: avl(5),
  },
  {
    label: 'AVL #23 doubles: three double rotations and one single make 7',
    crumb: AVL_23,
    arrangement: [5, 1, 2, 8, 6, 7, 3, 4],
    expected: avl(7),
  },
  {
    label: 'AVL empty tree: 0 rotations, still solved',
    crumb: { template: 'avl-most-rotations', values: [], fixed: [] },
    arrangement: [],
    expected: avl(0),
  },
  {
    label: 'AVL [3, 1, 2]: one LR double rotation counts 2',
    crumb: { template: 'avl-most-rotations', values: [1, 2, 3], fixed: [] },
    arrangement: [3, 1, 2],
    expected: avl(2),
  },
  {
    label: 'forced order #24 solved: builds the target, scored by its run of 6',
    crumb: FORCED_24,
    arrangement: [6, 3, 9, 5, 1, 2, 4, 7, 8, 10],
    expected: forced(true, 6),
  },
  {
    label: 'forced order #24 start: root 3 builds a different tree, unsolved with run 4',
    crumb: FORCED_24,
    arrangement: [3, 6, 9, 1, 2, 5, 4, 7, 8, 10],
    expected: forced(false, 4),
  },
  {
    label: 'forced order #24 longRun: run 7 but 4 and 5 hang in the wrong place, unsolved',
    crumb: FORCED_24,
    arrangement: [6, 9, 3, 1, 2, 4, 5, 7, 8, 10],
    expected: forced(false, 7),
  },
  {
    label: 'forced order #24 ascending: a chain to the right, unsolved with run 10',
    crumb: FORCED_24,
    arrangement: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    expected: forced(false, 10),
  },
  {
    label: 'upset #25 start: BST 42 >= AVL 38 is unsolved',
    crumb: UPSET_25,
    arrangement: [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9],
    expected: upset(42, 38),
  },
  {
    label: 'upset #25 solved: BST 37 < AVL 41, margin 4 (rotations not counted)',
    crumb: UPSET_25,
    arrangement: [3, 2, 8, 13, 14, 1, 10, 9, 6, 12, 11, 7, 4, 5],
    expected: upset(37, 41),
  },
  {
    label: 'upset [1, 2]: BST 1 = AVL 1 is a tie, unsolved',
    crumb: { template: 'upset-bst-beats-avl', values: [1, 2], fixed: [] },
    arrangement: [1, 2],
    expected: upset(1, 1),
  },
];

describe('evaluateCrumb — tree templates through the wasm build', () => {
  it.each(CASES)('$label', async ({ label, crumb, arrangement, expected }) => {
    const result = await evaluate(crumb, arrangement);
    expect(
      result,
      `${label}: ${describeCall(crumb, arrangement)} should resolve to ${JSON.stringify(expected)}, got ${JSON.stringify(result)}`
    ).toEqual(expected);
  });

  it.each([
    { crumb: AVL_23, goal: 6, arrangement: [5, 1, 2, 8, 6, 7, 3, 4], expected: avl(7) },
    {
      crumb: FORCED_24,
      goal: 5,
      arrangement: [6, 3, 9, 5, 1, 2, 4, 7, 8, 10],
      expected: forced(true, 6),
    },
    {
      crumb: UPSET_25,
      goal: 4,
      arrangement: [3, 2, 8, 13, 14, 1, 10, 9, 6, 12, 11, 7, 4, 5],
      expected: upset(37, 41),
    },
  ])(
    'ignores crumb metadata (number, goal, date) on a full $crumb.template crumb',
    async ({ crumb, goal, arrangement, expected }) => {
      const crumbs = { ...crumb, number: 25, goal, date: '2026-11-24' };
      const outcome = await settle(evaluate(crumbs, arrangement));
      const got = outcome.rejected
        ? `a rejection: ${String((outcome.error as Error).message)}`
        : JSON.stringify(outcome.result);
      expect(
        outcome,
        `${describeCall(crumbs, arrangement)}: number, goal and date must not reach the wasm request (it rejects unknown fields), so this should resolve to ${JSON.stringify(expected)}; got ${got}`
      ).toEqual({ rejected: false, result: expected });
    }
  );
});

describe('evaluateCrumb — invalid tree arrangements', () => {
  it.each([
    {
      label: 'AVL #23 with fixed slot 1 (value 5) moved',
      crumb: AVL_23,
      arrangement: [1, 5, 3, 8, 6, 7, 2, 4],
      pattern: /fixed/i,
    },
    {
      label: 'forced order #24 with 9 values instead of 10',
      crumb: FORCED_24,
      arrangement: [6, 3, 9, 5, 1, 2, 4, 7, 8],
      pattern: /length/i,
    },
    {
      label: 'forced order #24 with 11 in place of 10',
      crumb: FORCED_24,
      arrangement: [6, 3, 9, 5, 1, 2, 4, 7, 8, 11],
      pattern: /permutation/i,
    },
    {
      label: 'upset #25 with fixed slot 6 (value 1) moved',
      crumb: UPSET_25,
      arrangement: [3, 2, 13, 6, 14, 8, 1, 10, 5, 12, 11, 7, 4, 9],
      pattern: /fixed/i,
    },
  ])('rejects $label', async ({ label, crumb, arrangement, pattern }) => {
    const message = await rejection(crumb, arrangement);
    expect(
      message,
      `${label}: ${describeCall(crumb, arrangement)} error message should match ${pattern}, got ${JSON.stringify(message)}`
    ).toMatch(pattern);
  });

  it.each([
    { template: 'avl-most-rotations', values: AVL_23.values, fixed: [0, 5] },
    { template: 'bst-forced-order', values: FORCED_24.values, fixed: [] },
    { template: 'upset-bst-beats-avl', values: UPSET_25.values, fixed: [0, 1, 5, 9, 11, 12] },
  ])('scoreCrumb rejects $template and points to evaluateCrumb', async (crumb) => {
    const outcome = await settle(scoreCrumb(crumb, crumb.values));
    const message = outcome.rejected ? String((outcome.error as Error).message) : '';
    expect(
      { rejected: outcome.rejected, namesEvaluateCrumb: /evaluateCrumb/i.test(message) },
      `scoreCrumb(${JSON.stringify(crumb)}, ${fmt(crumb.values)}): tree templates have more than a score, so this should reject naming evaluateCrumb; got ${outcome.rejected ? JSON.stringify(message) : `a resolved ${JSON.stringify(outcome.result)}`}`
    ).toEqual({ rejected: true, namesEvaluateCrumb: true });
  });
});
