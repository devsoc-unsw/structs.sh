// Pure drawing-geometry and tree-structure checks for the six array and tree
// Crumbs templates (3b): bar heights (monotonic + sqrt-ratio), baseline row,
// spacing, pointers, mid-run multiset preservation, settled sorting order,
// BST/AVL reconstruction + exact preorder match, and TargetTree SVG + caption.
// Nothing here imports Bombadil; unit tested in templateDrawChecks.test.mjs.
import { isAvlBalanced } from '../visualiser/avlChecks.ts';
import {
  areSortingPointersValid,
  sameMultiset,
  sortedMultisetOf,
  type SortingBarState,
  type SortingSnapshot,
} from '../visualiser/sortingChecks.ts';
import {
  areVisibleTreeShapesValid,
  isStrictBst,
  reconstructTree,
  type ReconstructedTreeNode,
  type TreeSnapshot,
} from '../visualiser/treeChecks.ts';
import { avlPreorder, bstPreorder } from './crumbScores.ts';
import { arrayCrumbOf } from './swapWatch.ts';

export type DrawPhase = 'before' | 'running' | 'complete';

/** Whether a stage's svg.js self-animation is still, actively fading within FADE_LIMIT_MS, or stuck past it. */
export type StageFade = 'still' | 'fading' | 'stuck';

export type SeenStageDrawing =
  | { kind: 'sort'; id: string; snapshot: SortingSnapshot; fade: StageFade }
  | { kind: 'tree'; id: string; treeKind: 'bst' | 'avl'; snapshot: TreeSnapshot; fade: StageFade };

export type SeenTargetNode = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  value: number | null;
  labelCx: number;
  labelCy: number;
};

export type SeenTargetEdge = { x1: number; y1: number; x2: number; y2: number };

export type SeenTargetTree =
  | { kind: 'absent' }
  | { kind: 'present'; caption: string; nodes: SeenTargetNode[]; edges: SeenTargetEdge[] };

const LABEL_CY = 230;
const BAR_BOTTOM = LABEL_CY - 10;
const FIRST_BAR_CX = 95;
const BAR_PITCH = 60;
const BAR_BOTTOM_TOL = 4;
const LABEL_CY_TOL = 8;
const CX_TOL = 6;
const SETTLED_OPACITY = 0.9;
const HEIGHT_RATIO_TOL = 0.08;
const TARGET_EDGE_TOL = 2.5;
const TARGET_LABEL_TOL = 6;

const allFinite = (...nums: number[]): boolean => nums.every(Number.isFinite);
const sameList = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** Preorder traversal (root, left, right) of a reconstructed tree. */
export function preorderOf(root: ReconstructedTreeNode): number[] {
  const out: number[] = [];
  const walk = (node: ReconstructedTreeNode | null): void => {
    if (node === null) return;
    out.push(node.value);
    walk(node.left);
    walk(node.right);
  };
  walk(root);
  return out;
}

/** Checks that every bar with an integer label has finite height scaling as sqrt(|value|). */
function barHeightsDifference(bars: readonly SortingBarState[], id: string): string | null {
  const pairs: { value: number; height: number }[] = [];
  for (const bar of bars) {
    if (!allFinite(bar.x, bar.cx, bar.bottom, bar.height, bar.opacity) || bar.height < 0) {
      return `${id}: bar has invalid geometry (height=${bar.height})`;
    }
    if (bar.label.kind === 'invalid') return `${id}: bar has non-integer label`;
    if (bar.label.kind !== 'integer') continue;
    if (!allFinite(bar.label.cx, bar.label.cy, bar.label.opacity)) {
      return `${id}: bar label ${bar.label.value} has non-finite geometry`;
    }
    if (bar.label.value !== 0 && !(bar.height > 0)) {
      return `${id}: bar ${bar.label.value} has zero height`;
    }
    pairs.push({ value: bar.label.value, height: bar.height });
  }
  const ordered = [...pairs].sort((a, b) => Math.abs(a.value) - Math.abs(b.value));
  for (let i = 1; i < ordered.length; i += 1) {
    const [a, b] = [ordered[i - 1], ordered[i]];
    const [ma, mb] = [Math.abs(a.value), Math.abs(b.value)];
    if (ma === mb) {
      if (Math.abs(a.height - b.height) > 1.5) {
        return `${id}: equal-magnitude bars ${a.value} and ${b.value} have heights ${a.height} and ${b.height}`;
      }
    } else {
      if (!(a.height < b.height)) {
        return `${id}: bar ${a.value} (h=${a.height.toFixed(1)}) is not shorter than ${b.value} (h=${b.height.toFixed(1)})`;
      }
      if (ma > 0) {
        const expectedRatio = Math.sqrt(mb / ma);
        const actualRatio = b.height / a.height;
        if (Math.abs(actualRatio - expectedRatio) / expectedRatio > HEIGHT_RATIO_TOL) {
          return `${id}: bar height ratio ${b.value}/${a.value} is ${actualRatio.toFixed(2)}, expected ~${expectedRatio.toFixed(2)}`;
        }
      }
    }
  }
  return null;
}

