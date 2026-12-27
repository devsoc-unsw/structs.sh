// Pure predicates over the tree visualisers' drawing (binary search and AVL
// trees). Nothing here imports Bombadil, so Node can load it directly in
// treeChecks.test.mjs; treeProperties.ts wraps them in temporal properties.
// Geometry constants mirror client/src/visualiser-src/common/constants.ts,
// the tree visualisers' settings.ts and common/helpers.ts.
import {
  isSettledPlayback,
  type CodePanelStateInput,
  type PlaybackStateInput,
} from './playbackChecks.ts';

/** The value drawn on a node: absent, not an integer, or an integer at its centre. */
export type TreeNodeLabel =
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'integer'; value: number; cx: number; cy: number; opacity: number };

/** One shown node circle, in drawing units. */
export type TreeNodeState = {
  cx: number;
  cy: number;
  radius: number;
  opacity: number;
  label: TreeNodeLabel;
};

/** One shown edge line, in drawing units. */
export type TreeEdgeState = { x1: number; y1: number; x2: number; y2: number; opacity: number };

/** The tree drawing: absent while loading, or its shown nodes and edges. */
export type TreeSnapshot =
  | { kind: 'absent' }
  | { kind: 'drawn'; nodes: TreeNodeState[]; edges: TreeEdgeState[] };

/** A node of the tree rebuilt from the drawing; `index` is its place in `snapshot.nodes`. */
export type ReconstructedTreeNode = {
  index: number;
  value: number;
  cx: number;
  cy: number;
  left: ReconstructedTreeNode | null;
  right: ReconstructedTreeNode | null;
};

/** The binary tree the drawing shows: none, not a tidy binary tree, or its root. */
export type TreeStructureResult =
  | { kind: 'empty' }
  | { kind: 'invalid'; reason: string }
  | { kind: 'valid'; root: ReconstructedTreeNode; nodeCount: number };

/** What the narration title says ran: a value-preserving op, an Insert/Delete, or anything else. */
export type TreeOperationKind = 'preserving' | 'mutating' | 'other';

// A node's radius with its stroke (`actualNodeDiameter / 2`), and how far an
// edge's arrow end stops short of the child's centre (`+ markerLength / 2`).
const NODE_RADIUS = 26;
const ARROW_END_OFFSET = 33.5;
// How far each end of an edge may sit from where the client would draw it.
const EDGE_ENDPOINT_TOLERANCE = 10;
// Settled node boxes never overlap: centres at least this far apart on some axis.
const MIN_BOX_SEPARATION = 50;
const LABEL_OFFSET_TOLERANCE = 8;
// Settled nodes, labels and edges are fully faded in.
const SETTLED_OPACITY = 0.9;
// A child sits one level (75 units) below its parent, clearly to one side.
const LEVEL_DY = 75;
const LEVEL_DY_TOLERANCE = 12;
const SIDE_DEADZONE = 4;

const PRESERVING_TITLES: ReadonlySet<string> = new Set(['in-order', 'pre-order', 'post-order']);
const ROTATE_TITLE = /^rotate\s+(?:left|right)(?:\s|$)/i;
const MUTATING_TITLE = /^(?:insert|delete)(?:\s|$)/i;

/** Classifies a narration title as a traversal or rotation, an Insert/Delete, or anything else. */
export function classifyTreeNarration(title: string): TreeOperationKind {
  const normalized = title.trim().replace(/\s+/g, ' ');
  if (PRESERVING_TITLES.has(normalized.toLowerCase()) || ROTATE_TITLE.test(normalized)) {
    return 'preserving';
  }
  return MUTATING_TITLE.test(normalized) ? 'mutating' : 'other';
}

/** Every node's integer value, ascending; null if absent or any label is not an integer. */
export function sortedTreeValuesOf(snapshot: TreeSnapshot): number[] | null {
  if (snapshot.kind === 'absent') return null;
  const values: number[] = [];
  for (const { label } of snapshot.nodes) {
    if (label.kind !== 'integer' || !Number.isInteger(label.value)) return null;
    values.push(label.value);
  }
  return values.sort((a, b) => a - b);
}

/** Whether two lists hold the same values, in any order. */
export function sameTreeValues(a: readonly number[], b: readonly number[]): boolean {
  const sortedA = [...a].sort((x, y) => x - y);
  const sortedB = [...b].sort((x, y) => x - y);
  return a.length === b.length && sortedA.every((value, i) => value === sortedB[i]);
}

