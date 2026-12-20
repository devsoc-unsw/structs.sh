import type { BubbleCrumb, InsertionMergeCrumb, QuicksortCrumb } from './crumbs-shapes';
import type { Scored } from './crumbs-template-page';

/**
 * Inputs for the sorting crumbs that reach every branch that counts something (visualiser rewrite 0f), each
 * counted by hand with the rules in crumbs-fixtures.ts (quicksort) and crumbs-sorting-fixtures.ts (bubble,
 * insertion and merge), then checked against today's build. The test page serves each as its own crumb, with
 * no fixed slots, so the input needn't come from a real crumb. Score comes from the crumbs evaluator, not from
 * the stage's animation; for every input below the two agree.
 */


export interface QuicksortCase {
  name: string;
  values: readonly number[];
  comparisons: number;
  why: string;
}

export const quicksortCrumb = (values: readonly number[]): QuicksortCrumb => ({
  number: 91,
  template: 'quicksort-most-comparisons',
  values: [...values],
  fixed: [],
  goal: 99,
});

/**
 * Each partition of `lo..hi` with pivot v = a[lo] counts every `a[i] <= v` (while i moves right, and the one that
 * stops it), every `v < a[j]` (while j moves left, and the one that stops it), and one `a[i] < v` at the end.
 */
export const QUICKSORT_CASES: readonly QuicksortCase[] = [
  {
    name: 'sorted',
    values: [1, 2, 3, 4, 5],
    comparisons: 18,
    why: 'each partition finds nothing below its pivot: j walks down to i; partitions of 5, 4, 3 and 2 values count 6 + 5 + 4 + 3',
  },
  {
    name: 'reverse-sorted',
    values: [5, 4, 3, 2, 1],
    comparisons: 18,
    why: 'v=5: i walks to the end (4) + 1 + 1 = 6, giving [1, 4, 3, 2, 5]; v=1: 1 + 3 + 1 = 5; v=4 on [4, 3, 2]: 2 + 1 + 1 = 4; v=2 on [2, 3]: 3',
  },
  { name: 'one value', values: [7], comparisons: 0, why: 'a range of one value is the base case and is never partitioned' },
  {
    name: 'a repeated value the pivot passes (line 14)',
    values: [3, 1, 3, 2],
    comparisons: 9,
    why: 'v=3: 1 <= 3, 3 <= 3 (the repeat moves i on), 2 <= 3, then 3 < 2 and 2 < 3 = 5, giving [2, 1, 3, 3]; v=2 on [2, 1, 3]: 1 <= 2, 3 <= 2, 2 < 3, 3 < 2 = 4. If 3 <= 3 were false, i would stop on the repeat, 3 and 2 would swap, and the count would be 7 + 3 = 10',
  },
  {
    name: 'a repeated value j stops on (line 15)',
    values: [2, 1, 3, 2],
    comparisons: 10,
    why: 'v=2: 1 <= 2, 3 <= 2, then 2 < 2 is false, so j stops on the repeat (3); 3 and 2 swap to [2, 1, 2, 3]; 2 <= 2 (i moves on), 3 <= 2, 2 < 3 (j is already at i), final 3 < 2 = 4, pivot to index 2 (7); v=2 on [2, 1]: 1 <= 2, 2 < 1, 1 < 2 = 3. If 2 < 2 were true, j would walk past the repeat and the count would be 5 + 3 = 8',
  },
  {
    name: "a repeated value at the pivot's place (line 19)",
    values: [3, 1, 3, 3],
    comparisons: 8,
    why: 'v=3: 1 <= 3, 3 <= 3, 3 <= 3 (i reaches j), 3 < 3 (j stops), then the final 3 < 3 is false, so the pivot goes to index 2 (5); v=3 on [3, 1]: 1 <= 3, 3 < 1, 1 < 3 = 3; index 3 alone is a base case. If the final 3 < 3 were true, the pivot would go to index 3 and [3, 1, 3] would be partitioned too: 5 + 4 + 3 = 12',
  },
];

/** The existing crumb #12 start, whose 30 comparisons crumbs.spec.ts pins: here only its final drawing. */
export const QUICKSORT_EXISTING = { values: [8, 1, 6, 3, 2, 7, 4, 5] } as const;

