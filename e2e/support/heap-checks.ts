import { expect } from '@playwright/test';
import type { HeapOrder, HeapPageState } from './heap-page';

/**
 * Checks the heap e2e tests share, built on what HeapPage reads. They touch no selectors: HeapPage does that.
 * "Better" is the engine's rule (docs/heap.md, checkpoint 1): strictly greater in a max-heap, strictly
 * smaller in a min-heap, so equal keys are fine either way.
 */

const show = (value: unknown) => JSON.stringify(value);

export const FINISHED = 'Finished. Replay it, step back through it, or run another.';

/** A share-link segment for a heap: the order, then each key as two digits in array order (`max-503040`). */
export const heapLink = (order: HeapOrder, items: number[]): string =>
  items.length === 0 ? order : `${order}-${items.map((key) => String(key).padStart(2, '0')).join('')}`;

const better = (order: HeapOrder, a: number, b: number) => (order === 'max' ? a > b : a < b);

/** Where `items` breaks the heap order, one sentence per key better than its parent. */
const heapOrderProblems = (order: HeapOrder, items: number[]): string[] =>
  items.flatMap((key, i) => {
    const parent = Math.floor((i - 1) / 2);
    return i > 0 && better(order, key, items[parent])
      ? [`${key} at index ${i} is ${order === 'max' ? 'larger' : 'smaller'} than its parent ${items[parent]} at index ${parent}`]
      : [];
  });

/** The keys lit in the tree, in array order. */
const litKeys = (state: HeapPageState): number[] => state.tree.filter((key) => String(key) in state.treeLit);

/** The tree and the array, for failure messages. */
export const describeHeap = (state: HeapPageState): string =>
  `tree (level by level) ${show(state.tree)}, array ${show(state.array)}, index labels ${show(state.indexLabels)}, ${state.edges} edges`;

/**
 * Checks the tree and the array show the same heap: a complete binary tree with each node under its parent, its
 * keys level by level equal to the array, an index under each bar from 0, and one edge per node below the root.
 */
const expectViewsAgree = (state: HeapPageState, context: string) => {
  const drawn = describeHeap(state);
  expect(state.treeProblems, `${context}: the tree should be a complete binary tree, each node drawn under its parent (${drawn})`).toEqual([]);
  expect(state.tree, `${context}: the tree's keys, level by level left to right, should equal the array's keys left to right (${drawn})`).toEqual(state.array);
  expect(
    state.indexLabels,
    `${context}: the numbers under the bars should be their indices 0 to ${state.array.length - 1} (${drawn})`,
  ).toEqual(state.array.map((_, i) => String(i)));
  expect(state.edges, `${context}: visible tree edges, one into each node below the root (${drawn})`).toBe(Math.max(0, state.tree.length - 1));
};

/** Checks the page draws exactly the heap `items` (array order) in both views. */
export const expectHeap = (state: HeapPageState, items: number[], context: string) => {
  expectViewsAgree(state, context);
  expect(state.array, `${context}: the heap's keys in array order (${describeHeap(state)})`).toEqual(items);
};

/** Checks the drawn heap is a valid heap of `order` in both views, holding exactly `keys` (in any order). */
export const expectValidHeap = (state: HeapPageState, order: HeapOrder, keys: number[], context: string) => {
  expectViewsAgree(state, context);
  const drawn = describeHeap(state);
  expect([...state.array].sort((a, b) => a - b), `${context}: the keys the heap holds, sorted (${drawn})`).toEqual([...keys].sort((a, b) => a - b));
  expect(heapOrderProblems(order, state.array), `${context}: places where the array breaks ${order}-heap order (${drawn})`).toEqual([]);
};

/** Checks no key is lit in either view. */
export const expectNothingLit = (state: HeapPageState, context: string) => {
  expect({ tree: state.treeLit, array: state.arrayLit }, `${context}: lit keys and their colours (${describeHeap(state)})`).toEqual({ tree: {}, array: {} });
};

/**
 * Checks an idle heap of 7 distinct random keys from 0 to 99 in `order`, drawn the same in both views, with
 * nothing lit and no narration: what a link with no data, or New heap, opens. `orderWhy` says why it's `order`.
 */
export const expectIdleRandomHeap = (state: HeapPageState, order: HeapOrder, context: string, orderWhy: string) => {
  const drawn = describeHeap(state);
  expect(state.array, `${context}: the number of keys (${drawn})`).toHaveLength(7);
  expect(new Set(state.array).size, `${context}: the keys should be distinct (${drawn})`).toBe(7);
  expect(state.array.every((key) => key >= 0 && key <= 99), `${context}: every key should be from 0 to 99 (${drawn})`).toBe(true);
  expectValidHeap(state, order, state.array, `${context}: ${orderWhy}`);
  expectNothingLit(state, context);
  expect(state.narration, `${context}: the code panel should show no narration, as no operation ran`).toEqual({ title: '', body: '' });
};

/** Checks exactly `keys` are lit, each in the same colour in the tree and in the array. */
export const expectLit = (state: HeapPageState, keys: number[], context: string) => {
  const sorted = [...keys].sort((a, b) => a - b);
  const byKey = (lit: Record<string, string>) => Object.keys(lit).map(Number).sort((a, b) => a - b);
  expect(byKey(state.treeLit), `${context}: the keys lit in the tree (colours ${show(state.treeLit)})`).toEqual(sorted);
  expect(byKey(state.arrayLit), `${context}: the keys lit in the array (colours ${show(state.arrayLit)}); the tree lit ${show(state.treeLit)}`).toEqual(sorted);
  for (const key of sorted) {
    expect(
      state.arrayLit[String(key)],
      `${context}: ${key}'s bar should be lit in the same colour as its tree node, which links the two views`,
    ).toBe(state.treeLit[String(key)]);
  }
};

/** What a user compares between two moments in one theme: the heap, lit keys and colours, the C line and the narration. */
export const summary = (state: HeapPageState) => ({
  tree: state.tree,
  array: state.array,
  treeLit: state.treeLit,
  arrayLit: state.arrayLit,
  codeLine: state.codeLine,
  codeLineNumber: state.codeLineNumber,
  narration: state.narration,
});

/** summary() with lit keys but not their colours, for comparing moments across a theme switch. */
export const shape = (state: HeapPageState) => ({
  tree: state.tree,
  array: state.array,
  lit: litKeys(state),
  codeLine: state.codeLine,
  codeLineNumber: state.codeLineNumber,
  narration: state.narration,
});

/** Checks the code panel's title names the operation, with no text under it during a run and "Finished…" at its end. */
export const expectNarration = (state: HeapPageState, title: string, context: string) => {
  expect(state.narration.title, `${context}: the code panel's title should name the operation`).toBe(title);
  expect(
    ['', FINISHED],
    `${context}: the code panel shows only the title during a run, then "${FINISHED}" at its end; it showed "${state.narration.body}" under the title`,
  ).toContain(state.narration.body);
};
