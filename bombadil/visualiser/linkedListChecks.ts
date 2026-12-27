// Pure predicates over the linked list drawing (GraphicalLinkedList) and the
// operations panel's index errors. Nothing here imports Bombadil, so Node can
// load it directly in linkedListChecks.test.mjs; linkedListProperties.ts wraps
// them in temporal properties.
import { isSettledPlayback, type PlaybackStateInput } from './playbackChecks.ts';
import type { OperationsStateInput } from './shellChecks.ts';

/** A node's text label: absent/hidden, shown with non-integer text, or an integer value. */
export type LinkedListNodeLabel =
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'integer'; value: number };

/** An arrow path: hidden, or shown with its start and end in drawing units. */
export type LinkedListArrowState =
  | { kind: 'hidden' }
  | { kind: 'shown'; startX: number; startY: number; endX: number; endY: number };

/** One shown node: its centre in drawing units, its label and its outgoing arrow. */
export type LinkedListNodeState = {
  cx: number;
  cy: number;
  label: LinkedListNodeLabel;
  arrow: LinkedListArrowState;
};

/** The curr or prev marker: hidden, or shown with its triangle's centre. */
export type LinkedListPointerState =
  | { kind: 'hidden' }
  | { kind: 'shown'; cx: number; cy: number };

/** The linked list drawing: no SVG yet, an empty SVG, or what it has drawn. */
export type LinkedListSnapshot =
  | { kind: 'absent' }
  | { kind: 'empty-svg' }
  | {
      kind: 'drawn';
      headLabelCount: number;
      headArrow: LinkedListArrowState;
      currGroupCount: number;
      prevGroupCount: number;
      curr: LinkedListPointerState;
      prev: LinkedListPointerState;
      nodes: LinkedListNodeState[];
      allNodeCxSpan: { min: number; max: number } | null;
      expectedCount: number | null;
    };

/** The list's centre line (`topOffset` in the client's constants). */
const LIST_CY = 150;
const LIST_CY_TOLERANCE = 6;
/** Settled nodes sit at least one arrow length (`pathLength`) apart. */
const MIN_NODE_GAP = 50;
/** Node circle radius (25) + half stroke (1) = 26; arrowhead tip extends 7.5 past path end. */
const ARROW_START_OFFSET = 26;
const ARROW_END_OFFSET = 33.5;
const ARROW_X_TOLERANCE = 10;
const ARROW_Y_TOLERANCE = 8;
/** The `head` label sits at x ≈ 26, so a straight head arrow starts around x = 51. */
const HEAD_ARROW_MIN_START_X = 35;
const HEAD_ARROW_MAX_START_X = 70;
/** How far beyond the outermost node a curr or prev marker may sit. */
const POINTER_X_SLACK = 45;
/** Markers hang below the list, between these drawing y values. */
const POINTER_MIN_CY = 155;
const POINTER_MAX_CY = 230;

const RANGE = /^0[\u2013-](\d+)$/;

/**
 * How many nodes the list holds, read from the index input's placeholder
 * for the selected operation: insert accepts 0..length, delete 0..length-1,
 * and delete says "empty" when there is nothing to remove.
 */
export function parseLinkedListExpectedCount(
  selectedOp: string | null,
  indexPlaceholder: string | null | undefined,
): number | null {
  const op = (selectedOp ?? '').trim();
  const placeholder = (indexPlaceholder ?? '').trim();
  if (/^insert\b/i.test(op)) {
    if (placeholder === '0') return 0;
    const match = RANGE.exec(placeholder);
    return match ? Number(match[1]) : null;
  }
  if (/^delete\b/i.test(op)) {
    if (/^empty$/i.test(placeholder)) return 0;
    if (placeholder === '0') return 1;
    const match = RANGE.exec(placeholder);
    return match ? Number(match[1]) + 1 : null;
  }
  return null;
}

const INDEX_RANGE_ERROR =
  /^Index needs to be (?:0\.|between 0 and \d+\.)$|^The list is empty, so there is nothing to remove\.$/;

/** Whether `errorText` is the operations panel's out-of-range index message. */
export function isIndexRangeError(errorText: string): boolean {
  return INDEX_RANGE_ERROR.test(errorText.trim());
}

const byCx = (nodes: readonly LinkedListNodeState[]): LinkedListNodeState[] =>
  [...nodes].sort((a, b) => a.cx - b.cx);

/** The shown node values from left to right (`null` for a missing or non-integer label). */
export function visibleValuesOf(list: LinkedListSnapshot): (number | null)[] {
  if (list.kind !== 'drawn') return [];
  return byCx(list.nodes).map((node) => (node.label.kind === 'integer' ? node.label.value : null));
}

export function sameValueSequence(
  a: readonly (number | null)[],
  b: readonly (number | null)[],
): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

