// Pure predicates over the heap drawing (a complete binary tree of up to
// fifteen nodes above a row of bars with index labels) and the Heap order
// picker. Nothing here imports Bombadil, so Node loads it directly in
// heapChecks.test.mjs. Share-link and temporal outcome helpers live in
// heapShareChecks.ts.
import {
  isSettledPlayback,
  type CodePanelStateInput,
  type PlaybackStateInput,
} from './playbackChecks.ts';
import type { OperationsStateInput } from './shellChecks.ts';
import { edgeJoins, type TreeEdgeState } from './treeChecks.ts';

/** The heap holds at most fifteen keys (a full four-level tree). */
export const HEAP_CAPACITY = 15;

export type HeapOrder = 'max' | 'min';

/** The Heap order radio group: absent off the heaps topic, or its two options. */
export type HeapOrderPickerSnapshot =
  | { kind: 'absent' }
  | {
      kind: 'present';
      optionCount: number;
      hasMax: boolean;
      hasMin: boolean;
      checkedOrders: HeapOrder[];
      anyDisabled: boolean;
    };

/** A drawn `<text>`: missing, not an integer, or an integer at its drawing centre. */
export type HeapValueLabel =
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'integer'; value: number; cx: number; cy: number; opacity: number };

type HeapShapeState = { cx: number; opacity: number; label: HeapValueLabel };
export type HeapTreeNodeState = HeapShapeState & { cy: number };
export type HeapBarState = HeapShapeState;
export type HeapIndexLabelState = HeapShapeState;

export type HeapSnapshot =
  | { kind: 'absent' }
  | {
      kind: 'drawn';
      nodes: HeapTreeNodeState[];
      edges: TreeEdgeState[];
      bars: HeapBarState[];
      indexLabels: HeapIndexLabelState[];
    };

/** The operation a narration title names. */
export type HeapOperation =
  | { kind: 'insert'; key: number }
  | { kind: 'pop' }
  | { kind: 'switchToMin' }
  | { kind: 'switchToMax' }
  | { kind: 'other' };

const MIN_KEY = 0;
const MAX_KEY = 99;
// Settled shapes sit at opacity 1, nodes within 12 of each other in y share a
// level, nodes are 52 wide (actualNodeDiameter) so centres closer than 50
// overlap, and labels sit within 8 drawing units of their owning shape.
const SETTLED_OPACITY = 0.9;
const LEVEL_Y_TOLERANCE = 12;
const MIN_NODE_DISTANCE = 50;
const LABEL_OFFSET_TOLERANCE = 8;

const isKey = (value: number): boolean =>
  Number.isInteger(value) && value >= MIN_KEY && value <= MAX_KEY;

const allFinite = (...values: number[]): boolean => values.every(Number.isFinite);

/** At most fifteen keys from 0 to 99 where every parent is >= (max) or <= (min) its children. */
export function isValidHeapOrder(order: HeapOrder, keys: readonly number[]): boolean {
  if (keys.length > HEAP_CAPACITY || !keys.every(isKey)) return false;
  for (let i = 1; i < keys.length; i++) {
    const parent = keys[Math.floor((i - 1) / 2)];
    if (order === 'max' ? parent < keys[i] : parent > keys[i]) return false;
  }
  return true;
}

/**
 * The picker offers Max-heap and Min-heap, both enabled, with one checked.
 * On the pre-`session.attach` loading commit (`operationCount === 0`), zero
 * checked orders is also allowed.
 */
export function isHeapOrderPickerConsistent(
  picker: HeapOrderPickerSnapshot,
  operations?: OperationsStateInput,
): boolean {
  if (picker.kind === 'absent') return true;
  if (picker.optionCount !== 2 || !picker.hasMax || !picker.hasMin || picker.anyDisabled) {
    return false;
  }
  if (picker.checkedOrders.length === 1) return true;
  const isPreAttach = operations?.kind === 'present' && operations.operationCount === 0;
  return picker.checkedOrders.length === 0 && isPreAttach;
}

/** Never more than fifteen nodes, bars or index labels, nor more than fourteen edges. */
export function isHeapCountBounded(snapshot: HeapSnapshot): boolean {
  if (snapshot.kind === 'absent') return true;
  const { nodes, edges, bars, indexLabels } = snapshot;
  return (
    [nodes, bars, indexLabels].every((shapes) => shapes.length <= HEAP_CAPACITY) &&
    edges.length <= HEAP_CAPACITY - 1
  );
}

