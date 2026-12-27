// Pure predicates over the hash table drawing (HashTableCanvas): eleven
// buckets in a row, a probe pointer underneath and a wrap-around arrow.
// Nothing here imports Bombadil, so Node can load it directly in
// hashTableChecks.test.mjs; hashTableProperties.ts wraps them in properties.
import {
  isSettledPlayback,
  type CodePanelStateInput,
  type PlaybackStateInput,
} from './playbackChecks.ts';

/** What one bucket holds: nothing, a tombstone (`DEL`), a key, or unreadable text. */
export type HashSlotKind =
  | { kind: 'empty' }
  | { kind: 'tombstone' }
  | { kind: 'occupied'; key: number }
  | { kind: 'invalid' };

/** One drawn bucket, in the drawing's own units. */
export type HashBucketState = {
  slotAttr: number | null;
  indexLabel: number | null;
  cx: number;
  bottom: number;
  width: number;
  height: number;
  dashed: boolean;
  valueOpacity: number;
  slot: HashSlotKind;
};

/** The probe pointer under the buckets: hidden, or shown at its centre. */
export type HashPointerState = { kind: 'hidden' } | { kind: 'shown'; cx: number; cy: number };

/** The hash table drawing: absent, loading (an empty svg), or drawn. */
export type HashTableSnapshot =
  | { kind: 'absent' }
  | { kind: 'loading' }
  | {
      kind: 'drawn';
      buckets: HashBucketState[];
      wrapCount: number;
      wrapShown: boolean;
      pointerCount: number;
      pointer: HashPointerState;
    };

/** The operation a narration title names. */
export type HashOperation =
  | { kind: 'insert'; key: number }
  | { kind: 'search'; key: number }
  | { kind: 'delete'; key: number }
  | { kind: 'other' };

type KeyedOperation = Exclude<HashOperation, { kind: 'other' }>;

export const HASH_TABLE_CAPACITY = 11;
const FIRST_BUCKET_CX = 95;
const BUCKET_PITCH = 60;
const BUCKET_SIZE = 50;
const BUCKET_BOTTOM = 220;
const GEOMETRY_TOLERANCE = 6;
const SIZE_TOLERANCE = 4;
const POINTER_CY_MIN = 235;
const POINTER_CY_MAX = 275;
const POINTER_CX_MIN = 83;
const POINTER_CX_MAX = 707;
/** Settled keys show at least this strongly (resting tombstone `fill-opacity` is 0.75). */
const SETTLED_VALUE_OPACITY = 0.7;
const MAX_SHARE_KEY = 99;
const OPERATION_TITLE = /^(insert|search|delete)\s+(-?\d+)$/i;

/** The operation and key a narration title like `Insert 12` names, else `other`. */
export function parseHashOperationTitle(title: string): HashOperation {
  const match = OPERATION_TITLE.exec(title.trim().replace(/\s+/g, ' '));
  const key = match ? Number(match[2]) : NaN;
  if (!match || !Number.isInteger(key)) return { kind: 'other' };
  return { kind: match[1].toLowerCase() as KeyedOperation['kind'], key };
}

const homeOf = (key: number): number =>
  ((key % HASH_TABLE_CAPACITY) + HASH_TABLE_CAPACITY) % HASH_TABLE_CAPACITY;

/**
 * Eleven readable slots with distinct integer keys, each reachable by linear
 * probing: no empty slot between a key's home bucket and where it sits.
 */
export function isValidLinearProbingTable(slots: readonly HashSlotKind[]): boolean {
  if (slots.length !== HASH_TABLE_CAPACITY) return false;
  const keys = slots.flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));
  if (slots.some((slot) => slot.kind === 'invalid') || !keys.every(Number.isInteger)) return false;
  if (new Set(keys).size !== keys.length) return false;
  return slots.every((slot, index) => {
    if (slot.kind !== 'occupied') return true;
    for (let i = homeOf(slot.key); i !== index; i = (i + 1) % HASH_TABLE_CAPACITY) {
      if (slots[i].kind === 'empty') return false;
    }
    return true;
  });
}

/** A slot's 2-character share-link chunk, or null when a share link cannot hold it. */
function shareChunk(slot: HashSlotKind): string | null {
  switch (slot.kind) {
    case 'empty':
      return '--';
    case 'tombstone':
      return 'xx';
    case 'occupied':
      return Number.isInteger(slot.key) && slot.key >= 0 && slot.key <= MAX_SHARE_KEY
        ? String(slot.key).padStart(2, '0')
        : null;
    case 'invalid':
      return null;
    default:
      return slot satisfies never;
  }
}

