import type { Page } from '@playwright/test';
import { BstPage, checkRun, describeTreeRun, WIDE_VALUES, type BstOperation, type Comparison, type TreeShown } from './bst-runs';
import type { Bst, TreeView } from './tree-notation';
import type { TreeStep } from './tree-steps';
import type { DetailedVisualiserPage } from './visualiser-details';

/** How an AVL tree operation reads in failure messages: `/visualiser/avl-trees [20, 10, 30] (preorder), delete(20)`. */
export const describeAvlRun = (preorder: number[], operation: BstOperation, extra = ''): string => describeTreeRun('avl-trees', preorder, operation, extra);

/** The AVL tree visualiser: `BstPage` on /visualiser/avl-trees, which draws with the same tree parts. */
export class AvlPage extends BstPage {
  constructor(page: Page, visualiser: DetailedVisualiserPage) {
    super(page, visualiser, 'avl-trees');
  }
}

/** A tree rebuilt from where its nodes are drawn: left to right is in order, and each slice's highest node is its root. */
interface DrawnTree {
  value: number;
  left?: DrawnTree;
  right?: DrawnTree;
}

const rebuild = (nodes: { value: number; column: number; depth: number }[]): DrawnTree | undefined => {
  if (!nodes.length) return undefined;
  const top = nodes.reduce((highest, node) => (node.depth < highest.depth ? node : highest));
  const at = nodes.indexOf(top);
  return { value: top.value, left: rebuild(nodes.slice(0, at)), right: rebuild(nodes.slice(at + 1)) };
};

const heightOf = (tree?: DrawnTree): number => (tree ? 1 + Math.max(heightOf(tree.left), heightOf(tree.right)) : 0);

/** Each node whose subtrees differ in height by more than 1, as `value (left height h, right height h)`. */
const unbalanced = (tree?: DrawnTree): string[] => {
  if (!tree) return [];
  const [left, right] = [heightOf(tree.left), heightOf(tree.right)];
  return [...(Math.abs(left - right) > 1 ? [`${tree.value} (left height ${left}, right height ${right})`] : []), ...unbalanced(tree.left), ...unbalanced(tree.right)];
};

const inorderOf = (tree?: Bst): number[] => (tree ? [...inorderOf(tree.left), tree.value, ...inorderOf(tree.right)] : []);

/** The values drawn, read left to right, and the drawn nodes out of AVL balance, read from `view` (a tree at rest). */
const drawnAvl = (view: TreeView): { inOrder: number[]; unbalanced: string[] } => {
  const nodes = view.nodes.map((node) => ({ value: Number(node.value), column: node.column, depth: node.depth })).sort((p, q) => p.column - q.column);
  return { inOrder: nodes.map((node) => node.value), unbalanced: unbalanced(rebuild(nodes)) };
};

/**
 * `checkRun`, then two checks on the tree drawn after the last step: read left to right it holds the values of
 * `after` in order (the values expected, sorted), and it is a valid AVL tree, every node's subtrees differing in
 * height by at most 1. Its exact layout is checked by `BstPage.stepThrough`.
 */
export const checkAvlRun = (steps: TreeStep[], expected: [TreeShown, string][], after: Bst | undefined, context: string): Comparison[] => {
  const last = steps.at(-1);
  const drawn = last ? drawnAvl(last.view) : { inOrder: ['(no steps)'], unbalanced: ['(no steps)'] };
  const ended = `${context}, after the last step, the tree drawn at rest`;
  return [
    ...checkRun(steps, expected, context),
    { actual: drawn.inOrder, expected: inorderOf(after), message: `${ended}: its values read left to right should be the values expected, in ascending order` },
    {
      actual: drawn.unbalanced,
      expected: [],
      message: `${ended} should be a valid AVL tree, every node's left and right subtrees differing in height by at most 1; received each node out of balance`,
    },
  ];
};

/**
 * A minimal AVL tree of height 7 (a Fibonacci tree: each node's left subtree one taller than its right), the 33
 * multiples of 3 from 3 to 99 in preorder: 63 at the root, 3 at the bottom left, six levels below it.
 */
