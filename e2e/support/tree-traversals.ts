import { walk, type BstOperation } from './bst-runs';
import { bstOf, restingTree } from './tree-notation';

/**
 * Every step of the three traversals on a full tree of 7 and on one node, read from today's build. The binary
 * search tree and the AVL tree run the same traversal code (GraphicalTreeTraversal) and draw with the same parts,
 * so both pages show these exact steps; bst-traversal.spec.ts and avl-traversal.spec.ts each check their page
 * against them.
 *
 * The C shown: 2 `if (node == NULL)`; inorder 5 `inorder_traversal(node->left)`, 6 `printf(...)`, 7
 * `inorder_traversal(node->right)`; preorder 5 `printf`, 6 left, 7 right; postorder 5 left, 6 right, 7 `printf`.
 * Each node is outlined when the walk enters it (line 2), and fills when it is visited (the printf line); the edge
 * to a child lights as the walk goes down it (the left or right line). Going down to a missing child is a step of
 * its own on that line that changes nothing drawn: the walk doesn't enter the empty child, and no edge shows. A
 * last step turns everything plain, marking no new line (line 7 stays marked). On an empty tree a traversal shows
 * its code but has no steps.
 */

/** 50 at the root, 30 and 70 under it, 20, 40, 60 and 80 under those. */
export const FULL_OF_7 = bstOf([50, 30, 20, 40, 70, 60, 80]);
const AT_REST = restingTree(FULL_OF_7);
export const ONE_NODE = bstOf([50]);
const ONE_AT_REST = restingTree(ONE_NODE);

export const traversal = (command: BstOperation['command']): BstOperation => ({ command, args: [] });

export interface Traversal {
  command: BstOperation['command'];
  name: string;
  /** The order the full tree's nodes are visited (filled). */
  order: string[];
  full: ReturnType<typeof walk>;
  one: ReturnType<typeof walk>;
}