const isFiniteArrow = (arrow: Extract<LinkedListArrowState, { kind: 'shown' }>): boolean =>
  Number.isFinite(arrow.startX) &&
  Number.isFinite(arrow.startY) &&
  Number.isFinite(arrow.endX) &&
  Number.isFinite(arrow.endY);

const isStraightHeadArrow = (arrow: LinkedListArrowState, firstNodeCx: number): boolean => {
  if (arrow.kind !== 'shown' || !isFiniteArrow(arrow)) return false;
  return (
    arrow.startX >= HEAD_ARROW_MIN_START_X &&
    arrow.startX <= HEAD_ARROW_MAX_START_X &&
    Math.abs(arrow.startY - LIST_CY) <= ARROW_Y_TOLERANCE &&
    Math.abs(arrow.endX - (firstNodeCx - ARROW_END_OFFSET)) <= ARROW_X_TOLERANCE &&
    Math.abs(arrow.endY - LIST_CY) <= ARROW_Y_TOLERANCE
  );
};

const isStraightNodeArrow = (
  arrow: LinkedListArrowState,
  fromCx: number,
  toCx: number,
): boolean => {
  if (arrow.kind !== 'shown' || !isFiniteArrow(arrow)) return false;
  return (
    Math.abs(arrow.startX - (fromCx + ARROW_START_OFFSET)) <= ARROW_X_TOLERANCE &&
    Math.abs(arrow.startY - LIST_CY) <= ARROW_Y_TOLERANCE &&
    Math.abs(arrow.endX - (toCx - ARROW_END_OFFSET)) <= ARROW_X_TOLERANCE &&
    Math.abs(arrow.endY - LIST_CY) <= ARROW_Y_TOLERANCE
  );
};

/**
 * One head label and one curr and prev group are drawn, and a shown curr or
 * prev marker hangs below the list, within reach of its nodes.
 */
export function areLinkedListMarkersValid(list: LinkedListSnapshot): boolean {
  if (list.kind !== 'drawn') return true;
  if (list.headLabelCount !== 1 || list.currGroupCount !== 1 || list.prevGroupCount !== 1) {
    return false;
  }
  for (const pointer of [list.curr, list.prev]) {
    if (pointer.kind !== 'shown') continue;
    if (!Number.isFinite(pointer.cx) || !Number.isFinite(pointer.cy)) return false;
    const span = list.allNodeCxSpan;
    if (span === null) return false;
    if (pointer.cx < span.min - POINTER_X_SLACK || pointer.cx > span.max + POINTER_X_SLACK) {
      return false;
    }
    if (pointer.cy < POINTER_MIN_CY || pointer.cy > POINTER_MAX_CY) return false;
  }
  return true;
}

/**
 * Once playback settles, the list is a tidy chain: no curr or prev marker,
 * as many nodes as the index input implies, a straight head arrow to the first
 * node exactly when non-empty, labelled integer nodes on one line and spaced
 * apart, and straight arrows connecting each node to the next (none on the tail).
 */
export function isSettledLinkedListValid(
  list: LinkedListSnapshot,
  playback: PlaybackStateInput,
): boolean {
  if (list.kind !== 'drawn' || !isSettledPlayback(playback)) return true;
  if (list.curr.kind === 'shown' || list.prev.kind === 'shown') return false;
  if (list.expectedCount !== null && list.nodes.length !== list.expectedCount) return false;
  if (list.nodes.length === 0) return list.headArrow.kind === 'hidden';
  const sorted = byCx(list.nodes);
  if (!isStraightHeadArrow(list.headArrow, sorted[0].cx)) return false;
  const nodesValid = sorted.every(
    (node) =>
      Number.isFinite(node.cx) &&
      Number.isFinite(node.cy) &&
      Math.abs(node.cy - LIST_CY) <= LIST_CY_TOLERANCE &&
      node.label.kind === 'integer' &&
      Number.isInteger(node.label.value),
  );
  if (!nodesValid) return false;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].cx - sorted[i - 1].cx < MIN_NODE_GAP) return false;
  }
  return sorted.every((node, i) =>
    i < sorted.length - 1
      ? isStraightNodeArrow(node.arrow, node.cx, sorted[i + 1].cx)
      : node.arrow.kind === 'hidden',
  );
}

/**
 * An out-of-range index error marks the index input, and only it, as invalid.
 */
export function isIndexRangeErrorIsolated(ops: OperationsStateInput): boolean {
  if (ops.kind !== 'present' || !isIndexRangeError(ops.errorText)) return true;
  const indexInputs = ops.inputs.filter((input) => input.kind === 'index');
  const otherInputs = ops.inputs.filter((input) => input.kind !== 'index');
  return (
    indexInputs.length > 0 &&
    indexInputs.every((input) => input.invalid) &&
    otherInputs.every((input) => !input.invalid)
  );
}
