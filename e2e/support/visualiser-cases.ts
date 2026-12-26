import { TALL_VALUES } from './avl-runs';
import { CHAIN_VALUES, WIDE_VALUES } from './bst-runs';
import { DRIFT_26 } from './crumbs-list-fixtures';
import type { CrumbsCase } from './crumbs-recording';
import {
  BUBBLE_CASES,
  BUBBLE_EXISTING,
  BUBBLE_ONE,
  bubbleCrumb,
  INSERTION_MERGE_CASES,
  INSERTION_MERGE_EXISTING,
  insertionMergeCrumb,
  QUICKSORT_CASES,
  QUICKSORT_EXISTING,
  quicksortCrumb,
  STEP_CARD_RUN,
} from './crumbs-sorting-cases';
import { AVL_CASES, avlCrumb, DRIFT_CASES, driftCrumb, FORCED_CASES, UPSET_CASES, upsetCrumb } from './crumbs-structure-cases';
import { graphData, path, remaining, survivors, vertices } from './graph-example';
import { LONG_LIST } from './list-runs';
import { SORTS, sortingRecording } from './sorting-runs';

/**
 * Runs from the visualiser rewrite's 0b to 0e specs and the graph editor example, each listed once and named for
 * e2e/fixtures/visualiser-steps/: the topic, the data the page opens with (its share link),
 * any operations first run to their end on the same page (`before`), and the operation recorded. `from` names the
 * related spec files. Then each crumbs template on each of 0f's inputs.
 *
 * The visualiser list was made by logging every open and Run the 0b to 0e specs (sorting-*, linked-list-append,
 * -prepend, -insert, -delete, -search and -long, bst-* and avl-*) made against today's build. A Run the page refuses
 * (an index past the end, a delete on an empty list) starts no run, so it isn't a case. avl-frames.spec.ts watches
 * its runs at 1×; the runs are the same, and are recorded at 5× like the rest.
 */

export type VisualiserTopic = 'sorting-algorithms' | 'linked-lists' | 'binary-search-trees' | 'avl-trees' | 'graphs';

/** An operation as the page names it: the engine command and the values typed into its boxes. */
export interface VisualiserOperation {
  command: string;
  args: (number | string)[];
}

export interface VisualiserCase {
  topic: VisualiserTopic;
  /** The recording's file name, under e2e/fixtures/visualiser-steps/<topic>/. */
  name: string;
  /** The values the page opens with, in its share link (a tree's in preorder); [] opens it empty. */
  data: number[];
  /** Operations run to their end, one after another, on the same page before the recorded one. */
  before: VisualiserOperation[];
  operation: VisualiserOperation;
  /** Related spec files (without .spec.ts). */
  from: string[];
}

const op = (command: string, ...args: (number | string)[]): VisualiserOperation => ({ command, args });

const casesOf =
  (topic: VisualiserTopic) =>
  (name: string, data: readonly number[], operation: VisualiserOperation, from: string[], before: VisualiserOperation[] = []): VisualiserCase => ({
    topic,
    name,
    data: [...data],
    before,
    operation,
    from,
  });

/** A name as a file name: lower case, each run of other characters a hyphen. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-');

/** 50 at the root, 30 and 70 under it, 20, 40, 60 and 80 under those: the full tree of 7 the tree specs share. */
const FULL_7 = [50, 30, 20, 40, 70, 60, 80];

const sorting = casesOf('sorting-algorithms');

/**
 * Every sort on every input of e2e/fixtures/sorting-runs/every-input.json, replayed by visualiser-parity.spec.ts
 * (the 30-value list is also exercised by sorting-long-list.spec.ts, and sorting-values.spec.ts sorts the mixed
 * list with bubble too).
 */
const EVERY_INPUT = Object.entries(sortingRecording().inputs).flatMap(([input, values]) =>
  SORTS.map((sort) =>
    sorting(`${sort}-${slug(input)}`, values, op(sort), [
      'visualiser-parity',
      ...(input === 'long' ? ['sorting-long-list'] : []),
      ...(sort === 'bubble' && input === 'mixed' ? ['sorting-values'] : []),
    ]),
  ),
);

