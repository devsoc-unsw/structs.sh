// Bombadil extractor for the tree drawings (GenericGraphicalTreeNode, shared
// by the binary search and AVL tree visualisers). Each node is a `circle`
// followed by its value `text`, and each edge a `line` with an arrowhead
// marker. Faded elements stay in the DOM at opacity 0, so visibility is read
// from computed opacity (shared/opacity.ts).
import { extract } from '@antithesishq/bombadil/browser';
import { drawingBox, drawingCenter, siblingTagged, toDrawingMatrix } from './drawingHelpers.ts';
import { effectiveOpacity, isShown } from '../shared/opacity.ts';
import { SELECTORS } from './extractors.ts';
import type { TreeEdgeState, TreeNodeLabel, TreeNodeState, TreeSnapshot } from './treeChecks.ts';

function readNodeLabel(svg: SVGSVGElement, labelEl: Element | null, win: Window): TreeNodeLabel {
  if (!labelEl || !isShown(labelEl, svg, win)) return { kind: 'missing' };
  const raw = (labelEl.textContent ?? '').trim();
  if (!/^-?\d+$/.test(raw)) return { kind: 'invalid' };
  return {
    kind: 'integer',
    value: Number(raw),
    ...drawingCenter(svg, labelEl as SVGGraphicsElement),
    opacity: effectiveOpacity(labelEl, svg, win),
  };
}

/** The tree drawing: every shown node with its label, and every shown edge. */
export const treeCell = extract((state): TreeSnapshot => {
  const win = state.window;
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  if (!svg) return { kind: 'absent' };

  const nodes: TreeNodeState[] = [];
  for (const circle of Array.from(svg.querySelectorAll<SVGCircleElement>(':scope > circle'))) {
    if (!isShown(circle, svg, win)) continue;
    const box = drawingBox(svg, circle);
    nodes.push({
      cx: box.cx,
      cy: box.cy,
      radius: (box.width + box.height) / 4,
      opacity: effectiveOpacity(circle, svg, win),
      label: readNodeLabel(svg, siblingTagged(circle.nextElementSibling, 'text'), win),
    });
  }

  const edges: TreeEdgeState[] = [];
  for (const line of Array.from(svg.querySelectorAll<SVGLineElement>(':scope > line'))) {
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

  return { kind: 'drawn', nodes, edges };
});