/** The share-link data segment for `slots` (`empty`, or `s` plus 2 characters a slot). */
export function encodeHashShareSegment(slots: readonly HashSlotKind[]): string | null {
  if (slots.length !== HASH_TABLE_CAPACITY) return null;
  const chunks = slots.map(shareChunk);
  if (chunks.some((chunk) => chunk === null)) return null;
  if (slots.every((slot) => slot.kind === 'empty')) return 'empty';
  return `s${chunks.join('')}`;
}

function decodeShareChunk(chunk: string): HashSlotKind | null {
  if (chunk === '--') return { kind: 'empty' };
  if (/^xx$/i.test(chunk)) return { kind: 'tombstone' };
  if (/^[0-9]{2}$/.test(chunk)) return { kind: 'occupied', key: Number(chunk) };
  return null;
}

/** The slots a share-link data segment describes, when it is a valid probing table. */
export function decodeValidHashShareSlots(
  segment: string | null | undefined,
): HashSlotKind[] | null {
  if (!segment) return null;
  if (segment === 'empty') {
    return Array.from({ length: HASH_TABLE_CAPACITY }, (): HashSlotKind => ({ kind: 'empty' }));
  }
  if (!/^s/i.test(segment) || segment.length !== 1 + 2 * HASH_TABLE_CAPACITY) return null;
  const slots = Array.from({ length: HASH_TABLE_CAPACITY }, (_, i) =>
    decodeShareChunk(segment.slice(1 + 2 * i, 3 + 2 * i)),
  );
  if (!slots.every((slot): slot is HashSlotKind => slot !== null)) return null;
  return isValidLinearProbingTable(slots) ? slots : null;
}

const sameSlot = (a: HashSlotKind, b: HashSlotKind): boolean =>
  a.kind === b.kind && (a.kind !== 'occupied' || (b.kind === 'occupied' && a.key === b.key));

/** The same slots, kind for kind and key for key. */
export function sameHashSlots(a: readonly HashSlotKind[], b: readonly HashSlotKind[]): boolean {
  return a.length === b.length && a.every((slot, i) => sameSlot(slot, b[i]));
}

const near = (value: number, target: number, tolerance: number): boolean =>
  Math.abs(value - target) <= tolerance;

const inRange = (value: number, min: number, max: number): boolean =>
  Number.isFinite(value) && value >= min && value <= max;

function isBucketValid(bucket: HashBucketState, i: number): boolean {
  const { cx, bottom, width, height, valueOpacity, slot } = bucket;
  if (bucket.slotAttr !== i || bucket.indexLabel !== i) return false;
  if (![cx, bottom, width, height, valueOpacity].every(Number.isFinite)) return false;
  if (!near(cx, FIRST_BUCKET_CX + i * BUCKET_PITCH, GEOMETRY_TOLERANCE)) return false;
  if (!near(bottom, BUCKET_BOTTOM, GEOMETRY_TOLERANCE)) return false;
  if (!near(width, BUCKET_SIZE, SIZE_TOLERANCE) || !near(height, BUCKET_SIZE, SIZE_TOLERANCE)) {
    return false;
  }
  if (slot.kind === 'invalid' || (slot.kind === 'occupied' && !Number.isInteger(slot.key))) {
    return false;
  }
  return bucket.dashed === (slot.kind === 'tombstone');
}

/** Eleven buckets in order with dashed tombstones, one wrap arrow, and one in-bounds pointer. */
export function areHashTableBucketsValid(snapshot: HashTableSnapshot): boolean {
  if (snapshot.kind === 'absent' || snapshot.kind === 'loading') return true;
  if (snapshot.buckets.length !== HASH_TABLE_CAPACITY) return false;
  if (snapshot.wrapCount !== 1 || snapshot.pointerCount !== 1) return false;
  if (!snapshot.buckets.every(isBucketValid)) return false;
  const { pointer } = snapshot;
  return (
    pointer.kind === 'hidden' ||
    (inRange(pointer.cx, POINTER_CX_MIN, POINTER_CX_MAX) &&
      inRange(pointer.cy, POINTER_CY_MIN, POINTER_CY_MAX))
  );
}

const isOccupiedBy = (slot: HashSlotKind, key: number): boolean =>
  slot.kind === 'occupied' && slot.key === key;
