/**
 * Helpers that run inside the page to judge a visualiser drawing's shapes: whether a shape's paint shows, and
 * where a shape is in the drawing's own units. They use nothing outside themselves, so a reader can pass their
 * source into the page (`paintShows.toString()`). The sorting reader (sorting-view.ts) and the linked list reader
 * (list-view.ts) both use them.
 */

/** A box in a drawing's own units. */
export interface DrawingBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
}

/**
 * Runs inside the page: whether a computed style's paint shows, so a shape filled with nothing, with
 * fill-opacity 0, or with a colour whose alpha is 0 (`transparent`, `rgba(…, 0)`, `rgb(… / 0)`) counts as hidden.
 */
export function paintShows(style: CSSStyleDeclaration): boolean {
  if (style.fill === 'none' || style.fill === 'transparent' || Number(style.fillOpacity) === 0) return false;
  const comma = /^rgba?\(([^)]*)\)$/.exec(style.fill)?.[1].split(',');
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(style.fill);
  const alpha = slash ? Number(slash[1]) / (slash[2] ? 100 : 1) : comma?.length === 4 ? Number(comma[3]) : 1;
  return alpha > 0;
}

/**
 * Runs inside the page: whether a computed style's stroke shows, so a line stroked with nothing, with
 * stroke-opacity 0, a width of 0, or a colour whose alpha is 0 counts as hidden.
 */
export function strokeShows(style: CSSStyleDeclaration): boolean {
  if (style.stroke === 'none' || style.stroke === 'transparent' || Number(style.strokeOpacity) === 0) return false;
  if (!(parseFloat(style.strokeWidth) > 0)) return false;
  const comma = /^rgba?\(([^)]*)\)$/.exec(style.stroke)?.[1].split(',');
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(style.stroke);
  const alpha = slash ? Number(slash[1]) / (slash[2] ? 100 : 1) : comma?.length === 4 ? Number(comma[3]) : 1;
  return alpha > 0;
}

/**
 * Runs inside the page: `shape`'s box in the drawing's own units, with any transform on it or its groups
 * applied, and the drawing's own place on screen (the stage camera's pan and zoom) taken back out.
 */
export function drawingBox(svg: SVGSVGElement | SVGElement, shape: SVGGraphicsElement): DrawingBox {
  const box = shape.getBBox();
  const fromScreen = (svg as SVGGraphicsElement).getScreenCTM()?.inverse();
  const onScreen = shape.getScreenCTM();
  const matrix = fromScreen && onScreen ? fromScreen.multiply(onScreen) : new DOMMatrix();
  const corners = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
}

/**
 * Runs inside the page: how strongly `element` shows, from 0 to 1. It is the product of the opacity of the
 * element and of every ancestor up to the document, so fading the stage or the page around the drawing counts;
 * it is 0 when any of them has display: none, or the element has visibility hidden or collapse.
 */
export function shownStrength(element: Element): number {
  let value = 1;
  for (let el: Element | null = element; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.display === 'none') return 0;
    if (el === element && (style.visibility === 'hidden' || style.visibility === 'collapse')) return 0;
    value *= Number(style.opacity);
  }
  return value;
}

/**
 * Runs inside the page: the arrowhead painted at the end of `line` (its computed marker-end): its fill, and how far
 * its tip is past the line's end. Null when none is painted. Today's markers each hold one filled triangle, turned
 * to the line's direction and drawn in the drawing's own units (a marker without `markerUnits` grows with the line's
 * width). `fills` is paintShows.
 */
export function arrowheadOf(line: Element, fills: (style: CSSStyleDeclaration) => boolean): { fill: string; tip: number; orient: string } | null {
  const id = /#([^"')]+)/.exec(getComputedStyle(line).markerEnd)?.[1];
  const marker = id ? document.getElementById(id) : null;
  const triangle = marker?.querySelector('path');
  if (!(marker instanceof SVGMarkerElement) || !triangle || !fills(getComputedStyle(triangle))) return null;
  const box = triangle.getBBox();
  const scale = marker.getAttribute('markerUnits') === 'userSpaceOnUse' ? 1 : parseFloat(getComputedStyle(line).strokeWidth);
  return { fill: getComputedStyle(triangle).fill, orient: marker.getAttribute('orient') || '0', tip: (box.x + box.width - marker.refX.baseVal.value) * scale };
}

/** A box on screen, in CSS pixels. */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Runs inside the page: the screen box of what `shape` paints, or null when it paints nothing. `fills` and
 * `strokes` say whether a computed style's fill and stroke are painted (paintShows and strokeShows). A stroke widens
 * the shape's own box by half its width each way, a <line> has no inside to fill, and an arrowhead (`headOf` is arrowheadOf) adds a square as big as
 * itself around the line's end.
 */
export function paintedBox(shape: SVGGraphicsElement, fills: (style: CSSStyleDeclaration) => boolean, strokes: (style: CSSStyleDeclaration) => boolean, headOf: typeof arrowheadOf): ScreenBox | null {
  const style = getComputedStyle(shape);
  const box = shape.getBBox();
  const around = (left: number, top: number, right: number, bottom: number, by: number) => [
    new DOMPoint(left - by, top - by),
    new DOMPoint(right + by, top - by),
    new DOMPoint(left - by, bottom + by),
    new DOMPoint(right + by, bottom + by),
  ];
  const points: DOMPoint[] = [];
  if (((shape.tagName !== 'line' && fills(style)) || strokes(style)) && (box.width > 0 || box.height > 0)) {
    points.push(...around(box.x, box.y, box.x + box.width, box.y + box.height, strokes(style) ? parseFloat(style.strokeWidth) / 2 : 0));
  }
  const head = headOf(shape, fills);
  if (head && shape instanceof SVGGeometryElement) {
    const end = shape.getPointAtLength(shape.getTotalLength());
    points.push(...around(end.x, end.y, end.x, end.y, head.tip));
  }
  if (!points.length) return null;
  const matrix = shape.getScreenCTM() ?? new DOMMatrix();
  const onScreen = points.map((p) => p.matrixTransform(matrix));
  const xs = onScreen.map((p) => p.x);
  const ys = onScreen.map((p) => p.y);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