export const TALL_VALUES = [
  63, 39, 24, 15, 9, 6, 3, 12, 21, 18, 33, 30, 27, 36, 54, 48, 45, 42, 51, 60, 57, 87, 78, 72, 69, 66, 75, 84, 81, 96, 93, 90, 99,
];

/** One long run: on which tree, the operation, and the tree it leaves. Named as in e2e/fixtures/tree-runs/avl-long.json. */
export interface LongAvlRun {
  name: string;
  /** The tree's values in preorder (TALL_VALUES or WIDE_VALUES). */
  values: number[];
  operation: BstOperation;
  /** The tree it leaves, in preorder. */
  after: number[];
  /** The values outlined, in the order they first are (the walk down, or the order a traversal enters nodes). */
  outlined: number[];
  /**
   * The values filled, in the order they first are: the node found, inserted or rebalanced, or a traversal's visits.
   * `66#1` and `66#2` are the two nodes showing 66 once a deleted node's number has faded to its successor's.
   */
  lit: (number | string)[];
}

const without = (values: number[], value: number) => values.filter((other) => other !== value);

/** The long runs on TALL_VALUES and WIDE_VALUES, recorded in e2e/fixtures/tree-runs/avl-long.json. */
export const AVL_LONG_RUNS: LongAvlRun[] = [
  {
    name: 'tall: insert 4',
    values: TALL_VALUES,
    operation: { command: 'insert', args: [4] },
    after: [63, 39, 24, 15, 9, 4, 3, 6, 12, 21, 18, 33, 30, 27, 36, 54, 48, 45, 42, 51, 60, 57, 87, 78, 72, 69, 66, 75, 84, 81, 96, 93, 90, 99],
    outlined: [63, 39, 24, 15, 9, 6, 3],
    lit: [4, 3, 6, 9, 15, 24, 39, 63],
  },
  {
    name: 'tall: delete 99',
    values: TALL_VALUES,
    operation: { command: 'delete', args: [99] },
    after: [39, 24, 15, 9, 6, 3, 12, 21, 18, 33, 30, 27, 36, 63, 54, 48, 45, 42, 51, 60, 57, 78, 72, 69, 66, 75, 87, 84, 81, 93, 90, 96],
    outlined: [63, 87, 96],
    lit: [99, 96, 87, 63],
  },
  {
    name: 'tall: delete 63',
    values: TALL_VALUES,
    operation: { command: 'delete', args: [63] },
    after: [39, 24, 15, 9, 6, 3, 12, 21, 18, 33, 30, 27, 36, 66, 54, 48, 45, 42, 51, 60, 57, 87, 78, 72, 69, 75, 84, 81, 96, 93, 90, 99],
    outlined: [87, 78, 72, 69],
    lit: [63, 66, '66#1', '66#2'],
  },
  { name: 'tall: inorder', values: TALL_VALUES, operation: { command: 'inorderTraversal', args: [] }, after: TALL_VALUES, outlined: TALL_VALUES, lit: [...TALL_VALUES].sort((p, q) => p - q) },
  { name: 'wide: insert 94', values: WIDE_VALUES, operation: { command: 'insert', args: [94] }, after: [...WIDE_VALUES, 94], outlined: [48, 72, 84, 90, 93], lit: [94, 93, 90, 84, 72, 48] },
  {
    name: 'wide: delete 48',
    values: WIDE_VALUES,
    operation: { command: 'delete', args: [48] },
    after: [51, ...WIDE_VALUES.slice(1).filter((value) => value !== 51)],
    outlined: [72, 60, 54],
    lit: [48, 51, '51#1', '51#2'],
  },
  { name: 'wide: delete 3', values: WIDE_VALUES, operation: { command: 'delete', args: [3] }, after: without(WIDE_VALUES, 3), outlined: [48, 24, 12, 6], lit: [3] },
  { name: 'wide: postorder', values: WIDE_VALUES, operation: { command: 'postorderTraversal', args: [] }, after: WIDE_VALUES, outlined: WIDE_VALUES, lit: postorderOfWide() },
];

/** WIDE_VALUES in postorder: each node after both its subtrees. */
function postorderOfWide(): number[] {
  const post = (values: number[]): number[] => (values.length ? [...post(values.filter((v) => v < values[0])), ...post(values.filter((v) => v > values[0])), values[0]] : []);
  return post(WIDE_VALUES);
}