const isFree = (slot: HashSlotKind): boolean => slot.kind === 'empty' || slot.kind === 'tombstone';

const isFirstFree = (slots: readonly HashSlotKind[], index: number, key: number): boolean => {
  for (let i = homeOf(key); i !== index; i = (i + 1) % HASH_TABLE_CAPACITY) {
    if (isFree(slots[i])) return false;
  }
  return true;
};

function matchesCompletedOp(slots: readonly HashSlotKind[], codePanel: CodePanelStateInput): boolean {
  if (codePanel.kind !== 'present' || codePanel.narrationState !== 'done') return true;
  const op = parseHashOperationTitle(codePanel.narrationTitle);
  if (op.kind === 'insert') {
    return slots.some((slot) => isOccupiedBy(slot, op.key)) || !slots.some(isFree);
  }
  return op.kind === 'delete' ? !slots.some((slot) => isOccupiedBy(slot, op.key)) : true;
}

/** Settled table: valid buckets, hidden wrap/idle pointer, full visibility, probing and outcome. */
export function isSettledHashTableValid(
  snapshot: HashTableSnapshot,
  playback: PlaybackStateInput,
  codePanel: CodePanelStateInput,
): boolean {
  if (!isSettledPlayback(playback) || snapshot.kind === 'absent') return true;
  if (snapshot.kind === 'loading') {
    return !(playback.kind === 'present' && playback.readout.kind === 'steps');
  }
  if (!areHashTableBucketsValid(snapshot) || snapshot.wrapShown) return false;
  if (playback.kind === 'present' && playback.status === 'idle' && snapshot.pointer.kind !== 'hidden') {
    return false;
  }
  if (snapshot.buckets.some((bucket) => bucket.valueOpacity < SETTLED_VALUE_OPACITY)) return false;
  const slots = snapshot.buckets.map((bucket) => bucket.slot);
  if (!isValidLinearProbingTable(slots)) return false;
  return playback.kind === 'present' && playback.status === 'complete'
    ? matchesCompletedOp(slots, codePanel)
    : true;
}

/** Whether bucket `idx` moving from `before` to `after` is a single legal step of `op`. */
function isOperationChange(
  before: readonly HashSlotKind[],
  after: readonly HashSlotKind[],
  idx: number,
  op: KeyedOperation,
): boolean {
  const [from, to] = [before[idx], after[idx]];
  switch (op.kind) {
    case 'search':
      return false;
    case 'delete':
      return (
        (isOccupiedBy(from, op.key) && to.kind === 'tombstone') ||
        (from.kind === 'tombstone' && isOccupiedBy(to, op.key))
      );
    case 'insert':
      return (
        (isFree(from) && isOccupiedBy(to, op.key) && isFirstFree(before, idx, op.key)) ||
        (isOccupiedBy(from, op.key) && isFree(to) && isFirstFree(after, idx, op.key))
      );
    default:
      return op satisfies never;
  }
}

/**
 * One step of `op` (forwards or seeking backwards): Search changes nothing;
 * Delete turns at most its key into a tombstone; Insert fills at most the
 * first free bucket in probe order (reusing an earlier tombstone).
 */
export function isValidHashOperationStep(
  before: readonly HashSlotKind[],
  after: readonly HashSlotKind[],
  op: HashOperation,
): boolean {
  if (before.length !== HASH_TABLE_CAPACITY || after.length !== HASH_TABLE_CAPACITY) return false;
  if (op.kind === 'other') return true;
  const changed = before.flatMap((slot, i) => (sameSlot(slot, after[i]) ? [] : [i]));
  if (changed.length === 0) return true;
  return changed.length === 1 && isOperationChange(before, after, changed[0], op);
}

/**
 * Whether a step into `afterCode` can be checked against its narrated
 * operation: it names Insert, Search or Delete, and the step started either
 * settled or already inside the same operation.
 */
export function canTrackHashStepFrom(
  beforePlayback: PlaybackStateInput,
  beforeCode: CodePanelStateInput,
  afterCode: CodePanelStateInput,
): boolean {
  if (afterCode.kind !== 'present' || afterCode.narrationState === 'idle') return false;
  if (parseHashOperationTitle(afterCode.narrationTitle).kind === 'other') return false;
  if (isSettledPlayback(beforePlayback)) return true;
  return (
    beforeCode.kind === 'present' &&
    beforeCode.narrationState !== 'idle' &&
    beforeCode.narrationTitle.trim() === afterCode.narrationTitle.trim()
  );
}
