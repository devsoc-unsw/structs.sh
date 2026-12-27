// What a try of today's crumb comes to (3a.3): the readouts the page shows once
// a run of an arrangement ended, and whether the try solved the crumb (its
// score, and whether that reaches the goal) or why it missed. The five
// algorithms are simulated here from the rules written in the e2e fixtures
// (e2e/support/crumbs-fixtures.ts, crumbs-sorting-fixtures.ts and
// crumbs-tree-fixtures.ts), never imported from client/ or the wasm, so a
// change there is caught. Pure; unit tested in Node.
import { longestIncreasingRun, outOfOrderPairs, type Readout } from './swapChecks.ts';
import { arrayCrumbOf } from './swapWatch.ts';

/** A try that ran: solved with a score (and whether it reaches the goal), or missed with the reason the page gives. */
export type Tried = { kind: 'solved'; score: number; goal: boolean } | { kind: 'missed'; reason: string };

const swap = (list: number[], i: number, j: number): void => {
  [list[i], list[j]] = [list[j], list[i]];
};

/** Quicksort's comparisons as the C code beside the animation makes them: every `a[i] <= v`, `v < a[j]` and the last `a[i] < v`. */
function quicksortComparisons(values: readonly number[]): number {
  const a = [...values];
  let count = 0;
  const compare = (result: boolean): boolean => {
    count += 1;
    return result;
  };
  // Ranges still to sort; the order they are sorted in does not change the count.
  const ranges: [number, number][] = [[0, a.length - 1]];
  for (let range = ranges.pop(); range !== undefined; range = ranges.pop()) {
    const [lo, hi] = range;
    if (hi <= lo) continue;
    const pivot = a[lo];
    let i = lo + 1;
    let j = hi;
    for (;;) {
      while (compare(a[i] <= pivot) && i < j) i += 1;
      while (compare(pivot < a[j]) && j > i) j -= 1;
      if (i === j) break;
      swap(a, i, j);
    }
    const place = compare(a[i] < pivot) ? i : i - 1;
    swap(a, lo, place);
    ranges.push([lo, place - 1], [place + 1, hi]);
  }
  return count;
}

/** Bubble sort's swaps and passes: at most n - 1 passes, stopping after the first that swaps nothing (it counts). */
function bubbleCounts(values: readonly number[]): { swaps: number; passes: number } {
  const a = [...values];
  let swaps = 0;
  let passes = 0;
  for (let end = a.length - 1; end > 0; end -= 1) {
    passes += 1;
    const before = swaps;
    for (let j = 0; j < end; j += 1) {
      if (a[j + 1] < a[j]) {
        swap(a, j, j + 1);
        swaps += 1;
      }
    }
    if (swaps === before) break;
  }
  return { swaps, passes };
}

/** Insertion sort's comparisons: every `value >= a[j - 1]`, so one per value moved past, plus one unless it reaches the front. */
function insertionComparisons(values: readonly number[]): number {
  const sorted: number[] = [];
  let count = 0;
  for (const value of values) {
    let at = sorted.length;
    while (at > 0) {
      count += 1;
      if (value >= sorted[at - 1]) break;
      at -= 1;
    }
    sorted.splice(at, 0, value);
  }
  return count;
}

/** Merge sort's comparisons: it splits lo..hi at floor((lo + hi) / 2) and compares while both halves hold values. */
function mergeComparisons(values: readonly number[]): number {
  let count = 0;
  const sortRange = (lo: number, hi: number): number[] => {
    if (lo > hi) return [];
    if (lo === hi) return [values[lo]];
    const mid = Math.floor((lo + hi) / 2);
    const left = sortRange(lo, mid);
    const right = sortRange(mid + 1, hi);
    const merged: number[] = [];
    while (left.length > 0 && right.length > 0) {
      count += 1;
      merged.push(left[0] <= right[0] ? left.shift()! : right.shift()!);
    }
    return [...merged, ...left, ...right];
  };
  sortRange(0, values.length - 1);
  return count;
}

type Node = { key: number; left: Node | null; right: Node | null; height: number };

/** A plain BST built by inserting `keys` in order: its keys in preorder, and how many nodes the inserts passed. */
function plainTree(keys: readonly number[]): { preorder: number[]; passed: number } {
  let root: Node | null = null;
  let passed = 0;
  for (const key of keys) {
    const node: Node = { key, left: null, right: null, height: 1 };
    if (root === null) {
      root = node;
      continue;
    }
    let at: Node = root;
    for (;;) {
      passed += 1;
      const next: Node | null = key < at.key ? at.left : at.right;
      if (next !== null) {
        at = next;
        continue;
      }
      if (key < at.key) at.left = node;
      else at.right = node;
      break;
    }
  }
  const preorder: number[] = [];
  const visit = (node: Node | null): void => {
    if (node === null) return;
    preorder.push(node.key);
    visit(node.left);
    visit(node.right);
  };
  visit(root);
  return { preorder, passed };
}

