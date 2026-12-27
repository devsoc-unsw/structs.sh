// Bombadil extractors for the graph visualiser (GraphicalGraph.ts): each
// vertex is a `circle` followed by its label `text` directly in the drawing's
// root `svg`, and each edge is a plain `line` (sent to the back) there too.
// Deleted vertices and edges fade to opacity 0 and may stay in the DOM, so
// visibility is read from computed opacity.
import { extract, type Action } from '@antithesishq/bombadil/browser';
import { drawingBox, drawingCenter, siblingTagged, toDrawingMatrix } from './drawingHelpers.ts';
import { effectiveOpacity, isShown } from '../shared/opacity.ts';
import { isDisabledControl, SELECTORS } from './extractors.ts';
import type {
  GraphCapacityControlSnapshot,
  GraphEdgeState,
  GraphSnapshot,
  GraphVertexLabel,
  GraphVertexState,
} from './graphChecks.ts';

const INSERT_VERTEX_LABEL = 'Insert vertex';
const EXPECTED_GRAPH_OPS = [INSERT_VERTEX_LABEL, 'Delete vertex', 'Add edge', 'Delete edge'];

function readLabel(svg: SVGSVGElement, el: Element | null, win: Window): GraphVertexLabel {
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

const isMarker = (value: string): boolean => value !== '' && value !== 'none';

function readEdges(svg: SVGSVGElement, win: Window): GraphEdgeState[] {
  const edges: GraphEdgeState[] = [];
  for (const line of Array.from(svg.querySelectorAll<SVGLineElement>(':scope > line'))) {
    if (!isShown(line, svg, win)) continue;
    const matrix = toDrawingMatrix(svg, line);
    const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(
      matrix,
    );
    const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix);
    const style = win.getComputedStyle(line);
    edges.push({
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      opacity: effectiveOpacity(line, svg, win),
      hasMarker: isMarker(style.markerStart) || isMarker(style.markerEnd),
    });
  }
  return edges;
}

/** The graph drawing: every shown vertex (with its label), edge, and orphaned label count. */
export const graphCell = extract((state): GraphSnapshot => {
  const win = state.window;
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  if (!svg) return { kind: 'absent' };
  const vertices: GraphVertexState[] = [];
  const pairedTexts = new Set<Element>();
  for (const circle of Array.from(svg.querySelectorAll<SVGCircleElement>(':scope > circle'))) {
    if (!isShown(circle, svg, win)) continue;
    const box = drawingBox(svg, circle);
    const labelEl = siblingTagged(circle.nextElementSibling, 'text');
    if (labelEl) pairedTexts.add(labelEl);
    vertices.push({
      cx: box.cx,
      cy: box.cy,
      radius: (box.width + box.height) / 4,
      opacity: effectiveOpacity(circle, svg, win),
      label: readLabel(svg, labelEl, win),
    });
  }
  const orphanLabelCount = Array.from(svg.querySelectorAll<SVGTextElement>(':scope > text')).filter(
    (text) => !pairedTexts.has(text) && isShown(text, svg, win),
  ).length;
  return { kind: 'drawn', vertices, edges: readEdges(svg, win), orphanLabelCount };
});

/** Whether Insert vertex, and whether any other operation, is disabled in Operations. */
export const graphCapacityControlsCell = extract((state): GraphCapacityControlSnapshot => {
  if (!/^\/visualiser\/graphs(?:\/|$)/i.test(state.window.location.pathname)) {
    return { kind: 'absent' };
  }
  const section = state.document.querySelector(SELECTORS.operations);
  if (!section) return { kind: 'absent' };
  const radios = Array.from(section.querySelectorAll('[role="radio"]'));
  if (radios.length === 0) return { kind: 'absent' };
  const labels = new Set(radios.map((radio) => (radio.textContent ?? '').trim()));
  if (!EXPECTED_GRAPH_OPS.every((expected) => labels.has(expected))) {
    return { kind: 'invalid' };
  }
  const insert = radios.find((radio) => (radio.textContent ?? '').trim() === INSERT_VERTEX_LABEL)!;
  return {
    kind: 'present',
    insertDisabled: isDisabledControl(insert),
    otherOpsDisabled: radios.some((radio) => radio !== insert && isDisabledControl(radio)),
  };
});

// Bombadil 0.8.1's runtime JSON uses snake_case (`input_type`, `text_content`,
// `accessible_name`) even though its TypeScript types declare camelCase.
function clickLabel(fingerprint: Record<string, unknown>): string {
  const label =
    fingerprint.accessibleName ??
    fingerprint.accessible_name ??
    fingerprint.textContent ??
    fingerprint.text_content;
  return typeof label === 'string' ? label.trim() : '';
}

function clickIsSubmit(fingerprint: Record<string, unknown>): boolean {
  if (fingerprint.inputType === 'submit' || fingerprint.input_type === 'submit') return true;
  return /^Run\b/i.test(clickLabel(fingerprint));
}

function clickIsReset(fingerprint: Record<string, unknown>): boolean {
  return /^(?:new(?:\s+graph)?|clear)$/i.test(clickLabel(fingerprint));
}

function isGraphSubmitAction(action: Action | null, includeEnter: boolean): boolean {
  if (!action || typeof action !== 'object') return false;
  if ('Custom' in action) {
    return action.Custom.name === 'runGraphSingle' || action.Custom.name === 'runGraphEdge';
  }
  if (includeEnter && 'PressKey' in action) return action.PressKey.code === 13;
  if ('Click' in action || 'DoubleClick' in action) {
    const fp = 'Click' in action ? action.Click.fingerprint : action.DoubleClick.fingerprint;
    return clickIsSubmit(fp as Record<string, unknown>);
  }
  return false;
}

/** Whether the last action clicked New / New graph or Clear, legitimately replacing the graph. */
export const graphResetActionCell = extract((state): boolean => {
  const action = state.lastAction;
  if (!action || typeof action !== 'object') return false;
  if ('Click' in action || 'DoubleClick' in action) {
    const fp = 'Click' in action ? action.Click.fingerprint : action.DoubleClick.fingerprint;
    return clickIsReset(fp as Record<string, unknown>);
  }
  return false;
});

/** Whether the last action may have submitted a new graph operation mid-run (includes Enter). */
export const graphSubmitActionCell = extract((state): boolean =>
  isGraphSubmitAction(state.lastAction, true),
);

/**
 * Whether the last action explicitly submitted a graph operation via a submit
 * click or `runGraphSingle`/`runGraphEdge` (excludes Enter, which on a focused
 * Replay button replays the prior run rather than submitting a new one).
 */
export const graphExplicitSubmitCell = extract((state): boolean =>
  isGraphSubmitAction(state.lastAction, false),
);
