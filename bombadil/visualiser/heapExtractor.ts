// Bombadil extractors for the heap visualiser (heapScene.ts): each tree node
// is a `circle` followed by its key `text` at the top of the drawing, edges
// are `line`s in `g[data-heap-edges]`, and `g[data-heap-bars]` holds each bar
// as a `rect` followed by its key `text`, then the index label `text`s. The
// Heap order picker is a radio group in the header. Faded elements stay in the
// DOM at opacity 0, so visibility is read from computed opacity.
import { extract, type Action } from '@antithesishq/bombadil/browser';
import { drawingCenter, siblingTagged, toDrawingMatrix } from './drawingHelpers.ts';
import { effectiveOpacity, isShown } from '../shared/opacity.ts';
import { isDisabledControl, SELECTORS } from './extractors.ts';
import type {
  HeapBarState,
  HeapIndexLabelState,
  HeapOrder,
  HeapOrderPickerSnapshot,
  HeapSnapshot,
  HeapTreeNodeState,
  HeapValueLabel,
} from './heapChecks.ts';
import type { TreeEdgeState } from './treeChecks.ts';

/** The Heap order radio group (VariantPicker), shared with heapActions.ts. */
export const HEAP_ORDER_PICKER = '[role="radiogroup"][aria-label="Heap order"]';

const ORDER_LABELS: Record<string, HeapOrder> = { 'Max-heap': 'max', 'Min-heap': 'min' };

/** The Heap order picker's options, which are checked and whether any is disabled. */
export const heapOrderCell = extract((state): HeapOrderPickerSnapshot => {
  const picker = state.document.querySelector(HEAP_ORDER_PICKER);
  if (!picker) return { kind: 'absent' };
  const options = Array.from(picker.querySelectorAll('[role="radio"]'));
  const orders = options.map((option) => ORDER_LABELS[(option.textContent ?? '').trim()]);
  return {
    kind: 'present',
    optionCount: options.length,
    hasMax: orders.includes('max'),
    hasMin: orders.includes('min'),
    checkedOrders: options.flatMap((option, i) => {
      const order = orders[i];
      return option.getAttribute('aria-checked') === 'true' && order ? [order] : [];
    }),
    anyDisabled: options.some(isDisabledControl),
  };
});

function readLabel(svg: SVGSVGElement, el: Element | null, win: Window): HeapValueLabel {
  if (!el || !isShown(el, svg, win)) return { kind: 'missing' };
  const raw = (el.textContent ?? '').trim();
  if (!/^-?\d+$/.test(raw)) return { kind: 'invalid' };
  return {
    kind: 'integer',
    value: Number(raw),
    ...drawingCenter(svg, el as SVGGraphicsElement),
    opacity: effectiveOpacity(el, svg, win),
  };
}

function readEdges(svg: SVGSVGElement, edgesGroup: Element | null, win: Window): TreeEdgeState[] {
  if (!edgesGroup) return [];
  const edges: TreeEdgeState[] = [];
  for (const line of Array.from(edgesGroup.querySelectorAll<SVGLineElement>('line'))) {
    if (!isShown(line, svg, win)) continue;
    const matrix = toDrawingMatrix(svg, line);
    const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(
      matrix,
    );
    const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix);
    edges.push({
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      opacity: effectiveOpacity(line, svg, win),
    });
  }
  return edges;
}

/** The heap drawing: every shown tree node, edge, bar and index label. */
export const heapCell = extract((state): HeapSnapshot => {
  const win = state.window;
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  if (!svg) return { kind: 'absent' };
  const edgesGroup = svg.querySelector('[data-heap-edges]');
  const barsGroup = svg.querySelector('[data-heap-bars]');
  // Not a heap drawing yet, such as while the wasm engine is still loading.
  if (!barsGroup) return { kind: 'absent' };

  const nodes: HeapTreeNodeState[] = [];
  for (const circle of Array.from(svg.querySelectorAll<SVGCircleElement>(':scope > circle'))) {
    if (!isShown(circle, svg, win)) continue;
    nodes.push({
      ...drawingCenter(svg, circle),
      opacity: effectiveOpacity(circle, svg, win),
      label: readLabel(svg, siblingTagged(circle.nextElementSibling, 'text'), win),
    });
  }

  const edges = readEdges(svg, edgesGroup, win);

  const valueTexts = new Set<Element>();
  const bars: HeapBarState[] = [];
  for (const rect of Array.from(barsGroup.querySelectorAll<SVGRectElement>(':scope > rect'))) {
    const valueEl = siblingTagged(rect.nextElementSibling, 'text');
    if (valueEl) valueTexts.add(valueEl);
    if (!isShown(rect, svg, win)) continue;
    bars.push({
      cx: drawingCenter(svg, rect).cx,
      opacity: effectiveOpacity(rect, svg, win),
      label: readLabel(svg, valueEl, win),
    });
  }

  const indexLabels: HeapIndexLabelState[] = [];
  for (const text of Array.from(barsGroup.querySelectorAll<SVGTextElement>(':scope > text'))) {
    if (valueTexts.has(text) || !isShown(text, svg, win)) continue;
    indexLabels.push({
      cx: drawingCenter(svg, text).cx,
      opacity: effectiveOpacity(text, svg, win),
      label: readLabel(svg, text, win),
    });
  }

  return { kind: 'drawn', nodes, edges, bars, indexLabels };
});

// Bombadil 0.8.1's runtime JSON uses snake_case (`input_type`, `text_content`,
// `accessible_name`) even though its TypeScript types declare camelCase.
function clickIsSubmit(fingerprint: Record<string, unknown>): boolean {
  if (fingerprint.inputType === 'submit' || fingerprint.input_type === 'submit') return true;
  const label =
    fingerprint.accessibleName ??
    fingerprint.accessible_name ??
    fingerprint.textContent ??
    fingerprint.text_content;
  return typeof label === 'string' && /^Run\b/i.test(label.trim());
}

function isHeapSubmitAction(action: Action | null, includeEnter: boolean): boolean {
  if (!action || typeof action !== 'object') return false;
  if ('Custom' in action) {
    return action.Custom.name === 'runHeapKey' || action.Custom.name === 'runHeapPop';
  }
  if (includeEnter && 'PressKey' in action) return action.PressKey.code === 13;
  if ('Click' in action || 'DoubleClick' in action) {
    const fp = 'Click' in action ? action.Click.fingerprint : action.DoubleClick.fingerprint;
    return clickIsSubmit(fp as Record<string, unknown>);
  }
  return false;
}

/** Whether the last action may have submitted a new heap operation mid-run (includes Enter). */
export const heapSubmitActionCell = extract((state): boolean =>
  isHeapSubmitAction(state.lastAction, true),
);

/**
 * Whether the last action explicitly submitted a heap operation via a submit
 * click or `runHeapKey`/`runHeapPop` (excludes Enter, which on a focused Replay
 * button replays the prior run rather than submitting a new one).
 */
export const heapExplicitSubmitCell = extract((state): boolean =>
  isHeapSubmitAction(state.lastAction, false),
);