const SORTING: VisualiserCase[] = [
  ...EVERY_INPUT,
  sorting('bubble-on-30-10-20-40', [30, 10, 20, 40], op('bubble'), ["sorting-along-the-way"]),
  sorting('bubble-on-10-20-30-40', [10, 20, 30, 40], op('bubble'), ["sorting-along-the-way"]),
  sorting('insertion-on-30-10-40-20', [30, 10, 40, 20], op('insertion'), ["sorting-along-the-way"]),
  sorting('selection-on-30-10-40-20', [30, 10, 40, 20], op('selection'), ["sorting-along-the-way"]),
  sorting('selection-on-10-30-20', [10, 30, 20], op('selection'), ["sorting-along-the-way"]),
  sorting('merge-on-30-10-40-20', [30, 10, 40, 20], op('merge'), ["sorting-along-the-way"]),
  sorting('quick-on-30-40-10-50-20', [30, 40, 10, 50, 20], op('quick'), ["sorting-quick-sort"]),
  sorting('add-40-on-30-10-20', [30, 10, 20], op('append', "40"), ["sorting-values"]),
  sorting('add-40-50-60-on-30-10-20', [30, 10, 20], op('append', "40 50 60"), ["sorting-values"]),
  sorting('add-40-comma-50-comma-60-on-30-10-20', [30, 10, 20], op('append', "40,50,60"), ["sorting-values"]),
  sorting('add-40-comma-space-50-on-30-10-20', [30, 10, 20], op('append', "40, 50"), ["sorting-values"]),
  sorting('add-10-on-30-10-20', [30, 10, 20], op('append', "10"), ["sorting-values"]),
  sorting('add-0-on-30-10-20', [30, 10, 20], op('append', "0"), ["sorting-values"]),
  sorting('remove-40-on-30-10-40-20', [30, 10, 40, 20], op('delete', "40"), ["sorting-values"]),
  sorting('remove-40-10-on-30-10-40-20', [30, 10, 40, 20], op('delete', "40 10"), ["sorting-values"]),
  sorting('remove-30-on-30-10-30-20-30', [30, 10, 30, 20, 30], op('delete', "30"), ["sorting-values"]),
  sorting('remove-55-on-30-10-20', [30, 10, 20], op('delete', "55"), ["sorting-values"]),
  sorting('remove-10-20-30-on-30-10-20', [30, 10, 20], op('delete', "10 20 30"), ["sorting-values"]),
  sorting('bubble-on-30-10-20', [30, 10, 20], op('bubble'), ["sorting-values"]),
  sorting('add-15-5-on-30-10-20-after-bubble', [30, 10, 20], op('append', "15 5"), ["sorting-values"], [op('bubble')]),
  sorting('bubble-on-40-10-60-30-50-20-after-bubble', [40, 10, 60, 30, 50, 20], op('bubble'), ["sorting-values"], [op('bubble')]),
  sorting('add-25-5-on-30-10-20-after-bubble', [30, 10, 20], op('append', "25 5"), ["sorting-values"], [op('bubble')]),
  sorting('insertion-on-30-10-20-after-bubble-then-add-25-5', [30, 10, 20], op('insertion'), ["sorting-values"], [op('bubble'), op('append', "25 5")]),
];

