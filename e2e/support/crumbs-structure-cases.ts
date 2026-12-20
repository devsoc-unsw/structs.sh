import type { ListOperation } from './crumbs-list-fixtures';
import type { AvlRotationsCrumb, ForcedOrderCrumb, IndexDriftCrumb, UpsetCrumb } from './crumbs-shapes';
import { AVL_23, UPSET_25 } from './crumbs-tree-fixtures';
import type { Scored } from './crumbs-template-page';

/**
 * Inputs for the tree and list crumbs that reach every branch that counts something (visualiser rewrite 0f),
 * each counted by hand with the rules in crumbs-tree-fixtures.ts and crumbs-list-fixtures.ts, then checked against
 * today's build. A tree is given as its preorder: inserting a preorder into an empty BST rebuilds the same tree,
 * and the stage must draw it at rest in today's layout (`restingTree` in tree-notation.ts). Score comes from the
 * crumbs evaluator, not from the stage's animation; for every input below the two agree, repeated keys included
 * (both count the node a repeated key stops on as passed, and neither adds it).
 */

export interface AvlCase {
  name: string;
  values: readonly number[];
  rotations: number;
  /** The final AVL tree's preorder. */
  tree: readonly number[];
  why: string;
}

export const avlCrumb = (values: readonly number[]): AvlRotationsCrumb => ({
  number: 94,
  template: 'avl-most-rotations',
  values: [...values],
  fixed: [],
  goal: 99,
});

/** A single rotation (LL, RR) counts 1 and a double (LR, RL) counts 2. Score is the rotations, always solved. */
export const AVL_CASES: readonly AvlCase[] = [
  { name: 'no rotation', values: [2, 1, 3], rotations: 0, tree: [2, 1, 3], why: '1 and 3 go either side of 2, which stays balanced' },
  { name: 'a single left-left', values: [3, 2, 1], rotations: 1, tree: [2, 1, 3], why: '1 leaves 3 two deep on the left of its left child: rotate right at 3' },
  { name: 'a single right-right', values: [1, 2, 3], rotations: 1, tree: [2, 1, 3], why: '3 leaves 1 two deep on the right of its right child: rotate left at 1' },
  { name: 'a single left-right', values: [3, 1, 2], rotations: 2, tree: [2, 1, 3], why: '2 is right of 3\'s left child 1: rotate left at 1, then right at 3' },
  { name: 'a single right-left', values: [1, 3, 2], rotations: 2, tree: [2, 1, 3], why: '2 is left of 1\'s right child 3: rotate right at 3, then left at 1' },
  { name: 'one value', values: [5], rotations: 0, tree: [5], why: 'the first key becomes the root' },
  {
    name: 'a repeated value',
    values: [3, 2, 2, 1],
    rotations: 1,
    tree: [2, 1, 3],
    why: 'the second 2 stops on the first and adds nothing, so nothing rebalances; then 1 makes a left-left at 3',
  },
  {
    name: 'the existing crumb #23 start',
    values: [5, 1, 3, 8, 6, 7, 2, 4],
    rotations: 5,
    tree: [6, 3, 1, 2, 5, 4, 8, 7],
    why: 'LR at 5 (2) gives 3(1, 5); 8, then 6 makes RL at 5 (2), giving 3(1, 6(5, 8)); 7 makes RR at 3 (1), giving 6(3(1, 5), 8(7)); 2 and 4 rotate nothing',
  },
  {
    name: 'the existing crumb #23 doubles order',
    values: AVL_23.doubles.values,
    rotations: AVL_23.doubles.rotations,
    tree: [6, 2, 1, 4, 3, 5, 8, 7],
    why: 'LR at 5 (2) gives 2(1, 5); 8, then 6 makes RL at 5 (2), giving 2(1, 6(5, 8)); 7 makes RR at 2 (1), giving 6(2(1, 5), 8(7)); 3 rotates nothing; 4 lands right of 3 under 5: LR at 5 (2), giving 6(2(1, 4(3, 5)), 8(7))',
  },
];

export interface ForcedCase {
  name: string;
  crumb: ForcedOrderCrumb;
  run: number;
  scored: Scored;
  /** The preorder of the tree the order builds. */
  tree: readonly number[];
  why: string;
}

const TARGET_24 = [6, 3, 1, 2, 5, 4, 9, 7, 8, 10];
const forced = (values: readonly number[], targetTree: readonly number[]): ForcedOrderCrumb => ({
  number: 95,
  template: 'bst-forced-order',
  values: [...values],
  targetTree: [...targetTree],
  goal: 99,
});

