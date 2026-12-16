import type { HeapOrder } from '@/Services/crumbs/crumbs';
import { HEAP_CAPACITY, type HeapState, isHeap, isHeapKey, readHeapState } from './heapState';

export type ParsedHeapShare =
  | { kind: 'heap'; state: HeapState }
  | { kind: 'insertInOrder'; order: HeapOrder; keys: number[] };

const KEY_LIST = /^(?:[0-9]{2})+$/;
const PREFIXED = /^(min|max)(?:-(.*))?$/i;

const parseKeys = (text: string): number[] | undefined => {
  if (!KEY_LIST.test(text) || text.length > HEAP_CAPACITY * 2) return undefined;
  return Array.from({ length: text.length / 2 }, (_, i) => Number(text.slice(i * 2, i * 2 + 2)));
};

/** Encodes a heap as one URL segment: the order, then a dash and two digits per key in array order. */
export const encodeHeapShare = (state: HeapState): string => {
  const { order } = state;
  const items = Array.from(state.items);
  if (items.length > HEAP_CAPACITY) {
    throw new Error(
      `Heap share encoding holds at most ${HEAP_CAPACITY} keys, got ${items.length}.`
    );
  }
  const bad = items.findIndex((key) => !isHeapKey(key));
  if (bad !== -1) {
    throw new Error(`Heap share encoding needs keys from 0 to 99, got ${String(items[bad])}.`);
  }
  if (!isHeap(order, items)) {
    throw new Error(`Heap share encoding needs a ${order}-heap, got [${items.join(', ')}].`);
  }
  if (items.length === 0) return order;
  return `${order}-${items.map((key) => String(key).padStart(2, '0')).join('')}`;
};

export const decodeHeapShare = (segment: string | undefined): ParsedHeapShare | undefined => {
  if (!segment) return undefined;
  const prefixed = PREFIXED.exec(segment);
  if (prefixed) {
    const order = prefixed[1].toLowerCase() as HeapOrder;
    if (prefixed[2] === undefined) return { kind: 'heap', state: { order, items: [] } };
    const keys = parseKeys(prefixed[2]);
    if (!keys) return undefined;
    return isHeap(order, keys)
      ? { kind: 'heap', state: { order, items: keys } }
      : { kind: 'insertInOrder', order, keys };
  }
  const keys = parseKeys(segment);
  return keys ? { kind: 'insertInOrder', order: 'max', keys } : undefined;
};

/** Reads a decoded share link back, or undefined when it isn't one `decodeHeapShare` could give. */
export const readParsedHeapShare = (value: unknown): ParsedHeapShare | undefined => {
  if (typeof value !== 'object' || value === null) return undefined;
  const share = value as { kind?: unknown; state?: unknown; order?: unknown; keys?: unknown };
  switch (share.kind) {
    case 'heap': {
      const state = readHeapState(share.state);
      return state && { kind: 'heap', state };
    }
    case 'insertInOrder': {
      const { order, keys } = share;
      if (order !== 'min' && order !== 'max') return undefined;
      if (!Array.isArray(keys) || keys.length === 0 || keys.length > HEAP_CAPACITY) {
        return undefined;
      }
      const copy: unknown[] = Array.from(keys);
      return copy.every(isHeapKey) ? { kind: 'insertInOrder', order, keys: copy } : undefined;
    }
    default:
      return undefined;
  }
};