/** Reads a narration title such as "Insert 42", "Pop" or "Switch to min-heap". */
export function parseHeapOperationTitle(title: string): HeapOperation {
  const text = title.trim().replace(/\s+/g, ' ');
  const insert = /^insert (\d+)$/i.exec(text);
  if (insert) {
    const key = Number(insert[1]);
    return isKey(key) ? { kind: 'insert', key } : { kind: 'other' };
  }
  if (/^pop$/i.test(text)) return { kind: 'pop' };
  if (/^switch to min-heap$/i.test(text)) return { kind: 'switchToMin' };
  if (/^switch to max-heap$/i.test(text)) return { kind: 'switchToMax' };
  return { kind: 'other' };
}

type IntegerLabel = Extract<HeapValueLabel, { kind: 'integer' }>;

const isKeyLabel = (label: HeapValueLabel): label is IntegerLabel =>
  label.kind === 'integer' && isKey(label.value);

/** The bar row's keys left to right, or null when a bar is unreadable. */
export function readDrawnHeapKeys(snapshot: HeapSnapshot): number[] | null {
  if (snapshot.kind !== 'drawn') return null;
  const keyed: { cx: number; key: number }[] = [];
  for (const bar of snapshot.bars) {
    if (!Number.isFinite(bar.cx) || !isKeyLabel(bar.label)) return null;
    keyed.push({ cx: bar.cx, key: bar.label.value });
  }
  return keyed.sort((a, b) => a.cx - b.cx).map(({ key }) => key);
}

/** Fully shown at finite coordinates with a fully shown label centred on its shape in x. */
function isSettledShape(shape: HeapShapeState, keyOnly: boolean): boolean {
  const { cx, opacity, label } = shape;
  if (!allFinite(cx, opacity) || opacity < SETTLED_OPACITY || label.kind !== 'integer') {
    return false;
  }
  if (!allFinite(label.cx, label.cy, label.opacity) || label.opacity < SETTLED_OPACITY) {
    return false;
  }
  if (Math.abs(label.cx - cx) > LABEL_OFFSET_TOLERANCE) return false;
  return keyOnly ? isKey(label.value) : Number.isInteger(label.value);
}

/** Nodes grouped into levels by y, sorted left to right; null unless a complete tree. */
function treeLevels(nodes: readonly HeapTreeNodeState[]): HeapTreeNodeState[][] | null {
  const overlaps = nodes.some((a, i) =>
    nodes.slice(i + 1).some((b) => !(Math.hypot(a.cx - b.cx, a.cy - b.cy) >= MIN_NODE_DISTANCE)),
  );
  if (overlaps) return null;
  const levels: HeapTreeNodeState[][] = [];
  for (const node of [...nodes].sort((a, b) => a.cy - b.cy)) {
    const level = levels[levels.length - 1];
    if (level && node.cy - level[0].cy <= LEVEL_Y_TOLERANCE) level.push(node);
    else levels.push([node]);
  }
  levels.forEach((level) => level.sort((a, b) => a.cx - b.cx));
  const complete = levels.every(
    (level, d) => level.length <= 2 ** d && (d === levels.length - 1 || level.length === 2 ** d),
  );
  return complete ? levels : null;
}

/** The tree's nodes in heap-array order, rebuilt from geometry alone; null if misplaced. */
function treeInArrayOrder(nodes: readonly HeapTreeNodeState[]): HeapTreeNodeState[] | null {
  const levels = treeLevels(nodes);
  if (levels === null) return null;
  const ordered = levels.flat();
  for (let i = 1; i < ordered.length; i++) {
    const node = ordered[i];
    const parent = ordered[Math.floor((i - 1) / 2)];
    if (i % 2 === 1 ? !(node.cx < parent.cx) : !(node.cx > parent.cx)) return null;
    const reach = Math.abs(parent.cx - node.cx);
    const above = levels[Math.floor(Math.log2(i + 1)) - 1];
    if (above.some((other) => other !== parent && Math.abs(other.cx - node.cx) <= reach)) {
      return null;
    }
  }
  return ordered;
}

/** Every shown edge is fully opaque and joins a distinct `(parent, child)` pair in `ordered`. */
function edgesMatchHeapTree(
  ordered: readonly HeapTreeNodeState[],
  edges: readonly TreeEdgeState[],
): boolean {
  const expected = Math.max(0, ordered.length - 1);
  if (edges.length !== expected) return false;
  const edgeOk = (e: TreeEdgeState): boolean =>
    allFinite(e.x1, e.y1, e.x2, e.y2, e.opacity) && e.opacity >= SETTLED_OPACITY;
  if (!edges.every(edgeOk)) return false;
  const matchedChildren = new Set<number>();
  for (const edge of edges) {
    let matchedChild: number | null = null;
    for (let i = 1; i < ordered.length; i++) {
      if (!edgeJoins(edge, ordered[Math.floor((i - 1) / 2)], ordered[i])) continue;
      if (matchedChild !== null) return false;
      matchedChild = i;
    }
    if (matchedChild === null || matchedChildren.has(matchedChild)) return false;
    matchedChildren.add(matchedChild);
  }
  return matchedChildren.size === expected;
}