const allFinite = (...values: number[]) => values.every((value) => Number.isFinite(value));

/** Why a settled node is malformed; null if it is a fully shown circle, its integer centred. */
function settledNodeProblem({ cx, cy, radius, opacity, label }: TreeNodeState): string | null {
  if (!allFinite(cx, cy, radius, opacity) || !(radius > 0)) return 'node geometry is invalid';
  if (opacity < SETTLED_OPACITY) return 'node is not fully shown';
  if (label.kind !== 'integer' || !Number.isInteger(label.value)) return 'label is not an integer';
  if (!allFinite(label.cx, label.cy, label.opacity)) return 'label geometry is not finite';
  if (label.opacity < SETTLED_OPACITY) return 'label is not fully shown';
  const offset = Math.max(Math.abs(label.cx - cx), Math.abs(label.cy - cy));
  return offset > LABEL_OFFSET_TOLERANCE ? 'label is not centred on its node' : null;
}

/**
 * Whether `edge` is drawn where the client draws one from `parent` to `child`
 * (getPointerStartEndCoordinates in common/helpers.ts): from the parent's rim
 * to just short of the child's rim, leaving room for the arrowhead.
 */
export function edgeJoins(
  edge: TreeEdgeState,
  parent: Pick<TreeNodeState, 'cx' | 'cy'>,
  child: Pick<TreeNodeState, 'cx' | 'cy'>,
): boolean {
  const dx = child.cx - parent.cx;
  const dy = child.cy - parent.cy;
  const length = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / length, dy / length];
  const startX = parent.cx + NODE_RADIUS * ux;
  const startY = parent.cy + NODE_RADIUS * uy;
  const endX = child.cx - ARROW_END_OFFSET * ux;
  const endY = child.cy - ARROW_END_OFFSET * uy;
  return (
    Math.hypot(edge.x1 - startX, edge.y1 - startY) <= EDGE_ENDPOINT_TOLERANCE &&
    Math.hypot(edge.x2 - endX, edge.y2 - endY) <= EDGE_ENDPOINT_TOLERANCE
  );
}

/** The one (parent, child) pair of node indices `edge` joins, or null if none or several. */
function matchEdge(nodes: readonly TreeNodeState[], edge: TreeEdgeState): [number, number] | null {
  const matches: [number, number][] = [];
  nodes.forEach((parent, p) =>
    nodes.forEach((child, c) => {
      if (p !== c && edgeJoins(edge, parent, child)) matches.push([p, c]);
    }),
  );
  return matches.length === 1 ? matches[0] : null;
}

type ChildSlots = { left: number | null; right: number | null };

const invalid = (reason: string): TreeStructureResult => ({ kind: 'invalid', reason });

/**
 * Rebuilds the binary tree a settled drawing shows: every node a fully shown
 * circle labelled with an integer, no overlapping nodes, and exactly one
 * downward parent-to-child edge per non-root node, each on its own side.
 */