const list = casesOf('linked-lists');
const LINKED_LIST: VisualiserCase[] = [
  list('append-40-on-empty', [], op('append', 40), ["linked-list-append"]),
  list('append-40-on-10-20-30', [10, 20, 30], op('append', 40), ["linked-list-append"]),
  list('append-40-on-long-list', LONG_LIST, op('append', 40), ["linked-list-append", "linked-list-long"]),
  list('delete-0-on-10-20-30', [10, 20, 30], op('delete', 0), ["linked-list-delete"]),
  list('delete-2-on-10-20-30-40', [10, 20, 30, 40], op('delete', 2), ["linked-list-delete"]),
  list('delete-2-on-10-20-30', [10, 20, 30], op('delete', 2), ["linked-list-delete"]),
  list('delete-0-on-10', [10], op('delete', 0), ["linked-list-delete"]),
  list('insert-5-at-0-on-empty', [], op('insert', 5, 0), ["linked-list-insert"]),
  list('insert-5-at-0-on-10-20-30', [10, 20, 30], op('insert', 5, 0), ["linked-list-insert"]),
  list('insert-15-at-2-on-10-20-30-40', [10, 20, 30, 40], op('insert', 15, 2), ["linked-list-insert"]),
  list('insert-40-at-3-on-10-20-30', [10, 20, 30], op('insert', 40, 3), ["linked-list-insert"]),
  list('prepend-1-on-long-list', LONG_LIST, op('prepend', 1), ["linked-list-long", "linked-list-prepend"]),
  list('insert-15-at-0-on-long-list', LONG_LIST, op('insert', 15, 0), ["linked-list-long"]),
  list('insert-15-at-10-on-long-list', LONG_LIST, op('insert', 15, 10), ["linked-list-long"]),
  list('insert-15-at-20-on-long-list', LONG_LIST, op('insert', 15, 20), ["linked-list-long"]),
  list('delete-0-on-long-list', LONG_LIST, op('delete', 0), ["linked-list-long"]),
  list('delete-10-on-long-list', LONG_LIST, op('delete', 10), ["linked-list-long"]),
  list('delete-19-on-long-list', LONG_LIST, op('delete', 19), ["linked-list-long"]),
  list('search-35-on-long-list', LONG_LIST, op('search', 35), ["linked-list-long"]),
  list('search-99-on-long-list', LONG_LIST, op('search', 99), ["linked-list-long"]),
  list('prepend-5-on-empty', [], op('prepend', 5), ["linked-list-prepend"]),
  list('prepend-5-on-10-20-30', [10, 20, 30], op('prepend', 5), ["linked-list-prepend"]),
  list('search-20-on-10-20-30', [10, 20, 30], op('search', 20), ["linked-list-search"]),
  list('search-10-on-10-20-30', [10, 20, 30], op('search', 10), ["linked-list-search"]),
  list('search-20-on-10-20-30-20-40', [10, 20, 30, 20, 40], op('search', 20), ["linked-list-search"]),
  list('search-99-on-10-20-30', [10, 20, 30], op('search', 99), ["linked-list-search"]),
  list('search-20-on-empty', [], op('search', 20), ["linked-list-search"]),
];

