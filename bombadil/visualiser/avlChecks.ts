// Pure predicates for the AVL tree visualiser. Nothing here imports Bombadil,
// so Node can load it directly in avlChecks.test.mjs; treeProperties.ts wraps
// them in temporal properties. Tree reconstruction and the strict-BST check
// are shared with the binary search tree visualiser through treeChecks.ts.
import { isSettledPlayback, type PlaybackStateInput } from './playbackChecks.ts';
import {
  isStrictBst,
  reconstructTree,
  type ReconstructedTreeNode,
  type TreeSnapshot,
} from './treeChecks.ts';

/** The subtree's height, or -1 when some node's subtrees differ in height by more than 1. */
function balancedHeight(node: ReconstructedTreeNode | null): number {
  if (node === null) return 0;
  const left = balancedHeight(node.left);
  const right = balancedHeight(node.right);
  if (left === -1 || right === -1 || Math.abs(left - right) > 1) return -1;
  return Math.max(left, right) + 1;
}

/** Every node's left and right subtrees differ in height by at most 1. */
export function isAvlBalanced(root: ReconstructedTreeNode): boolean {
  return balancedHeight(root) !== -1;
}

/** Once playback settles, the drawing is a tidy, strict, height-balanced AVL tree. */
export function isSettledAvlValid(snapshot: TreeSnapshot, playback: PlaybackStateInput): boolean {
  if (snapshot.kind !== 'drawn' || !isSettledPlayback(playback)) return true;
  const result = reconstructTree(snapshot);
  switch (result.kind) {
    case 'empty':
      return true;
    case 'invalid':
      return false;
    case 'valid':
      return isStrictBst(result.root) && isAvlBalanced(result.root);
    default:
      return result satisfies never;
  }
}
