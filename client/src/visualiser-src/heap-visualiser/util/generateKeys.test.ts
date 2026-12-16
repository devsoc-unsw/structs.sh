// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { keyProblems } from '@/test/heapRun';
import { show } from '@/test/heapScene';
import { generateHeapKeys } from './generateKeys';

describe('generateKeys', () => {
  it('generateHeapKeys() gives 7 distinct integers from 0 to 99, not the same every time (30 runs)', () => {
    const runs = Array.from({ length: 30 }, () => generateHeapKeys());
    runs.forEach((keys, run) =>
      expect(
        keyProblems(keys, 7),
        `generateHeapKeys() run ${run + 1} gave ${show(keys)}: want 7 distinct integers from 0 to 99`
      ).toEqual([])
    );
    expect(
      new Set(runs.map((keys) => show(keys))).size > 1,
      `30 runs of generateHeapKeys() should not all be the same; every run gave ${show(runs[0])}`
    ).toBe(true);
  });

  it.each([0, 1, 3, 15])(
    'generateHeapKeys(%i) gives that many distinct integers from 0 to 99',
    (n) => {
      const keys = generateHeapKeys(n);
      expect(
        keyProblems(keys, n),
        `generateHeapKeys(${n}) gave ${show(keys)}: want ${n} distinct integers from 0 to 99`
      ).toEqual([]);
    }
  );

  it.each([-1, 1.5, 101])('generateHeapKeys(%s) throws RangeError', (n) => {
    expect(
      () => generateHeapKeys(n),
      `generateHeapKeys(${n}) should throw RangeError: the count must be an integer from 0 to 100`
    ).toThrow(RangeError);
  });
});