const bst = casesOf('binary-search-trees');
const BST: VisualiserCase[] = [
  bst('delete-20-on-full-7', FULL_7, op('delete', 20), ["bst-delete"]),
  bst('delete-80-on-full-7', FULL_7, op('delete', 80), ["bst-delete"]),
  bst('delete-30-on-50-30-20-70', [50, 30, 20, 70], op('delete', 30), ["bst-delete"]),
  bst('delete-70-on-50-30-70-80', [50, 30, 70, 80], op('delete', 70), ["bst-delete"]),
  bst('delete-30-on-full-7', FULL_7, op('delete', 30), ["bst-delete"]),
  bst('delete-50-on-full-7', FULL_7, op('delete', 50), ["bst-delete"]),
  bst('delete-50-on-50-30-70-60-65-80', [50, 30, 70, 60, 65, 80], op('delete', 50), ["bst-delete"]),
  bst('delete-50-on-50', [50], op('delete', 50), ["bst-delete"]),
  bst('delete-50-on-50-30-20', [50, 30, 20], op('delete', 50), ["bst-delete"]),
  bst('delete-50-on-50-70-80', [50, 70, 80], op('delete', 50), ["bst-delete"]),
  bst('delete-45-on-full-7', FULL_7, op('delete', 45), ["bst-delete"]),
  bst('delete-15-on-full-7', FULL_7, op('delete', 15), ["bst-delete"]),
  bst('delete-10-on-empty', [], op('delete', 10), ["bst-delete"]),
  bst('insert-50-on-empty', [], op('insert', 50), ["bst-insert"]),
  bst('insert-30-on-50', [50], op('insert', 30), ["bst-insert"]),
  bst('insert-70-on-50', [50], op('insert', 70), ["bst-insert"]),
  bst('insert-15-on-full-7', FULL_7, op('insert', 15), ["bst-insert"]),
  bst('insert-85-on-full-7', FULL_7, op('insert', 85), ["bst-insert"]),
  bst('insert-35-on-full-7', FULL_7, op('insert', 35), ["bst-insert"]),
  bst('insert-40-on-full-7', FULL_7, op('insert', 40), ["bst-insert"]),
  bst('insert-20-on-full-7', FULL_7, op('insert', 20), ["bst-insert"]),
  bst('insert-50-on-full-7', FULL_7, op('insert', 50), ["bst-insert"]),
  bst('insert-99-on-chain', CHAIN_VALUES, op('insert', 99), ["bst-long"]),
  bst('delete-5-on-chain', CHAIN_VALUES, op('delete', 5), ["bst-long"]),
  bst('delete-96-on-chain', CHAIN_VALUES, op('delete', 96), ["bst-long"]),
  bst('rotate-left-47-on-chain', CHAIN_VALUES, op('rotateLeft', 47), ["bst-long"]),
  bst('postorder-on-chain', CHAIN_VALUES, op('postorderTraversal'), ["bst-long"]),
  bst('insert-94-on-wide', WIDE_VALUES, op('insert', 94), ["bst-long"]),
  bst('delete-48-on-wide', WIDE_VALUES, op('delete', 48), ["bst-long"]),
  bst('delete-3-on-wide', WIDE_VALUES, op('delete', 3), ["bst-long"]),
  bst('rotate-right-48-on-wide', WIDE_VALUES, op('rotateRight', 48), ["bst-long"]),
  bst('preorder-on-wide', WIDE_VALUES, op('preorderTraversal'), ["bst-long"]),
  bst('rotate-left-50-on-full-7', FULL_7, op('rotateLeft', 50), ["bst-rotate"]),
  bst('rotate-left-50-on-50-30-70-80', [50, 30, 70, 80], op('rotateLeft', 50), ["bst-rotate"]),
  bst('rotate-left-30-on-full-7', FULL_7, op('rotateLeft', 30), ["bst-rotate"]),
  bst('rotate-left-30-on-50-30-20-40-35-70', [50, 30, 20, 40, 35, 70], op('rotateLeft', 30), ["bst-rotate"]),
  bst('rotate-left-70-on-full-7', FULL_7, op('rotateLeft', 70), ["bst-rotate"]),
  bst('rotate-left-70-on-50-30-70-60-80-75', [50, 30, 70, 60, 80, 75], op('rotateLeft', 70), ["bst-rotate"]),
  bst('rotate-left-40-on-50-30-20-40-45-42-70', [50, 30, 20, 40, 45, 42, 70], op('rotateLeft', 40), ["bst-rotate"]),
  bst('rotate-right-50-on-full-7', FULL_7, op('rotateRight', 50), ["bst-rotate"]),
  bst('rotate-right-50-on-50-30-20-70', [50, 30, 20, 70], op('rotateRight', 50), ["bst-rotate"]),
  bst('rotate-right-70-on-full-7', FULL_7, op('rotateRight', 70), ["bst-rotate"]),
  bst('rotate-right-70-on-50-30-70-60-65-80', [50, 30, 70, 60, 65, 80], op('rotateRight', 70), ["bst-rotate"]),
  bst('rotate-right-30-on-full-7', FULL_7, op('rotateRight', 30), ["bst-rotate"]),
  bst('rotate-right-30-on-50-30-20-25-40-70', [50, 30, 20, 25, 40, 70], op('rotateRight', 30), ["bst-rotate"]),
  bst('rotate-right-60-on-50-30-70-60-55-80', [50, 30, 70, 60, 55, 80], op('rotateRight', 60), ["bst-rotate"]),
  bst('rotate-left-45-on-full-7', FULL_7, op('rotateLeft', 45), ["bst-rotate"]),
  bst('rotate-right-45-on-full-7', FULL_7, op('rotateRight', 45), ["bst-rotate"]),
  bst('rotate-left-20-on-full-7', FULL_7, op('rotateLeft', 20), ["bst-rotate"]),
  bst('rotate-right-80-on-full-7', FULL_7, op('rotateRight', 80), ["bst-rotate"]),
  bst('rotate-left-30-on-50-30-20', [50, 30, 20], op('rotateLeft', 30), ["bst-rotate"]),
  bst('rotate-right-70-on-50-30-70-80', [50, 30, 70, 80], op('rotateRight', 70), ["bst-rotate"]),
  bst('rotate-left-50-on-empty', [], op('rotateLeft', 50), ["bst-rotate"]),
  bst('rotate-right-50-on-empty', [], op('rotateRight', 50), ["bst-rotate"]),
  bst('inorder-on-full-7', FULL_7, op('inorderTraversal'), ["bst-traversal"]),
  bst('inorder-on-50', [50], op('inorderTraversal'), ["bst-traversal"]),
  bst('inorder-on-empty', [], op('inorderTraversal'), ["bst-traversal"]),
  bst('preorder-on-full-7', FULL_7, op('preorderTraversal'), ["bst-traversal"]),
  bst('preorder-on-50', [50], op('preorderTraversal'), ["bst-traversal"]),
  bst('preorder-on-empty', [], op('preorderTraversal'), ["bst-traversal"]),
  bst('postorder-on-full-7', FULL_7, op('postorderTraversal'), ["bst-traversal"]),
  bst('postorder-on-50', [50], op('postorderTraversal'), ["bst-traversal"]),
  bst('postorder-on-empty', [], op('postorderTraversal'), ["bst-traversal"]),
];