/**
 * Quicksort's Step card on [2, 4, 1, 3] after each Next step from the start: Comparisons, the Pivot row, and the
 * comparison (`–`, or `<left> <op> <right> <✓|✗> <swatch token> (<accessible name>)`). Recorded from today's build
 * and checked by hand against quick.ts: a step that isn't a comparison keeps the pivot and clears the comparison,
 * and the steps outside a partition (line 5 before it, lines 6, 4 and 7 after it, and the end) show `–` for both.
 *
 * Partition 0..3, v=2: 4 <= 2 ✗; 2 < 3 ✓ (j moves); 2 < 1 ✗; swap 4 and 1; 1 <= 2 ✓ (i moves); 4 <= 2 ✗;
 * 2 < 4 ✓ (j meets i); final 4 < 2 ✗, so the pivot swaps with 1: [1, 2, 4, 3]. Partition 2..3, v=4: 3 <= 4 ✓;
 * 4 < 3 ✗; final 3 < 4 ✓, so 4 swaps with 3. 10 comparisons, all three kinds both true and false.
 */
export const STEP_CARD_RUN = {
  values: [2, 4, 1, 3],
  comparisons: 10,
  steps: [
    [0, '–', '–'], // 1: line 5 sets i and j for 0..3
    [0, '2', '–'], // 2: line 11 lights the pivot
    [0, '2', '–'], // 3: line 12 places i
    [1, '2', '4 ≤ 2 ✗ pointer (4 <= 2, false)'],
    [2, '2', '2 < 3 ✓ danger (2 < 3, true)'],
    [2, '2', '–'], // line 15 moves j
    [3, '2', '2 < 1 ✗ danger (2 < 1, false)'],
    [3, '2', '–'], // line 17 swaps 4 and 1
    [4, '2', '1 ≤ 2 ✓ pointer (1 <= 2, true)'],
    [4, '2', '–'], // line 14 moves i
    [5, '2', '4 ≤ 2 ✗ pointer (4 <= 2, false)'],
    [6, '2', '2 < 4 ✓ danger (2 < 4, true)'],
    [6, '2', '–'], // line 16 colours both sides
    [7, '2', '4 < 2 ✗ compare (4 < 2, false)'],
    [7, '2', '–'], // line 19 moves j to where the pivot goes
    [7, '2', '–'], // line 20 swaps the pivot with 1
    [7, '2', '–'], // line 21 unlights the range
    [7, '–', '–'], // line 6: the left range 0..0
    [7, '–', '–'], // line 4: its base case
    [7, '–', '–'], // line 7: the right range 2..3
    [7, '–', '–'], // line 5 sets i and j for 2..3
    [7, '4', '–'], // line 11
    [7, '4', '–'], // line 12
    [8, '4', '3 ≤ 4 ✓ pointer (3 <= 4, true)'],
    [9, '4', '4 < 3 ✗ danger (4 < 3, false)'],
    [9, '4', '–'], // line 16
    [10, '4', '3 < 4 ✓ compare (3 < 4, true)'],
    [10, '4', '–'], // line 19 moves j (it is already there)
    [10, '4', '–'], // line 20 swaps 4 with 3
    [10, '4', '–'], // line 21
    [10, '–', '–'], // line 6: 2..2
    [10, '–', '–'], // line 4
    [10, '–', '–'], // line 7: 4..3
    [10, '–', '–'], // line 4
    [10, '–', '–'], // line 4: the end
  ] as const,
};

export interface BubbleCase {
  name: string;
  values: readonly number[];
  passes: number;
  swaps: number;
  why: string;
}

/** Served with `targetPasses` equal to the case's passes, so the try is solved and Score shows the evaluator's swaps. */
export const bubbleCrumb = (values: readonly number[], targetPasses: number): BubbleCrumb => ({
  number: 92,
  template: 'bubble-exact-passes',
  values: [...values],
  fixed: [],
  targetPasses,
  goal: 99,
});

/** A pass is one run of bubble.ts's outer loop (at most n − 1); a swap is each `a[j] < a[j − 1]`, so equal neighbours don't swap. */
export const BUBBLE_CASES: readonly BubbleCase[] = [
  { name: 'sorted', values: [1, 2, 3, 4, 5], passes: 1, swaps: 0, why: 'one pass of 4 comparisons swaps nothing, so the sort stops' },
  {
    name: 'last swapping pass has one swap',
    values: [2, 3, 1, 4],
    passes: 3,
    swaps: 2,
    why: 'pass 1 swaps 3 and 1 (1), pass 2 swaps 2 and 1 (1), pass 3 swaps nothing',
  },
  {
    name: 'reverse-sorted',
    values: [4, 3, 2, 1],
    passes: 3,
    swaps: 6,
    why: 'n − 1 = 3 passes, every one swapping (3 + 2 + 1); the outer loop stops at i = n − 1, so there is no empty 4th pass',
  },
  {
    name: 'a repeated value',
    values: [2, 1, 2, 1],
    passes: 3,
    swaps: 3,
    why: 'pass 1: [1, 2, 2, 1] then [1, 2, 1, 2] (2, the equal 2s don\'t swap); pass 2: [1, 1, 2, 2] (1); pass 3: nothing. If equal neighbours swapped, the 2s in pass 1 and the 1s in pass 3 would add 2: 5 swaps',
  },
];

