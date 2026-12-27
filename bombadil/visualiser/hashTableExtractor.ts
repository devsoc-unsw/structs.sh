// Bombadil extractor for the hash table drawing (HashTableCanvas). Each
// bucket is a `g[data-hash-slot]` holding its box, key text and index text;
// the wrap-around arrow is a `g[data-hash-wrap]` and the probe pointer a
// `polygon[data-hash-pointer]`. Faded elements stay in the DOM at opacity 0,
// so visibility is read from computed opacity (shared/opacity.ts).
import { extract } from '@antithesishq/bombadil/browser';
import { drawingBox, drawingCenter } from './drawingHelpers.ts';
import { effectiveOpacity, isShown } from '../shared/opacity.ts';
import { SELECTORS } from './extractors.ts';
import type {
  HashBucketState,
  HashPointerState,
  HashSlotKind,
  HashTableSnapshot,
} from './hashTableChecks.ts';

const UNMEASURED = { cx: NaN, bottom: NaN, width: NaN, height: NaN };

function readSlot(raw: string): HashSlotKind {
  if (raw === '') return { kind: 'empty' };
  if (raw === 'DEL') return { kind: 'tombstone' };
  if (/^-?\d+$/.test(raw)) return { kind: 'occupied', key: Number(raw) };
  return { kind: 'invalid' };
}

function textVisibility(el: Element | null, svg: Element, win: Window): number {
  if (!el) return 0;
  const fillOpacity = Number(win.getComputedStyle(el).fillOpacity);
  return effectiveOpacity(el, svg, win) * (Number.isFinite(fillOpacity) ? fillOpacity : 1);
}

function readBucket(svg: SVGSVGElement, group: Element, win: Window): HashBucketState {
  const attr = group.getAttribute('data-hash-slot');
  const box = group.querySelector<SVGRectElement>('[data-hash-box]');
  const valueEl = group.querySelector<SVGTextElement>('[data-hash-value]');
  const indexEl = group.querySelector<SVGTextElement>('[data-hash-index]');
  const { cx, bottom, width, height } = box ? drawingBox(svg, box) : UNMEASURED;
  const dashAttr = box?.getAttribute('stroke-dasharray')?.trim() ?? '';
  const rawIdx = (indexEl?.textContent ?? '').trim();
  return {
    slotAttr: attr !== null && /^\d+$/.test(attr) ? Number(attr) : null,
    indexLabel: /^\d+$/.test(rawIdx) ? Number(rawIdx) : null,
    cx,
    bottom,
    width,
    height,
    dashed: dashAttr.length > 0 && dashAttr !== 'none',
    valueOpacity: textVisibility(valueEl, svg, win),
    slot: readSlot((valueEl?.textContent ?? '').trim()),
  };
}

/** The hash table drawing: every bucket, the wrap arrow and the probe pointer. */
export const hashTableCell = extract((state): HashTableSnapshot => {
  const win = state.window;
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  if (!svg) return { kind: 'absent' };

  const groups = Array.from(svg.querySelectorAll(':scope > g[data-hash-slot]'));
  if (groups.length === 0 && svg.children.length === 0) return { kind: 'loading' };
  const buckets = groups.map((group) => readBucket(svg, group, win));

  const wraps = Array.from(svg.querySelectorAll(':scope > g[data-hash-wrap]'));
  const pointers = Array.from(
    svg.querySelectorAll<SVGPolygonElement>(':scope > polygon[data-hash-pointer]'),
  );
  const shown = pointers.find((pointer) => isShown(pointer, svg, win));
  const pointer: HashPointerState = shown
    ? { kind: 'shown', ...drawingCenter(svg, shown) }
    : { kind: 'hidden' };

  return {
    kind: 'drawn',
    buckets,
    wrapCount: wraps.length,
    wrapShown: wraps.some((wrap) => isShown(wrap, svg, win)),
    pointerCount: pointers.length,
    pointer,
  };
});