const avl = casesOf('avl-trees');
const AVL: VisualiserCase[] = [
  avl('delete-40-on-30-20-10-25-40', [30, 20, 10, 25, 40], op('delete', 40), ["avl-delete-rebalance"]),
  avl('delete-40-on-30-10-20-40', [30, 10, 20, 40], op('delete', 40), ["avl-delete-rebalance"]),
  avl('delete-40-on-30-20-10-40', [30, 20, 10, 40], op('delete', 40), ["avl-delete-rebalance"]),
  avl('delete-10-on-20-10-30-40', [20, 10, 30, 40], op('delete', 10), ["avl-delete-rebalance"]),
  avl('delete-10-on-20-10-30-25-40', [20, 10, 30, 25, 40], op('delete', 10), ["avl-delete-rebalance"]),
  avl('delete-10-on-20-10-40-30', [20, 10, 40, 30], op('delete', 10), ["avl-delete-rebalance"]),
  avl('delete-10-on-50-20-10-30-40-70-60-80-90', [50, 20, 10, 30, 40, 70, 60, 80, 90], op('delete', 10), ["avl-delete-rebalance"]),
  avl('delete-60-on-40-25-15-10-5-20-35-30-55-50-45-60', [40, 25, 15, 10, 5, 20, 35, 30, 55, 50, 45, 60], op('delete', 60), ["avl-delete-rebalance"]),
  avl('delete-20-on-full-7', FULL_7, op('delete', 20), ["avl-delete"]),
  avl('delete-80-on-full-7', FULL_7, op('delete', 80), ["avl-delete"]),
  avl('delete-40-on-full-7', FULL_7, op('delete', 40), ["avl-delete"]),
  avl('delete-30-on-50-30-20-70-60-80', [50, 30, 20, 70, 60, 80], op('delete', 30), ["avl-delete"]),
  avl('delete-30-on-50-30-40-70-60-80', [50, 30, 40, 70, 60, 80], op('delete', 30), ["avl-delete"]),
  avl('delete-50-on-50', [50], op('delete', 50), ["avl-delete"]),
  avl('delete-50-on-50-30', [50, 30], op('delete', 50), ["avl-delete"]),
  avl('delete-50-on-50-70', [50, 70], op('delete', 50), ["avl-delete"]),
  avl('delete-30-on-full-7', FULL_7, op('delete', 30), ["avl-delete", "avl-frames"]),
  avl('delete-50-on-full-7', FULL_7, op('delete', 50), ["avl-delete"]),
  avl('delete-50-on-50-30-20-40-70-60-65-80', [50, 30, 20, 40, 70, 60, 65, 80], op('delete', 50), ["avl-delete"]),
  avl('delete-45-on-full-7', FULL_7, op('delete', 45), ["avl-delete"]),
  avl('delete-15-on-full-7', FULL_7, op('delete', 15), ["avl-delete"]),
  avl('delete-10-on-empty', [], op('delete', 10), ["avl-delete"]),
  avl('insert-5-on-40-20-10-30-50', [40, 20, 10, 30, 50], op('insert', 5), ["avl-frames", "avl-insert-rebalance"]),
  avl('insert-10-on-30-20', [30, 20], op('insert', 10), ["avl-frames", "avl-heights", "avl-insert-rebalance"]),
  avl('insert-60-on-20-10-40-30-50', [20, 10, 40, 30, 50], op('insert', 60), ["avl-frames", "avl-insert-rebalance"]),
  avl('insert-30-on-10-20', [10, 20], op('insert', 30), ["avl-frames", "avl-heights", "avl-insert-rebalance"]),
  avl('insert-5-on-30-20-after-insert-10', [30, 20], op('insert', 5), ["avl-heights"], [op('insert', 10)]),
  avl('insert-15-on-30-20-after-insert-10-then-insert-5', [30, 20], op('insert', 15), ["avl-heights"], [op('insert', 10), op('insert', 5)]),
  avl('insert-3-on-30-20-after-insert-10-then-insert-5-then-insert-15', [30, 20], op('insert', 3), ["avl-heights"], [op('insert', 10), op('insert', 5), op('insert', 15)]),
  avl('delete-3-on-30-20-after-insert-10-then-insert-5-then-insert-15-then-insert-3', [30, 20], op('delete', 3), ["avl-heights"], [op('insert', 10), op('insert', 5), op('insert', 15), op('insert', 3)]),
  avl('insert-35-on-10-20-after-insert-30', [10, 20], op('insert', 35), ["avl-heights"], [op('insert', 30)]),
  avl('insert-25-on-10-20-after-insert-30-then-insert-35', [10, 20], op('insert', 25), ["avl-heights"], [op('insert', 30), op('insert', 35)]),
  avl('insert-40-on-10-20-after-insert-30-then-insert-35-then-insert-25', [10, 20], op('insert', 40), ["avl-heights"], [op('insert', 30), op('insert', 35), op('insert', 25)]),
  avl('delete-40-on-10-20-after-insert-30-then-insert-35-then-insert-25-then-insert-40', [10, 20], op('delete', 40), ["avl-heights"], [op('insert', 30), op('insert', 35), op('insert', 25), op('insert', 40)]),
  avl('insert-20-on-30-10', [30, 10], op('insert', 20), ["avl-insert-double-rotation"]),
  avl('insert-25-on-50-30-20-70-60-80', [50, 30, 20, 70, 60, 80], op('insert', 25), ["avl-insert-double-rotation"]),
  avl('insert-35-on-50-30-20-40-70', [50, 30, 20, 40, 70], op('insert', 35), ["avl-insert-double-rotation"]),
  avl('insert-45-on-50-30-20-40-70', [50, 30, 20, 40, 70], op('insert', 45), ["avl-insert-double-rotation"]),
  avl('insert-20-on-10-30', [10, 30], op('insert', 20), ["avl-insert-double-rotation"]),
  avl('insert-75-on-50-30-20-40-70-80', [50, 30, 20, 40, 70, 80], op('insert', 75), ["avl-insert-double-rotation"]),
  avl('insert-55-on-50-30-70-60-80', [50, 30, 70, 60, 80], op('insert', 55), ["avl-insert-double-rotation"]),
  avl('insert-65-on-50-30-70-60-80', [50, 30, 70, 60, 80], op('insert', 65), ["avl-insert-double-rotation"]),
  avl('insert-10-on-50-30-20-70-60-80', [50, 30, 20, 70, 60, 80], op('insert', 10), ["avl-insert-rebalance"]),
  avl('insert-5-on-50-30-20-10-40-70-60-80-90', [50, 30, 20, 10, 40, 70, 60, 80, 90], op('insert', 5), ["avl-insert-rebalance"]),
  avl('insert-90-on-50-30-20-40-70-80', [50, 30, 20, 40, 70, 80], op('insert', 90), ["avl-insert-rebalance"]),
  avl('insert-50-on-empty', [], op('insert', 50), ["avl-insert"]),
  avl('insert-30-on-50', [50], op('insert', 30), ["avl-insert"]),
  avl('insert-70-on-50', [50], op('insert', 70), ["avl-insert"]),
  avl('insert-15-on-full-7', FULL_7, op('insert', 15), ["avl-insert"]),
  avl('insert-85-on-full-7', FULL_7, op('insert', 85), ["avl-insert"]),
  avl('insert-40-on-full-7', FULL_7, op('insert', 40), ["avl-insert"]),
  avl('insert-50-on-full-7', FULL_7, op('insert', 50), ["avl-insert"]),
  avl('insert-4-on-tall', TALL_VALUES, op('insert', 4), ["avl-long"]),
  avl('delete-99-on-tall', TALL_VALUES, op('delete', 99), ["avl-long"]),
  avl('delete-63-on-tall', TALL_VALUES, op('delete', 63), ["avl-long"]),
  avl('inorder-on-tall', TALL_VALUES, op('inorderTraversal'), ["avl-long"]),
  avl('insert-94-on-wide', WIDE_VALUES, op('insert', 94), ["avl-long"]),
  avl('delete-48-on-wide', WIDE_VALUES, op('delete', 48), ["avl-long"]),
  avl('delete-3-on-wide', WIDE_VALUES, op('delete', 3), ["avl-long"]),
  avl('postorder-on-wide', WIDE_VALUES, op('postorderTraversal'), ["avl-long"]),
  avl('inorder-on-full-7', FULL_7, op('inorderTraversal'), ["avl-traversal"]),
  avl('inorder-on-50', [50], op('inorderTraversal'), ["avl-traversal"]),
  avl('inorder-on-empty', [], op('inorderTraversal'), ["avl-traversal"]),
  avl('preorder-on-full-7', FULL_7, op('preorderTraversal'), ["avl-traversal"]),
  avl('preorder-on-50', [50], op('preorderTraversal'), ["avl-traversal"]),
  avl('preorder-on-empty', [], op('preorderTraversal'), ["avl-traversal"]),
  avl('postorder-on-full-7', FULL_7, op('postorderTraversal'), ["avl-traversal"]),
  avl('postorder-on-50', [50], op('postorderTraversal'), ["avl-traversal"]),
  avl('postorder-on-empty', [], op('postorderTraversal'), ["avl-traversal"]),
];