/** The stage builds the BST of the order. Increasing run is fixed; Score is the run when the tree is the target. */
export const FORCED_CASES: readonly ForcedCase[] = [
  {
    name: 'a solved order (crumb #24)',
    crumb: forced([6, 3, 9, 5, 1, 2, 4, 7, 8, 10], TARGET_24),
    run: 6,
    scored: { score: 6 },
    tree: TARGET_24,
    why: 'every key comes after its ancestors, so the tree is the target; run 1, 2, 4, 7, 8, 10',
  },
  {
    name: 'an unsolved order (crumb #24 start)',
    crumb: forced([3, 6, 9, 1, 2, 5, 4, 7, 8, 10], TARGET_24),
    run: 4,
    scored: { unsolved: 'That order builds a different tree from the target.' },
    tree: [3, 1, 2, 6, 5, 4, 9, 7, 8, 10],
    why: 'root 3, so the tree is 3(1(, 2), 6(5(4), 9(7(, 8), 10))), not the target; run 4, 7, 8, 10',
  },
  {
    name: 'ascending order',
    crumb: forced([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], TARGET_24),
    run: 10,
    scored: { unsolved: 'That order builds a different tree from the target.' },
    tree: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    why: 'each key goes right of the last: a path down the right',
  },
  { name: 'one value', crumb: forced([5], [5]), run: 1, scored: { score: 1 }, tree: [5], why: 'the root alone is the target' },
  {
    name: 'a repeated value',
    crumb: forced([2, 1, 3, 2], [2, 1, 3]),
    run: 2,
    scored: { score: 2 },
    tree: [2, 1, 3],
    why: 'the second 2 stops on the root and adds nothing, so the tree is the target 2(1, 3); run 1, 3',
  },
];

export interface UpsetCase {
  name: string;
  values: readonly number[];
  bst: number;
  avl: number;
  margin: number;
  scored: Scored;
  /** The final trees' preorders. */
  bstTree: readonly number[];
  avlTree: readonly number[];
  why: string;
}

export const upsetCrumb = (values: readonly number[]): UpsetCrumb => ({
  number: 96,
  template: 'upset-bst-beats-avl',
  values: [...values],
  fixed: [],
  goal: 99,
});

/** Nodes passed: each existing node an insert compares against. Margin is AVL − BST, live; solved when the BST passes fewer. */
export const UPSET_CASES: readonly UpsetCase[] = [
  {
    name: 'ascending order, where the BST passes more',
    values: [1, 2, 3, 4, 5],
    bst: 10,
    avl: 8,
    margin: -2,
    scored: { unsolved: 'BST passed 10 nodes — AVL passed 8' },
    bstTree: [1, 2, 3, 4, 5],
    avlTree: [2, 1, 4, 3, 5],
    why: 'BST 0 + 1 + 2 + 3 + 4, a path down the right; AVL 0 + 1 + 2 (rotate left at 1) + 2 + 3 (rotate left at 3); Margin shows 8 − 10 = −2',
  },
  {
    name: 'an order that builds the same tree in both',
    values: [2, 1, 3],
    bst: 2,
    avl: 2,
    margin: 0,
    scored: { unsolved: 'BST passed 2 nodes — AVL passed 2' },
    bstTree: [2, 1, 3],
    avlTree: [2, 1, 3],
    why: '0 + 1 + 1 in both, no rotation',
  },
  {
    name: 'a solved order',
    values: [3, 2, 1, 4, 5],
    bst: 6,
    avl: 8,
    margin: 2,
    scored: { score: 2 },
    bstTree: [3, 2, 1, 4, 5],
    avlTree: [2, 1, 4, 3, 5],
    why: 'BST 0 + 1 + 2 + 1 + 2; AVL 0 + 1 + 2 (rotate right at 3) + 2 + 3 (rotate left at 3)',
  },
  { name: 'one value', values: [5], bst: 0, avl: 0, margin: 0, scored: { unsolved: 'BST passed 0 nodes — AVL passed 0' }, bstTree: [5], avlTree: [5], why: 'the first key passes nothing' },
  {
    name: 'a repeated value',
    values: [2, 1, 2, 3],
    bst: 3,
    avl: 3,
    margin: 0,
    scored: { unsolved: 'BST passed 3 nodes — AVL passed 3' },
    bstTree: [2, 1, 3],
    avlTree: [2, 1, 3],
    why: 'the second 2 passes the root it stops on (1) and adds nothing, in both: 0 + 1 + 1 + 1',
  },
  {
    name: 'the existing crumb #25 start',
    values: [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9],
    bst: 42,
    avl: 38,
    margin: -4,
    scored: { unsolved: 'BST passed 42 nodes — AVL passed 38' },
    bstTree: [3, 2, 1, 13, 6, 5, 4, 8, 7, 10, 9, 12, 11, 14],
    avlTree: [8, 3, 2, 1, 6, 5, 4, 7, 11, 10, 9, 13, 12, 14],
    why: 'worked in crumbs-tree-fixtures.ts; here the exact layouts and the negative Margin',
  },
  {
    name: 'the existing crumb #25 solved order',
    values: UPSET_25.solved.values,
    bst: UPSET_25.solved.bst,
    avl: UPSET_25.solved.avl,
    margin: UPSET_25.solved.margin,
    scored: { score: UPSET_25.solved.margin },
    bstTree: [3, 2, 1, 8, 6, 4, 5, 7, 13, 10, 9, 12, 11, 14],
    avlTree: [9, 3, 2, 1, 7, 5, 4, 6, 8, 13, 11, 10, 12, 14],
    why: 'counts worked in crumbs-tree-fixtures.ts; BST 3(2(1, ), 8(6(4(, 5), 7), 13(10(9, 12(11, )), 14))); AVL rotations: RR at 8 on 14, RL at 8 on 9, LL at 13 on 6, RR at 3 on 12, RL at 10 on 11, LR at 8 on 7, LR at 6 on 5, giving 9(3(2(1, ), 7(5(4, 6), 8)), 13(11(10, 12), 14))',
  },
];