/** One value: the outer loop never runs, so 0 passes and 0 swaps, and the run is one step (line 11) that ends at once. */
export const BUBBLE_ONE: BubbleCase = { name: 'one value', values: [7], passes: 0, swaps: 0, why: 'the outer loop never runs for one value' };

/** The existing crumb #21 start, whose passes and swaps crumbs-sorting.spec.ts pins: here only its final drawing. */
export const BUBBLE_EXISTING = { values: [6, 2, 8, 1, 5, 3, 7, 4] } as const;

export interface InsertionMergeCase {
  name: string;
  values: readonly number[];
  insertion: number;
  merge: number;
  scored: Scored;
  why: string;
}

export const insertionMergeCrumb = (values: readonly number[]): InsertionMergeCrumb => ({
  number: 93,
  template: 'insertion-beats-merge',
  values: [...values],
  fixed: [],
  goal: 99,
});

/**
 * Insertion counts each `val >= a[j − 1]`; merge counts each `a[left] <= a[right]` and splits at ⌊(lo + hi) / 2⌋.
 * Solved only when insertion compares strictly less; then Score is the out-of-order pairs.
 */
export const INSERTION_MERGE_CASES: readonly InsertionMergeCase[] = [
  {
    name: 'sorted',
    values: [1, 2, 3, 4],
    insertion: 3,
    merge: 4,
    scored: { score: 0 },
    why: 'insertion 1 + 1 + 1; merge [1, 2] 1, [3, 4] 1, then 1 <= 3 and 2 <= 3 before the left half runs out (2); solved with 0 out-of-order pairs',
  },
  {
    name: 'reverse-sorted',
    values: [4, 3, 2, 1],
    insertion: 6,
    merge: 4,
    scored: { unsolved: 'Insertion made 6 comparisons — merge made 4' },
    why: 'insertion 1 + 2 + 3; merge 1 + 1, then 3 <= 1 and 3 <= 2 both false before the right half runs out (2)',
  },
  {
    name: "the merge's left half runs out first",
    values: [1, 3, 2, 4],
    insertion: 4,
    merge: 5,
    scored: { score: 1 },
    why: 'insertion 1 + 2 + 1; merge 1 + 1, then 1 <= 2, 3 <= 2 (false), 3 <= 4: the left half runs out and 4 is copied down (3); solved with 1 out-of-order pair',
  },
  {
    name: "the merge's right half runs out first",
    values: [2, 4, 1, 3],
    insertion: 5,
    merge: 5,
    scored: { unsolved: 'Insertion made 5 comparisons — merge made 5' },
    why: 'insertion 1 + 2 + 2; merge 1 + 1, then 2 <= 1 (false), 2 <= 3, 4 <= 3 (false): the right half runs out and 4 is copied down (3); a tie is unsolved',
  },
  { name: 'one value', values: [7], insertion: 0, merge: 0, scored: { unsolved: 'Insertion made 0 comparisons — merge made 0' }, why: 'nothing to compare; 0 is not less than 0' },
  {
    name: 'a repeated value',
    values: [2, 2, 1, 2],
    insertion: 4,
    merge: 5,
    scored: { score: 2 },
    why: 'insertion 1 (2 >= 2 stops at once) + 2 (1 passes both 2s) + 1 (2 >= 2 stops at once); merge [2, 2]: 2 <= 2 takes the left 2 (1), [1, 2] 1, then 2 <= 1, 2 <= 2 (left), 2 <= 2 (left) before the left half runs out (3); solved with 2 out-of-order pairs (each 2 before the 1; equal 2s are not a pair). If equal keys went right, merge would make 1 + 1 + 2 = 4 and insertion 1 + 2 + 3 = 6',
  },
];

/** The existing crumb #22 start, whose counts crumbs-sorting.spec.ts pins: here only its exact final drawing. */
export const INSERTION_MERGE_EXISTING = { values: [5, 3, 8, 1, 7, 2, 6, 4] } as const;