export const TRAVERSALS: Traversal[] = [
  {
    command: 'inorderTraversal',
    name: 'inorder',
    order: ['20', '30', '40', '50', '60', '70', '80'],
    full: walk(AT_REST, [
      [2, { 50: 'outline' }, 'enter 50'],
      [5, { '50→30': 'lit' }, 'go left from 50'],
      [2, { 30: 'outline' }, 'enter 30'],
      [5, { '30→20': 'lit' }, 'go left from 30'],
      [2, { 20: 'outline' }, 'enter 20'],
      [5, {}, 'go left from 20, to no child: nothing drawn changes'],
      [6, { 20: 'lit' }, 'visit 20'],
      [7, {}, 'go right from 20, to no child'],
      [6, { 30: 'lit' }, 'visit 30'],
      [7, { '30→40': 'lit' }, 'go right from 30'],
      [2, { 40: 'outline' }, 'enter 40'],
      [5, {}, 'go left from 40, to no child'],
      [6, { 40: 'lit' }, 'visit 40'],
      [7, {}, 'go right from 40, to no child'],
      [6, { 50: 'lit' }, 'visit 50'],
      [7, { '50→70': 'lit' }, 'go right from 50'],
      [2, { 70: 'outline' }, 'enter 70'],
      [5, { '70→60': 'lit' }, 'go left from 70'],
      [2, { 60: 'outline' }, 'enter 60'],
      [5, {}, 'go left from 60, to no child'],
      [6, { 60: 'lit' }, 'visit 60'],
      [7, {}, 'go right from 60, to no child'],
      [6, { 70: 'lit' }, 'visit 70'],
      [7, { '70→80': 'lit' }, 'go right from 70'],
      [2, { 80: 'outline' }, 'enter 80'],
      [5, {}, 'go left from 80, to no child'],
      [6, { 80: 'lit' }, 'visit 80'],
      [7, {}, 'go right from 80, to no child'],
      [7, AT_REST, 'everything turns plain; line 7 stays marked'],
    ]),
    one: walk(ONE_AT_REST, [
      [2, { 50: 'outline' }, 'enter 50'],
      [5, {}, 'go left, to no child'],
      [6, { 50: 'lit' }, 'visit 50'],
      [7, {}, 'go right, to no child'],
      [7, ONE_AT_REST, 'it turns plain; line 7 stays marked'],
    ]),
  },
  {
    command: 'preorderTraversal',
    name: 'preorder',
    order: ['50', '30', '20', '40', '70', '60', '80'],
    full: walk(AT_REST, [
      [2, { 50: 'outline' }, 'enter 50'],
      [5, { 50: 'lit' }, 'visit 50'],
      [6, { '50→30': 'lit' }, 'go left from 50'],
      [2, { 30: 'outline' }, 'enter 30'],
      [5, { 30: 'lit' }, 'visit 30'],
      [6, { '30→20': 'lit' }, 'go left from 30'],
      [2, { 20: 'outline' }, 'enter 20'],
      [5, { 20: 'lit' }, 'visit 20'],
      [6, {}, 'go left from 20, to no child: nothing drawn changes'],
      [7, {}, 'go right from 20, to no child'],
      [7, { '30→40': 'lit' }, 'go right from 30'],
      [2, { 40: 'outline' }, 'enter 40'],
      [5, { 40: 'lit' }, 'visit 40'],
      [6, {}, 'go left from 40, to no child'],
      [7, {}, 'go right from 40, to no child'],
      [7, { '50→70': 'lit' }, 'go right from 50'],
      [2, { 70: 'outline' }, 'enter 70'],
      [5, { 70: 'lit' }, 'visit 70'],
      [6, { '70→60': 'lit' }, 'go left from 70'],
      [2, { 60: 'outline' }, 'enter 60'],
      [5, { 60: 'lit' }, 'visit 60'],
      [6, {}, 'go left from 60, to no child'],
      [7, {}, 'go right from 60, to no child'],
      [7, { '70→80': 'lit' }, 'go right from 70'],
      [2, { 80: 'outline' }, 'enter 80'],
      [5, { 80: 'lit' }, 'visit 80'],
      [6, {}, 'go left from 80, to no child'],
      [7, {}, 'go right from 80, to no child'],
      [7, AT_REST, 'everything turns plain; line 7 stays marked'],
    ]),
    one: walk(ONE_AT_REST, [
      [2, { 50: 'outline' }, 'enter 50'],
      [5, { 50: 'lit' }, 'visit 50'],
      [6, {}, 'go left, to no child'],
      [7, {}, 'go right, to no child'],
      [7, ONE_AT_REST, 'it turns plain; line 7 stays marked'],
    ]),
  },
  {
    command: 'postorderTraversal',
    name: 'postorder',
    order: ['20', '40', '30', '60', '80', '70', '50'],
    full: walk(AT_REST, [
      [2, { 50: 'outline' }, 'enter 50'],
      [5, { '50→30': 'lit' }, 'go left from 50'],
      [2, { 30: 'outline' }, 'enter 30'],
      [5, { '30→20': 'lit' }, 'go left from 30'],
      [2, { 20: 'outline' }, 'enter 20'],
      [5, {}, 'go left from 20, to no child: nothing drawn changes'],
      [6, {}, 'go right from 20, to no child'],
      [7, { 20: 'lit' }, 'visit 20'],
      [6, { '30→40': 'lit' }, 'go right from 30'],
      [2, { 40: 'outline' }, 'enter 40'],
      [5, {}, 'go left from 40, to no child'],
      [6, {}, 'go right from 40, to no child'],
      [7, { 40: 'lit' }, 'visit 40'],
      [7, { 30: 'lit' }, 'visit 30'],
      [6, { '50→70': 'lit' }, 'go right from 50'],
      [2, { 70: 'outline' }, 'enter 70'],
      [5, { '70→60': 'lit' }, 'go left from 70'],
      [2, { 60: 'outline' }, 'enter 60'],
      [5, {}, 'go left from 60, to no child'],
      [6, {}, 'go right from 60, to no child'],
      [7, { 60: 'lit' }, 'visit 60'],
      [6, { '70→80': 'lit' }, 'go right from 70'],
      [2, { 80: 'outline' }, 'enter 80'],
      [5, {}, 'go left from 80, to no child'],
      [6, {}, 'go right from 80, to no child'],
      [7, { 80: 'lit' }, 'visit 80'],
      [7, { 70: 'lit' }, 'visit 70'],
      [7, { 50: 'lit' }, 'visit 50'],
      [7, AT_REST, 'everything turns plain; line 7 stays marked'],
    ]),
    one: walk(ONE_AT_REST, [
      [2, { 50: 'outline' }, 'enter 50'],
      [5, {}, 'go left, to no child'],
      [6, {}, 'go right, to no child'],
      [7, { 50: 'lit' }, 'visit 50'],
      [7, ONE_AT_REST, 'it turns plain; line 7 stays marked'],
    ]),
  },
];
