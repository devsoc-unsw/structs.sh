import { describe, expect, it } from 'vitest';
import { loadCrumbs, scoreCrumb, type CrumbInstance } from './crumbs';

// Needs the crumbs wasm built first: `pnpm run crumbs` from the repo root.

const QUICKSORT = 'quicksort-most-comparisons';

const CRUMBS_12: CrumbInstance = {
  template: QUICKSORT,
  values: [8, 1, 6, 3, 2, 7, 4, 5],
  fixed: [1, 4, 6],
};

const TWO_VALUES: CrumbInstance = {
  template: QUICKSORT,
  values: [2, 1],
  fixed: [],
};

const FIVE_VALUES: CrumbInstance = {
  template: QUICKSORT,
  values: [1, 2, 3, 4, 5],
  fixed: [],
};

const SINGLE_VALUE: CrumbInstance = {
  template: QUICKSORT,
  values: [42],
  fixed: [],
};

const EMPTY_CRUMB: CrumbInstance = {
  template: QUICKSORT,
  values: [],
  fixed: [],
};

const LARGE_SORTED_VALUES = Array.from({ length: 300 }, (_, index) => index + 1);

const LARGE_SORTED_CRUMB: CrumbInstance = {
  template: QUICKSORT,
  values: LARGE_SORTED_VALUES,
  fixed: [],
};

type ScoreCase = {
  label: string;
  crumb: CrumbInstance;
  arrangement: number[];
  expected: number;
};

const formatArray = (values: number[]) =>
  values.length <= 12
    ? `[${values.join(', ')}]`
    : `[${values.slice(0, 3).join(', ')}, ..., ${values[values.length - 1]}] (length ${values.length})`;

const describeCall = (crumb: CrumbInstance, arrangement: number[], label?: string) => {
  const prefix = label ? `${label}: ` : '';
  return `${prefix}scoreCrumb({ template: "${crumb.template}", values: ${formatArray(crumb.values)}, fixed: ${formatArray(crumb.fixed)} }, ${formatArray(arrangement)})`;
};

const rejectionMessage = async (crumb: CrumbInstance, arrangement: number[], label: string) => {
  const call = describeCall(crumb, arrangement, label);
  const outcome = await scoreCrumb(crumb, arrangement).then(
    (score) => ({ rejected: false as const, score }),
    (error: unknown) => ({ rejected: true as const, error })
  );

  expect(
    outcome.rejected,
    `${call}: should reject with an Error, but resolved with ${
      outcome.rejected ? 'a rejection' : outcome.score
    }`
  ).toBe(true);
  if (!outcome.rejected) return '';

  expect(outcome.error, `${call}: rejection reason should be an Error instance`).toBeInstanceOf(
    Error
  );
  return (outcome.error as Error).message;
};

const FIXED_CASES: ScoreCase[] = [
  {
    label: 'CRUMBS_12 starting arrangement',
    crumb: CRUMBS_12,
    arrangement: [8, 1, 6, 3, 2, 7, 4, 5],
    expected: 30,
  },
  {
    label: 'CRUMBS_12 goal arrangement (keeping fixed slots 1, 4, 6)',
    crumb: CRUMBS_12,
    arrangement: [8, 1, 5, 3, 2, 7, 4, 6],
    expected: 34,
  },
  {
    label: 'CRUMBS_12 best arrangement (keeping fixed slots 1, 4, 6)',
    crumb: CRUMBS_12,
    arrangement: [8, 1, 6, 3, 2, 5, 4, 7],
    expected: 36,
  },
  {
    label: 'CRUMBS_12 low arrangement (keeping fixed slots 1, 4, 6)',
    crumb: CRUMBS_12,
    arrangement: [5, 1, 8, 3, 2, 7, 4, 6],
    expected: 25,
  },
  {
    label: 'two values reversed [2, 1]',
    crumb: TWO_VALUES,
    arrangement: [2, 1],
    expected: 3,
  },
  {
    label: 'two values sorted [1, 2]',
    crumb: TWO_VALUES,
    arrangement: [1, 2],
    expected: 3,
  },
  {
    label: 'five values sorted [1, 2, 3, 4, 5]',
    crumb: FIVE_VALUES,
    arrangement: [1, 2, 3, 4, 5],
    expected: 18,
  },
  {
    label: 'five values reversed [5, 4, 3, 2, 1]',
    crumb: FIVE_VALUES,
    arrangement: [5, 4, 3, 2, 1],
    expected: 18,
  },
  {
    label: 'single value [42]',
    crumb: SINGLE_VALUE,
    arrangement: [42],
    expected: 0,
  },
  {
    label: 'empty crumb []',
    crumb: EMPTY_CRUMB,
    arrangement: [],
    expected: 0,
  },
];