export function reconstructTree(snapshot: TreeSnapshot): TreeStructureResult {
  if (snapshot.kind !== 'drawn') return invalid('tree is not drawn');
  const { nodes, edges } = snapshot;
  if (nodes.length === 0) {
    return edges.length === 0 ? { kind: 'empty' } : invalid('edges shown without nodes');
  }

  for (let i = 0; i < nodes.length; i++) {
    const problem = settledNodeProblem(nodes[i]);
    if (problem !== null) return invalid(`node ${i}: ${problem}`);
    for (let j = 0; j < i; j++) {
      const dx = Math.abs(nodes[i].cx - nodes[j].cx);
      const dy = Math.abs(nodes[i].cy - nodes[j].cy);
      if (Math.max(dx, dy) < MIN_BOX_SEPARATION) return invalid(`nodes ${j} and ${i} overlap`);
    }
  }
  if (edges.length !== nodes.length - 1) {
    return invalid(`expected ${nodes.length - 1} edges, found ${edges.length}`);
  }

  const children: ChildSlots[] = nodes.map(() => ({ left: null, right: null }));
  const hasParent: boolean[] = nodes.map(() => false);
  for (let e = 0; e < edges.length; e++) {
    const { x1, y1, x2, y2, opacity } = edges[e];
    if (!allFinite(x1, y1, x2, y2, opacity) || opacity < SETTLED_OPACITY) {
      return invalid(`edge ${e}: not a finite, fully shown line`);
    }
    if (!(Math.hypot(x2 - x1, y2 - y1) > 0)) return invalid(`edge ${e}: zero length`);
    const match = matchEdge(nodes, edges[e]);
    if (match === null) return invalid(`edge ${e}: joins no unique pair of nodes`);
    const [parentIdx, childIdx] = match;
    const [parent, child] = [nodes[parentIdx], nodes[childIdx]];
    if (Math.abs(child.cy - parent.cy - LEVEL_DY) > LEVEL_DY_TOLERANCE) {
      return invalid(`edge ${e}: child is not one level below its parent`);
    }
    const dx = child.cx - parent.cx;
    const side: keyof ChildSlots | null =
      dx < -SIDE_DEADZONE ? 'left' : dx > SIDE_DEADZONE ? 'right' : null;
    if (side === null) return invalid(`edge ${e}: child is on neither side of its parent`);
    if (children[parentIdx][side] !== null) {
      return invalid(`edge ${e}: node ${parentIdx} already has a ${side} child`);
    }
    if (hasParent[childIdx]) return invalid(`edge ${e}: node ${childIdx} has two parents`);
    children[parentIdx][side] = childIdx;
    hasParent[childIdx] = true;
  }

  const roots = nodes.map((_, i) => i).filter((i) => !hasParent[i]);
  if (roots.length !== 1) return invalid(`expected one root, found ${roots.length}`);

  // Each node has at most one parent and only the root has none, so walking
  // down from the root never revisits a node; any node it misses is in a cycle.
  const visited = new Set<number>();
  const build = (index: number | null): ReconstructedTreeNode | null => {
    if (index === null || visited.has(index)) return null;
    visited.add(index);
    const { cx, cy, label } = nodes[index];
    const value = label.kind === 'integer' ? label.value : NaN;
    const { left, right } = children[index];
    return { index, value, cx, cy, left: build(left), right: build(right) };
  };
  const root = build(roots[0]);
  if (root === null || visited.size !== nodes.length) {
    return invalid('not every node hangs from the root');
  }
  return { kind: 'valid', root, nodeCount: nodes.length };
}

/** Whether every value is strictly between its ancestors' bounds (no duplicates). */
export function isStrictBst(root: ReconstructedTreeNode): boolean {
  const within = (node: ReconstructedTreeNode | null, min: number, max: number): boolean =>
    node === null ||
    (node.value > min &&
      node.value < max &&
      within(node.left, min, node.value) &&
      within(node.right, node.value, max));
  return within(root, -Infinity, Infinity);
}

/** Once playback settles the drawing is a tidy binary tree that is a strict BST. */
export function isSettledBstValid(snapshot: TreeSnapshot, playback: PlaybackStateInput): boolean {
  if (snapshot.kind !== 'drawn' || !isSettledPlayback(playback)) return true;
  const result = reconstructTree(snapshot);
  switch (result.kind) {
    case 'empty':
      return true;
    case 'invalid':
      return false;
    case 'valid':
      return isStrictBst(result.root);
    default:
      return result satisfies never;
  }
}

/** Every shown node and edge has finite geometry, and nodes show integers or nothing. */
export function areVisibleTreeShapesValid(snapshot: TreeSnapshot): boolean {
  if (snapshot.kind !== 'drawn') return true;
  const { nodes, edges } = snapshot;
  if (nodes.length === 0) return edges.length === 0;
  if (edges.length > nodes.length * 2) return false;
  const nodesValid = nodes.every(({ cx, cy, radius, opacity, label }) => {
    if (!allFinite(cx, cy, radius, opacity) || !(radius > 0) || label.kind === 'invalid') {
      return false;
    }
    return (
      label.kind === 'missing' ||
      (Number.isInteger(label.value) && allFinite(label.cx, label.cy, label.opacity))
    );
  });
  return nodesValid && edges.every((e) => allFinite(e.x1, e.y1, e.x2, e.y2, e.opacity));
}

/** Whether the step just shown belongs to a traversal or rotation, which keep every value. */
export function shouldPreserveTreeValues(afterCode: CodePanelStateInput): boolean {
  return (
    afterCode.kind === 'present' &&
    afterCode.narrationState !== 'idle' &&
    classifyTreeNarration(afterCode.narrationTitle) === 'preserving'
  );
}
