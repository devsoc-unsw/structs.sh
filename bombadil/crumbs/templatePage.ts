// DOM readers for the six array and tree Crumbs templates (3b): reads every
// sorting/tree stage SVG's full bar, pointer, node and edge geometry in drawing
// units, reads TargetTree (<figure aria-label="Target tree">), and reads dual
// stage header counters. Registers no Bombadil extractor.
import { effectiveOpacity, isShown } from '../shared/opacity.ts';
import { drawingBox, drawingCenter, siblingTagged, toDrawingMatrix } from '../shared/svgGeometry.ts';
import { readFade, type AnimatedNode, type DrawingFade } from '../visualiser/fadeChecks.ts';
import type { SortingBarLabel, SortingBarState, SortingPointerState, SortingSnapshot } from '../visualiser/sortingChecks.ts';
import type { TreeEdgeState, TreeNodeLabel, TreeNodeState, TreeSnapshot } from '../visualiser/treeChecks.ts';
import { textOf } from './crumbsPage.ts';
import { seenText } from './swapPage.ts';
import { arrayCrumbOf } from './swapWatch.ts';
import type { SeenTargetEdge, SeenTargetNode, SeenTargetTree } from './templateDrawChecks.ts';
import type { SeenStageHeader } from './templateReadoutChecks.ts';

export type RawStageDrawing =
  | { kind: 'sort'; id: string; snapshot: SortingSnapshot; fade: DrawingFade }
  | { kind: 'tree'; id: string; treeKind: 'bst' | 'avl'; snapshot: TreeSnapshot; fade: DrawingFade };

const INT_RE = /^-?\d+$/;

function readBarLabel(svg: SVGSVGElement, labelEl: Element | null, win: Window): SortingBarLabel {
  if (!labelEl || !isShown(labelEl, svg, win)) return { kind: 'missing' };
  const raw = textOf(labelEl);
  if (!INT_RE.test(raw)) return { kind: 'invalid' };
  return {
    kind: 'integer',
    value: Number(raw),
    ...drawingCenter(svg, labelEl as SVGGraphicsElement),
    opacity: effectiveOpacity(labelEl, svg, win),
  };
}

function readSortingSvg(svg: SVGSVGElement, win: Window): SortingSnapshot {
  const bars: SortingBarState[] = [];
  for (const rect of Array.from(svg.querySelectorAll<SVGRectElement>(':scope > rect'))) {
    if (!isShown(rect, svg, win)) continue;
    const box = drawingBox(svg, rect);
    bars.push({
      x: box.left,
      cx: box.cx,
      bottom: box.bottom,
      height: box.height,
      opacity: effectiveOpacity(rect, svg, win),
      label: readBarLabel(svg, siblingTagged(rect.nextElementSibling, 'text'), win),
    });
  }
  const shownPointers: SortingPointerState[] = [];
  for (const poly of Array.from(svg.querySelectorAll<SVGPolygonElement>(':scope > polygon'))) {
    if (!isShown(poly, svg, win)) continue;
    shownPointers.push(drawingCenter(svg, poly));
  }
  return { kind: 'drawn', bars, shownPointers };
}

function readTreeLabel(svg: SVGSVGElement, labelEl: Element | null, win: Window): TreeNodeLabel {
  if (!labelEl || !isShown(labelEl, svg, win)) return { kind: 'missing' };
  const raw = textOf(labelEl);
  if (!INT_RE.test(raw)) return { kind: 'invalid' };
  return {
    kind: 'integer',
    value: Number(raw),
    ...drawingCenter(svg, labelEl as SVGGraphicsElement),
    opacity: effectiveOpacity(labelEl, svg, win),
  };
}

function readTreeSvg(svg: SVGSVGElement, win: Window): TreeSnapshot {
  const nodes: TreeNodeState[] = [];
  for (const circle of Array.from(svg.querySelectorAll<SVGCircleElement>(':scope > circle'))) {
    if (!isShown(circle, svg, win)) continue;
    const box = drawingBox(svg, circle);
    nodes.push({
      cx: box.cx,
      cy: box.cy,
      radius: (box.width + box.height) / 4,
      opacity: effectiveOpacity(circle, svg, win),
      label: readTreeLabel(svg, siblingTagged(circle.nextElementSibling, 'text'), win),
    });
  }
  const edges: TreeEdgeState[] = [];
  for (const line of Array.from(svg.querySelectorAll<SVGLineElement>(':scope > line'))) {
    if (!isShown(line, svg, win)) continue;
    const matrix = toDrawingMatrix(svg, line);
    const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(matrix);
    const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix);
    edges.push({ x1: start.x, y1: start.y, x2: end.x, y2: end.y, opacity: effectiveOpacity(line, svg, win) });
  }
  return { kind: 'drawn', nodes, edges };
}