/** Checks a sorting stage's bars, heights, pointers, multiset and settled order. */
export function sortingStageDifference(
  stage: Extract<SeenStageDrawing, { kind: 'sort' }>,
  phase: DrawPhase,
  values: readonly number[],
): string | null {
  const { id, snapshot, fade } = stage;
  if (snapshot.kind !== 'drawn') return `${id}: sorting canvas is absent`;
  if (fade === 'stuck') return `${id}: sorting drawing fade stayed active past its limit`;
  if (!areSortingPointersValid(snapshot)) return `${id}: invalid sorting pointers`;
  const heightDiff = barHeightsDifference(snapshot.bars, id);
  if (heightDiff !== null) return heightDiff;

  if (phase === 'running') {
    if (fade === 'fading') return null;
    const multi = sortedMultisetOf(snapshot);
    if (multi === null) return `${id}: one or more sorting bars are missing an integer label mid-run`;
    if (!sameMultiset(multi, values)) {
      return `${id}: mid-run bars ${JSON.stringify(multi)} do not match arrangement ${JSON.stringify(values)}`;
    }
    return null;
  }

  if (fade === 'fading') return null;
  if (snapshot.shownPointers.length !== 0) return `${id}: ${snapshot.shownPointers.length} pointer(s) shown at rest`;
  if (snapshot.bars.length !== values.length) {
    return `${id}: expected ${values.length} bars at rest, found ${snapshot.bars.length}`;
  }
  const settled: { cx: number; value: number }[] = [];
  for (const bar of snapshot.bars) {
    if (bar.opacity < SETTLED_OPACITY || Math.abs(bar.bottom - BAR_BOTTOM) > BAR_BOTTOM_TOL) {
      return `${id}: bar not settled on baseline (opacity=${bar.opacity}, bottom=${bar.bottom})`;
    }
    if (
      bar.label.kind !== 'integer' ||
      bar.label.opacity < SETTLED_OPACITY ||
      Math.abs(bar.label.cy - LABEL_CY) > LABEL_CY_TOL ||
      Math.abs(bar.label.cx - bar.cx) > CX_TOL
    ) {
      return `${id}: bar label not settled beneath its bar`;
    }
    settled.push({ cx: bar.cx, value: bar.label.value });
  }
  const ordered = [...settled].sort((a, b) => a.cx - b.cx);
  for (let i = 0; i < ordered.length; i += 1) {
    if (Math.abs(ordered[i].cx - (FIRST_BAR_CX + i * BAR_PITCH)) > CX_TOL) {
      return `${id}: bar ${i} at cx=${ordered[i].cx.toFixed(1)} is not evenly spaced`;
    }
  }
  const got = ordered.map((b) => b.value);
  const want = phase === 'before' ? [...values] : [...values].sort((a, b) => a - b);
  return sameList(got, want) ? null : `${id}: bars ${JSON.stringify(got)} do not match ${JSON.stringify(want)}`;
}

/** Checks a BST or AVL stage before, during, and after a run against exact tree structure and preorder. */
export function treeStageDifference(
  stage: Extract<SeenStageDrawing, { kind: 'tree' }>,
  phase: DrawPhase,
  values: readonly number[],
): string | null {
  const { id, treeKind, snapshot, fade } = stage;
  if (snapshot.kind !== 'drawn') return `${id}: tree canvas is absent`;
  if (fade === 'stuck') return `${id}: tree drawing fade stayed active past its limit`;
  if (phase === 'before') {
    return snapshot.nodes.length === 0 && snapshot.edges.length === 0
      ? null
      : `${id}: expected empty tree before run, found ${snapshot.nodes.length} nodes and ${snapshot.edges.length} edges`;
  }
  if (!areVisibleTreeShapesValid(snapshot)) return `${id}: invalid tree SVG geometry`;
  const allowed = new Set(values);
  const seenKeys = new Set<number>();
  for (const node of snapshot.nodes) {
    if (node.label.kind !== 'integer') continue;
    if (!allowed.has(node.label.value)) return `${id}: unexpected node key ${node.label.value}`;
    if (seenKeys.has(node.label.value)) return `${id}: duplicate node key ${node.label.value}`;
    seenKeys.add(node.label.value);
  }
  if (phase === 'running' || fade === 'fading') return null;

  const built = reconstructTree(snapshot);
  if (built.kind !== 'valid') {
    return `${id}: settled tree is ${built.kind === 'empty' ? 'empty' : built.reason}`;
  }
  if (built.nodeCount !== values.length) {
    return `${id}: expected ${values.length} tree nodes, found ${built.nodeCount}`;
  }
  if (!isStrictBst(built.root)) return `${id}: settled tree violates strict BST ordering`;
  if (treeKind === 'avl' && !isAvlBalanced(built.root)) return `${id}: settled AVL tree is not height-balanced`;
  const gotPre = preorderOf(built.root);
  const wantPre = treeKind === 'avl' ? avlPreorder(values) : bstPreorder(values);
  return sameList(gotPre, wantPre)
    ? null
    : `${id}: settled ${treeKind.toUpperCase()} preorder ${JSON.stringify(gotPre)} !== ${JSON.stringify(wantPre)}`;
}

