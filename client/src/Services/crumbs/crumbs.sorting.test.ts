import { describe, expect, it } from 'vitest';
import { evaluateCrumb, scoreCrumb, type ArrayEvalCrumbInstance } from './crumbs';

/** Needs the crumbs wasm built first: `pnpm run crumbs` from the repo root. Counts are worked by hand in e2e/support/crumbs-sorting-fixtures.ts. */

const BUBBLE_21: ArrayEvalCrumbInstance = {
  template: 'bubble-exact-passes',
  values: [6, 2, 8, 1, 5, 3, 7, 4],
  fixed: [1, 4, 6],
  targetPasses: 4,
};

const INSERTION_22: ArrayEvalCrumbInstance = {
  template: 'insertion-beats-merge',
  values: [5, 3, 8, 1, 7, 2, 6, 4],
  fixed: [1, 4],
};

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

const describeCall = (crumb: ArrayEvalCrumbInstance, arrangement: readonly number[]) =>
  `evaluateCrumb(${JSON.stringify(crumb)}, ${fmt(arrangement)})`;

const evaluate = (crumb: ArrayEvalCrumbInstance, arrangement: readonly number[]) =>
  evaluateCrumb(crumb, [...arrangement]);

const rejection = async (crumb: ArrayEvalCrumbInstance, arrangement: readonly number[]) => {
  const call = describeCall(crumb, arrangement);
  const outcome = await evaluate(crumb, arrangement).then(
    (result) => ({ rejected: false as const, result }),
    (error: unknown) => ({ rejected: true as const, error })
  );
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

const CASES: Case[] = [
  {
    label: 'quicksort [2, 1] keeps its Checkpoint 1 score',
    crumb: { template: 'quicksort-most-comparisons', values: [1, 2], fixed: [] },
    arrangement: [2, 1],
    expected: { template: 'quicksort-most-comparisons', solved: true, score: 3 },
  },
  {
    label: 'bubble #21 start: 5 passes miss the target 4, so unsolved with score null',
    crumb: BUBBLE_21,
    arrangement: [6, 2, 8, 1, 5, 3, 7, 4],
    expected: { template: 'bubble-exact-passes', solved: false, score: null, passes: 5, swaps: 14 },
  },
  {
    label: 'bubble #21 solved: exactly 4 passes, scored by its 11 swaps',
    crumb: BUBBLE_21,
    arrangement: [4, 2, 8, 1, 5, 3, 7, 6],
    expected: { template: 'bubble-exact-passes', solved: true, score: 11, passes: 4, swaps: 11 },
  },
  {
    label: 'bubble #21 most passes: n - 1 = 7 passes (never 8), unsolved',
    crumb: BUBBLE_21,
    arrangement: [8, 2, 6, 4, 5, 3, 7, 1],
    expected: { template: 'bubble-exact-passes', solved: false, score: null, passes: 7, swaps: 18 },
  },
  {
    label: 'bubble 8 reversed values with targetPasses 7: the n - 1 boundary is solvable',
    crumb: {
      template: 'bubble-exact-passes',
      values: [1, 2, 3, 4, 5, 6, 7, 8],
      fixed: [],
      targetPasses: 7,
    },
    arrangement: [8, 7, 6, 5, 4, 3, 2, 1],
    expected: { template: 'bubble-exact-passes', solved: true, score: 28, passes: 7, swaps: 28 },
  },
  {
    label: 'bubble empty array with targetPasses 0: no passes, solved with 0 swaps',
    crumb: { template: 'bubble-exact-passes', values: [], fixed: [], targetPasses: 0 },
    arrangement: [],
    expected: { template: 'bubble-exact-passes', solved: true, score: 0, passes: 0, swaps: 0 },
  },
  {
    label: 'insertion-beats-merge #22 solved: insertion 15 < merge 16, scored by 11 inversions',
    crumb: INSERTION_22,
    arrangement: [5, 3, 2, 6, 7, 1, 4, 8],
    expected: {
      template: 'insertion-beats-merge',
      solved: true,
      score: 11,
      insertionComparisons: 15,
      mergeComparisons: 16,
      inversions: 11,
    },
  },
  {
    label: 'insertion-beats-merge #22 tie: insertion 16 = merge 16 is unsolved',
    crumb: INSERTION_22,
    arrangement: [5, 3, 1, 6, 7, 2, 8, 4],
    expected: {
      template: 'insertion-beats-merge',
      solved: false,
      score: null,
      insertionComparisons: 16,
      mergeComparisons: 16,
      inversions: 11,
    },
  },
  {
    label: 'insertion-beats-merge #22 start: insertion 20 > merge 17 is unsolved',
    crumb: INSERTION_22,
    arrangement: [5, 3, 8, 1, 7, 2, 6, 4],
    expected: {
      template: 'insertion-beats-merge',
      solved: false,
      score: null,
      insertionComparisons: 20,
      mergeComparisons: 17,
      inversions: 15,
    },
  },
  {
    label: 'insertion-beats-merge singleton [42]: 0 = 0 tie is unsolved with score null',
    crumb: { template: 'insertion-beats-merge', values: [42], fixed: [] },
    arrangement: [42],
    expected: {
      template: 'insertion-beats-merge',
      solved: false,
      score: null,
      insertionComparisons: 0,
      mergeComparisons: 0,
      inversions: 0,
    },
  },
];

describe('evaluateCrumb — results through the wasm build', () => {
  it.each(CASES)('$label', async ({ label, crumb, arrangement, expected }) => {
    const result = await evaluate(crumb, arrangement);
    expect(
      result,
      `${label}: ${describeCall(crumb, arrangement)} should resolve to ${JSON.stringify(expected)}, got ${JSON.stringify(result)}`
    ).toEqual(expected);
  });

  it('ignores extra crumb metadata fields when evaluating a full Crumb object', async () => {
    const bubbleCrumbs = { ...BUBBLE_21, number: 21, goal: 11, date: '2026-11-24' };
    const insertionCrumbs = { ...INSERTION_22, number: 22, goal: 10, date: '2026-11-24' };

    await expect(evaluate(bubbleCrumbs, [4, 2, 8, 1, 5, 3, 7, 6])).resolves.toEqual({
      template: 'bubble-exact-passes',
      solved: true,
      score: 11,
      passes: 4,
      swaps: 11,
    });
    await expect(evaluate(insertionCrumbs, [5, 3, 2, 6, 7, 1, 4, 8])).resolves.toEqual({
      template: 'insertion-beats-merge',
      solved: true,
      score: 11,
      insertionComparisons: 15,
      mergeComparisons: 16,
      inversions: 11,
    });
  });

  it('gives the same results when every case runs concurrently', async () => {
    const results = await Promise.all(
      CASES.map(({ crumb, arrangement }) => evaluate(crumb, arrangement))
    );
    CASES.forEach(({ label, crumb, arrangement, expected }, index) => {
      expect(
        results[index],
        `Promise.all entry #${index + 1} (${label}): ${describeCall(crumb, arrangement)} should resolve to ${JSON.stringify(expected)}`
      ).toEqual(expected);
    });
  });
});

describe('evaluateCrumb — invalid arrangements', () => {
  it.each([
    {
      label: 'bubble #21 with fixed slot 2 (value 2) moved',
      crumb: BUBBLE_21,
      arrangement: [2, 6, 8, 1, 5, 3, 7, 4],
      pattern: /fixed/i,
    },
    {
      label: 'bubble #21 with 7 values instead of 8',
      crumb: BUBBLE_21,
      arrangement: [6, 2, 8, 1, 5, 3, 7],
      pattern: /length/i,
    },
    {
      label: 'insertion-beats-merge #22 with 9 in place of 5',
      crumb: INSERTION_22,
      arrangement: [9, 3, 8, 1, 7, 2, 6, 4],
      pattern: /permutation/i,
    },
    {
      label: 'insertion-beats-merge #22 with fixed slot 5 (value 7) moved',
      crumb: INSERTION_22,
      arrangement: [5, 3, 8, 1, 2, 7, 6, 4],
      pattern: /fixed/i,
    },
  ])('rejects $label', async ({ label, crumb, arrangement, pattern }) => {
    const message = await rejection(crumb, arrangement);
    expect(
      message,
      `${label}: ${describeCall(crumb, arrangement)} error message should match ${pattern}, got ${JSON.stringify(message)}`
    ).toMatch(pattern);
  });

  it('still evaluates correctly right after a rejection', async () => {
    await rejection(BUBBLE_21, [2, 6, 8, 1, 5, 3, 7, 4]);
    const result = await evaluate(BUBBLE_21, [4, 2, 8, 1, 5, 3, 7, 6]);
    expect(
      result,
      `after a rejected bubble call, ${describeCall(BUBBLE_21, [4, 2, 8, 1, 5, 3, 7, 6])} should still resolve to the solved 4 passes / 11 swaps result, got ${JSON.stringify(result)}`
    ).toEqual({ template: 'bubble-exact-passes', solved: true, score: 11, passes: 4, swaps: 11 });
  });

  it.each([
    { label: 'bubble-exact-passes', crumb: BUBBLE_21, arrangement: BUBBLE_21.values },
    { label: 'insertion-beats-merge', crumb: INSERTION_22, arrangement: INSERTION_22.values },
  ])(
    'scoreCrumb rejects $label instead of returning null as a number',
    async ({ crumb, arrangement }) => {
      await expect(scoreCrumb(crumb, arrangement)).rejects.toThrow(/evaluateCrumb/i);
    }
  );
});