// Keep the worked example on one page so an edit also tests the result of its predecessors.
const graph = casesOf('graphs');
const start = graphData(vertices, path);
const connect = op('addEdge', 5, 12);
const remove = op('delete', 5);
const reinsert = op('insert', 5);
const GRAPHS = [
  graph('add-edge-5-12', start, connect, ['graphs']),
  graph('delete-5-with-three-edges', start, remove, ['graphs'], [connect]),
  graph('reinsert-5', start, reinsert, ['graphs'], [connect, remove]),
  graph('delete-edge-17-12', start, op('deleteEdge', 17, 12), ['graphs'], [connect, remove, reinsert]),
  graph('delete-isolated-2', graphData(survivors, remaining), op('delete', 2), ['graphs']),
  graph('insert-0-on-empty', graphData([], []), op('insert', 0), ['graphs']),
];

export const VISUALISER_CASES: VisualiserCase[] = [...SORTING, ...LINKED_LIST, ...BST, ...AVL, ...GRAPHS];

const SORTING_CASES_FILE = 'crumbs-sorting-cases.ts';
const STRUCTURE_CASES_FILE = 'crumbs-structure-cases.ts';

/**
 * Each crumbs template on each input of 0f's case files (crumbs-sorting-cases.ts and crumbs-structure-cases.ts),
 * served as the 0f specs serve it, plus the Index drift order crumbs-list-counts.spec.ts steps through (DRIFT_26's
 * costly order, from crumbs-list-fixtures.ts).
 */