describe('loadCrumbs', () => {
  it('resolves on initial and repeated calls', async () => {
    const first = await loadCrumbs().then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error })
    );
    expect(
      first,
      'loadCrumbs(), first call: should resolve after loading generated/crumbs.wasm'
    ).toEqual({ ok: true });

    const repeated = await Promise.all([loadCrumbs(), loadCrumbs()]).then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error })
    );
    expect(
      repeated,
      'Promise.all([loadCrumbs(), loadCrumbs()]): repeated calls after load should resolve'
    ).toEqual({ ok: true });
  });
});

describe('scoreCrumb — fixed inputs', () => {
  it.each(FIXED_CASES)(
    'scores $label as $expected',
    async ({ label, crumb, arrangement, expected }) => {
      const score = await scoreCrumb(crumb, arrangement);
      expect(
        score,
        `${describeCall(crumb, arrangement, label)}: comparison count should be ${expected}`
      ).toBe(expected);
    }
  );
});

describe('scoreCrumb — large input', () => {
  it('scores a large input (300 sorted values, the deepest recursion for that size) as 45448', async () => {
    const score = await scoreCrumb(LARGE_SORTED_CRUMB, LARGE_SORTED_VALUES);
    expect(
      score,
      `${describeCall(LARGE_SORTED_CRUMB, LARGE_SORTED_VALUES, '300 sorted values')}: comparison count should be 45448`
    ).toBe(45448);
  });
});

describe('scoreCrumb — repeated and concurrent calls', () => {
  const BATCH_CASES: ScoreCase[] = [
    FIXED_CASES[0], // CRUMBS_12 start -> 30
    FIXED_CASES[1], // CRUMBS_12 goal -> 34
    FIXED_CASES[2], // CRUMBS_12 best -> 36
    FIXED_CASES[3], // CRUMBS_12 low -> 25
    FIXED_CASES[4], // [2, 1] -> 3
    FIXED_CASES[6], // [1, 2, 3, 4, 5] -> 18
    FIXED_CASES[9], // [] -> 0
    {
      label: '300 sorted values',
      crumb: LARGE_SORTED_CRUMB,
      arrangement: LARGE_SORTED_VALUES,
      expected: 45448,
    },
  ];

  it('gives consistent scores across 40 sequential calls without memory corruption', async () => {
    const totalCalls = 40;
    const sequence = Array.from(
      { length: totalCalls },
      (_, index) => BATCH_CASES[index % BATCH_CASES.length]
    );
    const scores: number[] = [];

    await sequence.reduce(
      (chain, { crumb, arrangement }) =>
        chain.then(async () => {
          scores.push(await scoreCrumb(crumb, arrangement));
        }),
      Promise.resolve()
    );

    sequence.forEach(({ label, crumb, arrangement, expected }, index) => {
      expect(
        scores[index],
        `sequential call #${index + 1}/${totalCalls} (${describeCall(crumb, arrangement, label)}): comparison count should be ${expected}`
      ).toBe(expected);
    });
  });

  it('gives consistent scores across concurrent Promise.all calls', async () => {
    const batch = [...BATCH_CASES, FIXED_CASES[5], FIXED_CASES[7], FIXED_CASES[8], FIXED_CASES[2]];
    const scores = await Promise.all(
      batch.map(({ crumb, arrangement }) => scoreCrumb(crumb, arrangement))
    );

    batch.forEach(({ label, crumb, arrangement, expected }, index) => {
      expect(
        scores[index],
        `Promise.all entry #${index + 1}/${batch.length} (${describeCall(crumb, arrangement, label)}): comparison count should be ${expected}`
      ).toBe(expected);
    });
  });
});