/** Rebuilds and validates the TargetTree SVG + figcaption on `bst-forced-order`, and ensures absence elsewhere. */
export function targetTreeDifference(reply: string, target: SeenTargetTree): string | null {
  const crumb = arrayCrumbOf(reply);
  if (crumb.template !== 'bst-forced-order') {
    return target.kind === 'absent' ? null : `unexpected TargetTree shown on ${crumb.template}`;
  }
  if (target.kind !== 'present') return 'TargetTree is missing on bst-forced-order';
  const expectedCaption = `Preorder: ${crumb.targetTree.join(', ')}`;
  if (target.caption !== expectedCaption) {
    return `TargetTree caption is ${JSON.stringify(target.caption)}, expected ${JSON.stringify(expectedCaption)}`;
  }
  const { nodes, edges } = target;
  if (nodes.length !== crumb.targetTree.length) {
    return `TargetTree has ${nodes.length} nodes, expected ${crumb.targetTree.length}`;
  }
  if (edges.length !== nodes.length - 1) {
    return `TargetTree has ${edges.length} edges, expected ${nodes.length - 1}`;
  }
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (
      !allFinite(n.cx, n.cy, n.width, n.height, n.labelCx, n.labelCy) ||
      !(n.width > 0) ||
      !(n.height > 0) ||
      n.value === null ||
      !Number.isInteger(n.value)
    ) {
      return `TargetTree node ${i} has invalid geometry or label`;
    }
    if (Math.abs(n.labelCx - n.cx) > TARGET_LABEL_TOL || Math.abs(n.labelCy - n.cy) > TARGET_LABEL_TOL) {
      return `TargetTree node ${i} label is not centred on its pill`;
    }
    for (let j = 0; j < i; j += 1) {
      const m = nodes[j];
      const overlapX = Math.abs(n.cx - m.cx) < (n.width + m.width) / 2 - 1;
      const overlapY = Math.abs(n.cy - m.cy) < (n.height + m.height) / 2 - 1;
      if (overlapX && overlapY) return `TargetTree nodes ${j} and ${i} overlap`;
    }
  }

  const children = nodes.map((): { left: number | null; right: number | null } => ({ left: null, right: null }));
  const hasParent = nodes.map(() => false);
  for (let e = 0; e < edges.length; e += 1) {
    const edge = edges[e];
    if (!allFinite(edge.x1, edge.y1, edge.x2, edge.y2)) return `TargetTree edge ${e} is non-finite`;
    const p = nodes.findIndex((n) => Math.hypot(edge.x1 - n.cx, edge.y1 - n.cy) <= TARGET_EDGE_TOL);
    const c = nodes.findIndex((n) => Math.hypot(edge.x2 - n.cx, edge.y2 - n.cy) <= TARGET_EDGE_TOL);
    if (p < 0 || c < 0 || p === c) return `TargetTree edge ${e} does not connect two nodes`;
    if (!(nodes[c].cy > nodes[p].cy + 10)) return `TargetTree edge ${e} does not point downward`;
    const side = nodes[c].cx < nodes[p].cx - 1 ? 'left' : nodes[c].cx > nodes[p].cx + 1 ? 'right' : null;
    if (side === null || children[p][side] !== null || hasParent[c]) {
      return `TargetTree edge ${e} violates binary tree structure`;
    }
    children[p][side] = c;
    hasParent[c] = true;
  }
  const roots = nodes.map((_, i) => i).filter((i) => !hasParent[i]);
  if (roots.length !== 1) return `TargetTree has ${roots.length} roots, expected 1`;
  const visited = new Set<number>();
  const build = (idx: number | null): ReconstructedTreeNode | null => {
    if (idx === null || visited.has(idx)) return null;
    visited.add(idx);
    const n = nodes[idx];
    return { index: idx, value: n.value!, cx: n.cx, cy: n.cy, left: build(children[idx].left), right: build(children[idx].right) };
  };
  const root = build(roots[0]);
  if (root === null || visited.size !== nodes.length) return 'TargetTree is disconnected';
  if (!isStrictBst(root)) return 'TargetTree violates strict BST ordering';
  const pre = preorderOf(root);
  return sameList(pre, crumb.targetTree) ? null : `TargetTree SVG preorder ${JSON.stringify(pre)} !== ${JSON.stringify(crumb.targetTree)}`;
}
