import type { Page } from '@playwright/test';
import { ListDrawing } from './list-drawing';
import type { DescribedList } from './list-notation';
import { restingList } from './list-runs';
import { SortingDrawing } from './sorting-drawing';
import type { DescribedView } from './sorting-view';
import { bstOf, restingTree, type DescribedTree } from './tree-notation';
import { TreeDrawing } from './tree-steps';

/**
 * The `<svg>` each /crumbs stage draws into: a one-stage crumb draws into the visualiser's own canvas, and a
 * two-stage crumb into the named targets in client/src/crumbs/templates.ts, one per stage region.
 */
const CANVAS: Record<string, string> = {
  'Insertion sort': '#crumbs-insertion-canvas',
  'Merge sort': '#crumbs-merge-canvas',
  BST: '#crumbs-bst-canvas',
  'AVL tree': '#crumbs-avl-canvas',
};

const canvasOf = (stage?: string): string => {
  if (stage === undefined) return '#visualiser-canvas';
  const canvas = CANVAS[stage];
  if (!canvas) throw new Error(`No /crumbs stage region is named "${stage}"; the two-stage regions are ${Object.keys(CANVAS).join(', ')}`);
  return canvas;
};

/** `values` as sorted bars at rest: every bar plain, in order, on the one row, with no pointers. */
export const restingBars = (values: readonly number[]): DescribedView => ({ top: values.join(' '), below: '', pointers: '' });

/** The tree whose preorder is `preorder` (inserting a preorder rebuilds its BST), drawn at rest in today's layout. */
export const restingTreeOf = (preorder: readonly number[]): DescribedTree => restingTree(bstOf(preorder));

/** `values` as a linked list at rest. */
export const restingListOf = (values: readonly number[]): DescribedList => restingList([...values]);

/**
 * What each /crumbs stage draws, read with the visualisers' own readers (sorting-view.ts, tree-view.ts and
 * list-view.ts), so a stage is held to exactly the drawing the visualiser makes. `stage` names a two-stage
 * crumb's region (`Insertion sort`, `Merge sort`, `BST`, `AVL tree`); leave it out for a one-stage crumb.
 */
export class CrumbsDrawings {
  constructor(readonly page: Page) {}

  /** The bars as `describeView` writes them: the top row, merge sort's second row, and the pointers. */
  bars(stage?: string): Promise<DescribedView> {
    return new SortingDrawing(this.page, canvasOf(stage)).describedNow();
  }

  /** The tree as `describeTreeView` writes it: `value@column,depth` for each node, `parent→child` for each edge, and any stray shape. */
  tree(stage?: string): Promise<DescribedTree> {
    return new TreeDrawing(this.page, canvasOf(stage)).describedNow();
  }

  /** The list as `describeList` writes it: the head arrow, the row of nodes and their arrows, nodes below the row, pointers, and any stray shape. */
  list(): Promise<DescribedList> {
    return new ListDrawing(this.page).describedNow();
  }
}
