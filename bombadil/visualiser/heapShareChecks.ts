// Pure share-link and operation-outcome predicates for the heap visualiser.
// Kept separate from heapChecks.ts so both stay well within the 300-line limit.
// Nothing here imports Bombadil, so Node loads it in heapShareChecks.test.mjs.
import {
  HEAP_CAPACITY,
  isHeapOrderPickerConsistent,
  isValidHeapOrder,
  parseHeapOperationTitle,
  readDrawnHeapKeys,
  type HeapOperation,
  type HeapOrder,
  type HeapOrderPickerSnapshot,
  type HeapSnapshot,
} from './heapChecks.ts';
import {
  isSettledPlayback,
  type CodePanelStateInput,
  type PlaybackStateInput,
} from './playbackChecks.ts';
import { sameMultiset } from './sortingChecks.ts';

/** What a heap share link should draw: exactly these items, or these keys as a valid heap. */
export type HeapShareTarget =
  | { kind: 'exact'; order: HeapOrder; items: number[] }
  | { kind: 'multiset'; order: HeapOrder; keys: number[] };

const KEY_LIST = /^(?:[0-9]{2})+$/;
const PREFIXED = /^(min|max)(?:-(.*))?$/i;

/** The share segment for a valid heap, as the client's `encodeHeapShare` writes it. */
export function encodeHeapShareSegment(order: HeapOrder, items: readonly number[]): string | null {
  if (!isValidHeapOrder(order, items)) return null;
  if (items.length === 0) return order;
  return `${order}-${items.map((key) => String(key).padStart(2, '0')).join('')}`;
}

function parseKeys(text: string): number[] | null {
  if (!KEY_LIST.test(text) || text.length > HEAP_CAPACITY * 2) return null;
  return Array.from({ length: text.length / 2 }, (_, i) => Number(text.slice(i * 2, i * 2 + 2)));
}

/** What a share segment should draw, mirroring the client's `decodeHeapShare`; null if invalid. */
export function decodeHeapShareTarget(segment: string | null | undefined): HeapShareTarget | null {
  if (!segment) return null;
  const prefixed = PREFIXED.exec(segment);
  if (prefixed) {
    const order = prefixed[1].toLowerCase() as HeapOrder;
    if (prefixed[2] === undefined) return { kind: 'exact', order, items: [] };
    const keys = parseKeys(prefixed[2]);
    if (keys === null) return null;
    return isValidHeapOrder(order, keys)
      ? { kind: 'exact', order, items: keys }
      : { kind: 'multiset', order, keys };
  }
  const keys = parseKeys(segment);
  return keys === null ? null : { kind: 'multiset', order: 'max', keys };
}

/** The drawn heap and picked order are what the share link encodes. */
export function matchesHeapShareTarget(
  snapshot: HeapSnapshot,
  picker: HeapOrderPickerSnapshot,
  target: HeapShareTarget,
): boolean {
  if (snapshot.kind !== 'drawn' || picker.kind !== 'present') return false;
  if (!isHeapOrderPickerConsistent(picker) || picker.checkedOrders[0] !== target.order) {
    return false;
  }
  const drawn = readDrawnHeapKeys(snapshot);
  if (drawn === null || snapshot.nodes.length !== drawn.length) return false;
  switch (target.kind) {
    case 'exact':
      return drawn.length === target.items.length && drawn.every((v, i) => v === target.items[i]);
    case 'multiset':
      return sameMultiset(drawn, target.keys) && isValidHeapOrder(target.order, drawn);
    default:
      return target satisfies never;
  }
}

export type HeapStartTransition = {
  beforePlayback: PlaybackStateInput;
  beforeCode: CodePanelStateInput;
  beforeOrder: HeapOrder | null;
  afterPlayback: PlaybackStateInput;
  afterCode: CodePanelStateInput;
  afterOrder: HeapOrder | null;
  explicitSubmit: boolean;
};

/**
 * The brand-new heap operation that just started between a settled `before`
 * state and `after`, or null if no new operation started (ignoring Replay,
 * stepping back from `complete`, and rejected submits).
 *
 * - From `idle`: Replay is disabled, so any started heap operation is new.
 * - From `complete`: new if the variant order flipped, the narration title
 *   changed (Replay never changes it), or an explicit submit (`runHeapKey`,
 *   `runHeapPop`, or a submit button click — never bare Enter) moved playback
 *   out of `complete` (a rejected submit leaves `complete` unchanged).
 */
export function startedHeapOperation(t: HeapStartTransition): HeapOperation | null {
  const { beforePlayback, beforeCode, beforeOrder, afterPlayback, afterCode, afterOrder } = t;
  if (beforePlayback.kind !== 'present' || afterPlayback.kind !== 'present') return null;
  if (afterPlayback.readout.kind !== 'steps') return null;
  if (afterCode.kind !== 'present' || afterCode.narrationState === 'idle') return null;
  const op = parseHeapOperationTitle(afterCode.narrationTitle);
  if (op.kind === 'other') return null;
  if (beforePlayback.status === 'idle') return op;
  if (!isSettledPlayback(beforePlayback)) return null;
  if (
    beforeOrder !== null &&
    afterOrder !== null &&
    beforeOrder !== afterOrder &&
    (op.kind === 'switchToMin' || op.kind === 'switchToMax')
  ) {
    return op;
  }
  if (beforeCode.kind === 'present' && afterCode.narrationTitle !== beforeCode.narrationTitle) {
    return op;
  }
  if (t.explicitSubmit && afterPlayback.status !== 'complete') return op;
  return null;
}

/**
 * Whether a completed heap operation on `beforeKeys` produced the right
 * multiset and order: Insert appends (or keeps a full 15-key heap unchanged),
 * Pop removes the root `beforeKeys[0]` (or keeps empty), and Switch preserves
 * the multiset under the new order.
 */
export function matchesCompletedHeapOutcome(
  beforeKeys: readonly number[],
  op: HeapOperation,
  afterKeys: readonly number[],
  afterOrder: HeapOrder,
): boolean {
  switch (op.kind) {
    case 'insert':
      return beforeKeys.length === HEAP_CAPACITY
        ? sameMultiset(afterKeys, beforeKeys)
        : sameMultiset(afterKeys, [...beforeKeys, op.key]);
    case 'pop':
      return beforeKeys.length === 0
        ? afterKeys.length === 0
        : sameMultiset(afterKeys, beforeKeys.slice(1));
    case 'switchToMin':
      return afterOrder === 'min' && sameMultiset(afterKeys, beforeKeys);
    case 'switchToMax':
      return afterOrder === 'max' && sameMultiset(afterKeys, beforeKeys);
    case 'other':
      return true;
    default:
      return op satisfies never;
  }
}