function readStageFade(svg: SVGSVGElement, timeOrigin: number): DrawingFade {
  const nodes = Array.from(svg.querySelectorAll('*')) as unknown as AnimatedNode[];
  return readFade(nodes, timeOrigin);
}

type StageDescriptor = { id: string; kind: 'sort' } | { id: string; kind: 'tree'; treeKind: 'bst' | 'avl' };

function stageDescriptors(reply: string): StageDescriptor[] {
  const crumb = arrayCrumbOf(reply);
  switch (crumb.template) {
    case 'quicksort-most-comparisons':
    case 'bubble-exact-passes':
      return [{ id: 'visualiser-canvas', kind: 'sort' }];
    case 'insertion-beats-merge':
      return [{ id: 'crumbs-insertion-canvas', kind: 'sort' }, { id: 'crumbs-merge-canvas', kind: 'sort' }];
    case 'avl-most-rotations':
      return [{ id: 'visualiser-canvas', kind: 'tree', treeKind: 'avl' }];
    case 'bst-forced-order':
      return [{ id: 'visualiser-canvas', kind: 'tree', treeKind: 'bst' }];
    case 'upset-bst-beats-avl':
      return [
        { id: 'crumbs-bst-canvas', kind: 'tree', treeKind: 'bst' },
        { id: 'crumbs-avl-canvas', kind: 'tree', treeKind: 'avl' },
      ];
    default:
      return crumb satisfies never;
  }
}

/** Reads every stage SVG for `reply` with full bar/tree geometry and svg.js fade status. */
export function readStageDrawings(doc: Document, win: Window, reply: string): RawStageDrawing[] {
  const origin = win.performance.timeOrigin;
  return stageDescriptors(reply).map((desc): RawStageDrawing => {
    const el = doc.getElementById(desc.id);
    const svg = el instanceof SVGSVGElement ? el : null;
    const fade: DrawingFade = svg ? readStageFade(svg, origin) : { status: 'still' };
    if (desc.kind === 'sort') {
      return { kind: 'sort', id: desc.id, snapshot: svg ? readSortingSvg(svg, win) : { kind: 'absent' }, fade };
    }
    return { kind: 'tree', id: desc.id, treeKind: desc.treeKind, snapshot: svg ? readTreeSvg(svg, win) : { kind: 'absent' }, fade };
  });
}

/** Reads `<figure aria-label="Target tree">` if present and shown, checking visibility and geometry of its parts. */
export function readTargetTree(doc: Document, win: Window): SeenTargetTree {
  const fig = doc.querySelector('main figure[aria-label="Target tree"]');
  if (fig === null || !isShown(fig, doc.body, win)) return { kind: 'absent' };
  const capEl = fig.querySelector('figcaption');
  const caption = capEl === null ? '' : seenText(doc, win, capEl);
  const svg = fig.querySelector('svg');
  if (svg === null || !isShown(svg, doc.body, win)) return { kind: 'present', caption, nodes: [], edges: [] };
  const nodes: SeenTargetNode[] = Array.from(svg.querySelectorAll(':scope > g')).flatMap((g) => {
    const rect = g.querySelector<SVGRectElement>('rect');
    if (rect === null || !isShown(rect, doc.body, win)) return [];
    const box = drawingBox(svg, rect);
    const text = g.querySelector<SVGTextElement>('text');
    const textShown = text !== null && isShown(text, doc.body, win);
    const labelCenter = textShown ? drawingCenter(svg, text) : { cx: NaN, cy: NaN };
    const raw = textShown ? textOf(text) : '';
    return [{
      cx: box.cx,
      cy: box.cy,
      width: box.width,
      height: box.height,
      value: INT_RE.test(raw) ? Number(raw) : null,
      labelCx: labelCenter.cx,
      labelCy: labelCenter.cy,
    }];
  });
  const edges: SeenTargetEdge[] = Array.from(svg.querySelectorAll<SVGLineElement>(':scope > line')).flatMap((line) => {
    if (!isShown(line, doc.body, win)) return [];
    const matrix = toDrawingMatrix(svg, line);
    const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(matrix);
    const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix);
    return [{ x1: start.x, y1: start.y, x2: end.x, y2: end.y }];
  });
  return { kind: 'present', caption, nodes, edges };
}

/** Reads dual-stage `<section aria-label="...">` header titles and live counts. */
export function readStageHeaders(doc: Document, win: Window): SeenStageHeader[] {
  return Array.from(doc.querySelectorAll('main section[aria-label]')).flatMap((section) => {
    const heading = section.querySelector('h2');
    if (heading === null || !isShown(section, doc.body, win)) return [];
    const span = heading.nextElementSibling;
    return [{ region: textOf(heading), count: span?.tagName === 'SPAN' ? textOf(span) : null }];
  });
}