/** Whether a finished operation left the heap consistent with its step total and order. */
function isOutcomeValid(
  op: HeapOperation,
  keys: readonly number[],
  order: HeapOrder,
  stepTotal: number | null,
): boolean {
  switch (op.kind) {
    case 'insert':
      // HeapFull logs a single step; a real insert logs Append + Settled (2+).
      if (stepTotal === 1) return keys.length === HEAP_CAPACITY;
      return keys.length >= 1 && keys.includes(op.key);
    case 'pop':
      // Empty logs a single step; a real pop shrinks the heap below capacity.
      if (stepTotal === 1) return keys.length === 0;
      return keys.length < HEAP_CAPACITY;
    case 'switchToMin':
      return order === 'min';
    case 'switchToMax':
      return order === 'max';
    case 'other':
      return true;
    default:
      return op satisfies never;
  }
}

/**
 * Settled: a fully shown complete tree with exact parent-child edges, keys in
 * array order matching the bars and index labels `0..n-1` beneath them, the
 * picked heap order, and a consistent finished-operation outcome.
 */
export function isSettledHeapValid(
  snapshot: HeapSnapshot,
  picker: HeapOrderPickerSnapshot,
  playback: PlaybackStateInput,
  codePanel: CodePanelStateInput,
): boolean {
  if (snapshot.kind !== 'drawn' || !isSettledPlayback(playback)) return true;
  if (picker.kind !== 'present' || !isHeapOrderPickerConsistent(picker)) return false;
  if (!isHeapCountBounded(snapshot)) return false;

  const { nodes, edges, bars, indexLabels } = snapshot;
  const n = nodes.length;
  if (bars.length !== n || indexLabels.length !== n) return false;
  const labelCy = (s: HeapShapeState): number => (s.label.kind === 'integer' ? s.label.cy : NaN);
  const sameRowY = (shapes: readonly HeapShapeState[]): boolean =>
    shapes.every((s) => Math.abs(labelCy(s) - labelCy(shapes[0])) <= LABEL_OFFSET_TOLERANCE);
  const nodeOk = (node: HeapTreeNodeState): boolean =>
    Number.isFinite(node.cy) && isSettledShape(node, true) && Math.abs(labelCy(node) - node.cy) <= LABEL_OFFSET_TOLERANCE;
  if (!nodes.every(nodeOk) || !bars.every((b) => isSettledShape(b, true)) || !indexLabels.every((x) => isSettledShape(x, false))) {
    return false;
  }
  if (!sameRowY(bars) || !sameRowY(indexLabels)) return false;

  const ordered = treeInArrayOrder(nodes);
  if (ordered === null || !edgesMatchHeapTree(ordered, edges)) return false;

  const sortedBars = [...bars].sort((a, b) => a.cx - b.cx);
  const arrayKeys = sortedBars.map((bar) => (bar.label.kind === 'integer' ? bar.label.value : NaN));
  const treeKeys = ordered.map((node) => (node.label.kind === 'integer' ? node.label.value : NaN));
  if (!treeKeys.every((key, i) => key === arrayKeys[i])) return false;

  const sortedIndices = [...indexLabels].sort((a, b) => a.cx - b.cx);
  const indexOk = (idx: HeapIndexLabelState, i: number): boolean =>
    idx.label.kind === 'integer' &&
    idx.label.value === i &&
    Math.abs(idx.cx - sortedBars[i].cx) <= LABEL_OFFSET_TOLERANCE;
  if (!sortedIndices.every(indexOk)) return false;

  const order = picker.checkedOrders[0];
  if (!isValidHeapOrder(order, arrayKeys)) return false;
  if (playback.kind !== 'present' || playback.status !== 'complete') return true;
  if (codePanel.kind !== 'present' || codePanel.narrationState !== 'done') return true;
  const stepTotal = playback.readout.kind === 'steps' ? playback.readout.total : null;
  return isOutcomeValid(parseHeapOperationTitle(codePanel.narrationTitle), arrayKeys, order, stepTotal);
}