export const CRUMBS_CASES: CrumbsCase[] = [
  ...QUICKSORT_CASES.map(({ name, values }) => ({ name: `quicksort-${slug(name)}`, crumb: quicksortCrumb(values), from: `${SORTING_CASES_FILE} QUICKSORT_CASES "${name}"` })),
  { name: 'quicksort-crumb-12-start', crumb: quicksortCrumb(QUICKSORT_EXISTING.values), from: `${SORTING_CASES_FILE} QUICKSORT_EXISTING` },
  { name: 'quicksort-step-card-run', crumb: quicksortCrumb(STEP_CARD_RUN.values), from: `${SORTING_CASES_FILE} STEP_CARD_RUN` },
  ...[...BUBBLE_CASES, BUBBLE_ONE].map(({ name, values, passes }) => ({ name: `bubble-${slug(name)}`, crumb: bubbleCrumb(values, passes), from: `${SORTING_CASES_FILE} BUBBLE_CASES "${name}"` })),
  // crumbs-sort-counts.spec.ts serves crumb #21's start with 5 target passes.
  { name: 'bubble-crumb-21-start', crumb: bubbleCrumb(BUBBLE_EXISTING.values, 5), from: `${SORTING_CASES_FILE} BUBBLE_EXISTING` },
  ...INSERTION_MERGE_CASES.map(({ name, values }) => ({ name: `insertion-merge-${slug(name)}`, crumb: insertionMergeCrumb(values), from: `${SORTING_CASES_FILE} INSERTION_MERGE_CASES "${name}"` })),
  { name: 'insertion-merge-crumb-22-start', crumb: insertionMergeCrumb(INSERTION_MERGE_EXISTING.values), from: `${SORTING_CASES_FILE} INSERTION_MERGE_EXISTING` },
  ...AVL_CASES.map(({ name, values }) => ({ name: `avl-${slug(name)}`, crumb: avlCrumb(values), from: `${STRUCTURE_CASES_FILE} AVL_CASES "${name}"` })),
  ...FORCED_CASES.map(({ name, crumb }) => ({ name: `forced-order-${slug(name)}`, crumb, from: `${STRUCTURE_CASES_FILE} FORCED_CASES "${name}"` })),
  ...UPSET_CASES.map(({ name, values }) => ({ name: `upset-${slug(name)}`, crumb: upsetCrumb(values), from: `${STRUCTURE_CASES_FILE} UPSET_CASES "${name}"` })),
  ...DRIFT_CASES.map(({ name, start, final, operations, listed }) => ({
    name: `index-drift-${slug(name)}`,
    crumb: driftCrumb(start, final),
    operations: { list: operations, listed },
    from: `${STRUCTURE_CASES_FILE} DRIFT_CASES "${name}"`,
  })),
  {
    name: 'index-drift-crumb-26-costly',
    crumb: DRIFT_26.crumb,
    operations: { list: DRIFT_26.costly.operations, listed: DRIFT_26.costly.listed },
    from: 'crumbs-list-fixtures.ts DRIFT_26 costly (the order crumbs-list-counts.spec.ts steps through)',
  },
];