describe('scoreCrumb — invalid inputs and recovery', () => {
  it('rejects when the template id is unknown, naming the id in the Error message', async () => {
    const unknownId = 'unknown-crumb-template';
    const crumb: CrumbInstance = { template: unknownId, values: [2, 1], fixed: [] };
    const message = await rejectionMessage(crumb, [2, 1], 'unknown template id');
    expect(
      message,
      `${describeCall(crumb, [2, 1], 'unknown template id')}: error message should name ${unknownId}`
    ).toMatch(new RegExp(unknownId));
  });

  it.each([
    {
      label: 'arrangement shorter than crumb values (7 vs 8)',
      arrangement: [8, 1, 6, 3, 2, 7, 4],
    },
    {
      label: 'arrangement longer than crumb values (9 vs 8)',
      arrangement: [8, 1, 6, 3, 2, 7, 4, 5, 9],
    },
  ])('rejects with "length" when $label', async ({ label, arrangement }) => {
    const message = await rejectionMessage(CRUMBS_12, arrangement, label);
    expect(
      message,
      `${describeCall(CRUMBS_12, arrangement, label)}: error message should match /length/i`
    ).toMatch(/length/i);
  });

  it.each([
    {
      label: 'fixed slot 1 moved (value 1 swapped with 8 at slot 0)',
      arrangement: [1, 8, 6, 3, 2, 7, 4, 5],
    },
    {
      label: 'fixed slot 6 moved (value 4 swapped with 5 at slot 7)',
      arrangement: [8, 1, 6, 3, 2, 7, 5, 4],
    },
  ])('rejects with "fixed" when $label', async ({ label, arrangement }) => {
    const message = await rejectionMessage(CRUMBS_12, arrangement, label);
    expect(
      message,
      `${describeCall(CRUMBS_12, arrangement, label)}: error message should match /fixed/i`
    ).toMatch(/fixed/i);
  });

  it.each([
    {
      label: 'arrangement duplicates a free value (8 twice, missing 5)',
      arrangement: [8, 1, 6, 3, 2, 7, 4, 8],
    },
    {
      label: 'arrangement contains a value not in crumb.values (99 instead of 8)',
      arrangement: [99, 1, 6, 3, 2, 7, 4, 5],
    },
  ])('rejects with "permutation" when $label', async ({ label, arrangement }) => {
    const message = await rejectionMessage(CRUMBS_12, arrangement, label);
    expect(
      message,
      `${describeCall(CRUMBS_12, arrangement, label)}: error message should match /permutation/i`
    ).toMatch(/permutation/i);
  });

  it('scores valid crumbs correctly immediately after each rejection kind', async () => {
    const recoverySteps: Array<{
      badLabel: string;
      badCrumb: CrumbInstance;
      badArrangement: number[];
      pattern: RegExp;
      goodCase: ScoreCase;
    }> = [
      {
        badLabel: 'unknown template id',
        badCrumb: { template: 'not-a-real-template', values: [2, 1], fixed: [] },
        badArrangement: [2, 1],
        pattern: /not-a-real-template/,
        goodCase: FIXED_CASES[0], // CRUMBS_12 start -> 30
      },
      {
        badLabel: 'wrong length (7 vs 8)',
        badCrumb: CRUMBS_12,
        badArrangement: [8, 1, 6, 3, 2, 7, 4],
        pattern: /length/i,
        goodCase: FIXED_CASES[1], // CRUMBS_12 goal -> 34
      },
      {
        badLabel: 'fixed slot 1 moved',
        badCrumb: CRUMBS_12,
        badArrangement: [1, 8, 6, 3, 2, 7, 4, 5],
        pattern: /fixed/i,
        goodCase: FIXED_CASES[2], // CRUMBS_12 best -> 36
      },
      {
        badLabel: 'not a permutation (duplicate 8)',
        badCrumb: CRUMBS_12,
        badArrangement: [8, 1, 6, 3, 2, 7, 4, 8],
        pattern: /permutation/i,
        goodCase: FIXED_CASES[3], // CRUMBS_12 low -> 25
      },
    ];

    await recoverySteps.reduce(
      (chain, { badLabel, badCrumb, badArrangement, pattern, goodCase }) =>
        chain.then(async () => {
          const message = await rejectionMessage(badCrumb, badArrangement, badLabel);
          expect(
            message,
            `${describeCall(badCrumb, badArrangement, badLabel)}: error message should match ${pattern}`
          ).toMatch(pattern);
          const score = await scoreCrumb(goodCase.crumb, goodCase.arrangement);
          expect(
            score,
            `recovery call after ${badLabel} (${describeCall(goodCase.crumb, goodCase.arrangement, goodCase.label)}): comparison count should be ${goodCase.expected}`
          ).toBe(goodCase.expected);
        }),
      Promise.resolve()
    );
  });
});