export interface DriftCase {
  name: string;
  start: readonly number[];
  operations: readonly ListOperation[];
  listed: readonly string[];
  count: number;
  walked: number;
  final: readonly number[];
  why: string;
}

/** Served with the case's final list as the target, so the try is solved and Score shows the evaluator's cost. */
export const driftCrumb = (start: readonly number[], target: readonly number[]): IndexDriftCrumb => ({
  number: 97,
  template: 'linked-list-index-drift',
  start: [...start],
  target: [...target],
  goal: 1,
});

const insert = (value: number, index: number): ListOperation => ({ kind: 'insert', value, index });
const remove = (index: number): ListOperation => ({ kind: 'delete', index });

/**
 * Nodes walked: each node `curr` is placed on or moved to. insert(v, i) walks min(i, length) (none at index 0);
 * delete(i) walks i + 1. Cost is operations + nodes walked.
 */
export const DRIFT_CASES: readonly DriftCase[] = [
  { name: 'insert at 0 into a list with nodes', start: [1, 2, 3], operations: [insert(9, 0)], listed: ['insert(9, 0)'], count: 1, walked: 0, final: [9, 1, 2, 3], why: 'the new head needs no walk' },
  { name: 'insert in the middle', start: [1, 2, 3], operations: [insert(9, 1)], listed: ['insert(9, 1)'], count: 1, walked: 1, final: [1, 9, 2, 3], why: 'curr starts on 1 and stops there' },
  { name: 'insert at the end', start: [1, 2, 3], operations: [insert(9, 3)], listed: ['insert(9, 3)'], count: 1, walked: 3, final: [1, 2, 3, 9], why: 'index 3 is the length: curr walks 1, 2, 3' },
  { name: 'insert past the end', start: [1, 2, 3], operations: [insert(9, 5)], listed: ['insert(9, 5)'], count: 1, walked: 3, final: [1, 2, 3, 9], why: 'index 5 walks only the 3 nodes there are, then appends' },
  { name: 'delete(0) with nodes after it', start: [1, 2, 3, 4], operations: [remove(0)], listed: ['delete(0)'], count: 1, walked: 1, final: [2, 3, 4], why: 'curr is placed on the head' },
  { name: 'delete(1)', start: [1, 2, 3, 4], operations: [remove(1)], listed: ['delete(1)'], count: 1, walked: 2, final: [1, 3, 4], why: 'curr on 1, then its own first move to 2, which also lights it' },
  { name: 'delete in the middle', start: [1, 2, 3, 4], operations: [remove(2)], listed: ['delete(2)'], count: 1, walked: 3, final: [1, 2, 4], why: 'curr on 1, moves to 2, then prev and curr advance together to 3' },
  { name: 'delete the last node', start: [1, 2, 3, 4], operations: [remove(3)], listed: ['delete(3)'], count: 1, walked: 4, final: [1, 2, 3], why: 'curr walks 1, 2, 3, 4' },
  {
    name: 'delete to an empty list, then insert into it',
    start: [1, 2],
    operations: [remove(0), remove(0), insert(9, 0)],
    listed: ['delete(0)', 'delete(0)', 'insert(9, 0)'],
    count: 3,
    walked: 2,
    final: [9],
    why: 'each delete(0) walks 1; the insert into the empty list walks none',
  },
];