/** An AVL tree built by inserting `keys` in order: its preorder, rotations (LL and RR 1, LR and RL 2) and how many nodes the inserts passed. */
function avlTree(keys: readonly number[]): { preorder: number[]; rotations: number; passed: number } {
  let rotations = 0;
  let passed = 0;
  const heightOf = (node: Node | null): number => node?.height ?? 0;
  const refit = (node: Node): Node => {
    node.height = 1 + Math.max(heightOf(node.left), heightOf(node.right));
    return node;
  };
  const rotateRight = (node: Node): Node => {
    const top = node.left!;
    node.left = top.right;
    top.right = refit(node);
    return refit(top);
  };
  const rotateLeft = (node: Node): Node => {
    const top = node.right!;
    node.right = top.left;
    top.left = refit(node);
    return refit(top);
  };
  const insert = (node: Node | null, key: number): Node => {
    if (node === null) return { key, left: null, right: null, height: 1 };
    passed += 1;
    if (key < node.key) node.left = insert(node.left, key);
    else node.right = insert(node.right, key);
    refit(node);
    const lean = heightOf(node.left) - heightOf(node.right);
    if (lean > 1) {
      rotations += key < node.left!.key ? 1 : 2;
      if (key > node.left!.key) node.left = rotateLeft(node.left!);
      return rotateRight(node);
    }
    if (lean < -1) {
      rotations += key > node.right!.key ? 1 : 2;
      if (key < node.right!.key) node.right = rotateRight(node.right!);
      return rotateLeft(node);
    }
    return node;
  };
  let root: Node | null = null;
  for (const key of keys) root = insert(root, key);
  const preorder: number[] = [];
  const visit = (node: Node | null): void => {
    if (node === null) return;
    preorder.push(node.key);
    visit(node.left);
    visit(node.right);
  };
  visit(root);
  return { preorder, rotations, passed };
}

/** Preorder traversal of a plain BST built by inserting `keys` in order. */
export const bstPreorder = (keys: readonly number[]): number[] => plainTree(keys).preorder;

/** Preorder traversal of an AVL tree built by inserting `keys` in order. */
export const avlPreorder = (keys: readonly number[]): number[] => avlTree(keys).preorder;

/** `n` and its word, one or many. */
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const readout = (label: string, value: number): Readout => ({ label, value: String(value) });

/** The readouts after a run of `values` and the try it comes to. */
function scored(reply: string, values: readonly number[]): { readouts: Readout[]; tried: Tried } {
  const crumb = arrayCrumbOf(reply);
  const solved = (score: number): Tried => ({ kind: 'solved', score, goal: score >= crumb.goal });
  const missed = (reason: string): Tried => ({ kind: 'missed', reason });
  switch (crumb.template) {
    case 'quicksort-most-comparisons': {
      const comparisons = quicksortComparisons(values);
      return { readouts: [readout('Comparisons', comparisons)], tried: solved(comparisons) };
    }
    case 'bubble-exact-passes': {
      const { swaps, passes } = bubbleCounts(values);
      const target = crumb.targetPasses;
      return {
        readouts: [readout('Swaps', swaps), readout('Passes', passes), readout('Target passes', target)],
        tried: passes === target ? solved(swaps) : missed(`Took ${counted(passes, 'pass', 'passes')} — needed ${target}`),
      };
    }
    case 'insertion-beats-merge': {
      const pairs = outOfOrderPairs(values);
      const insertion = insertionComparisons(values);
      const merge = mergeComparisons(values);
      return {
        readouts: [readout('Out-of-order pairs', pairs), readout('Insertion comparisons', insertion), readout('Merge comparisons', merge)],
        tried: insertion < merge ? solved(pairs) : missed(`Insertion made ${counted(insertion, 'comparison', 'comparisons')} — merge made ${merge}`),
      };
    }
    case 'avl-most-rotations': {
      const { rotations } = avlTree(values);
      return { readouts: [readout('Rotations', rotations)], tried: solved(rotations) };
    }
    case 'bst-forced-order': {
      const run = longestIncreasingRun(values);
      const builds = plainTree(values).preorder.join() === crumb.targetTree.join();
      return { readouts: [readout('Increasing run', run)], tried: builds ? solved(run) : missed('That order builds a different tree from the target.') };
    }
    case 'upset-bst-beats-avl': {
      const bst = plainTree(values).passed;
      const avl = avlTree(values).passed;
      return {
        readouts: [readout('Margin', avl - bst), readout('BST nodes passed', bst), readout('AVL nodes passed', avl)],
        tried: bst < avl ? solved(avl - bst) : missed(`BST passed ${counted(bst, 'node', 'nodes')} — AVL passed ${avl}`),
      };
    }
    default:
      return crumb satisfies never;
  }
}

/** The readouts a reply's crumb must show once a run of `values` ended, in order. */
export function readoutsAfter(reply: string, values: readonly number[]): Readout[] {
  return scored(reply, values).readouts;
}

/** What a try with `values` comes to. */
export function triedOf(reply: string, values: readonly number[]): Tried {
  return scored(reply, values).tried;
}
