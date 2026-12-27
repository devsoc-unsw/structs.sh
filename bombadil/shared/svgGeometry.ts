// Pure DOM SVG geometry helpers shared by visualiser and crumbs extractors.
// Geometry is read in the drawing's own units with the stage camera removed.
// Registers no Bombadil extractor.

/** Transform from `shape`'s local SVG units into `svg`'s drawing units (camera removed). */
export function toDrawingMatrix(svg: SVGSVGElement, shape: SVGGraphicsElement): DOMMatrix {
  const fromScreen = svg.getScreenCTM()?.inverse();
  const onScreen = shape.getScreenCTM();
  return fromScreen && onScreen ? fromScreen.multiply(onScreen) : new DOMMatrix();
}

/** An axis-aligned box in the drawing's own units. */
export type DrawingBox = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
};

/** `shape`'s bounding box in the drawing's own units. */
export function drawingBox(svg: SVGSVGElement, shape: SVGGraphicsElement): DrawingBox {
  const box = shape.getBBox();
  const matrix = toDrawingMatrix(svg, shape);
  const corners = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return {
    left,
    right,
    top,
    bottom,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  };
}

/** `shape`'s centre in the drawing's own units. */
export function drawingCenter(
  svg: SVGSVGElement,
  shape: SVGGraphicsElement,
): { cx: number; cy: number } {
  const { cx, cy } = drawingBox(svg, shape);
  return { cx, cy };
}

/** `el` when it is a `tag` element, else null. */
export const siblingTagged = (el: Element | null | undefined, tag: string): Element | null =>
  el && el.tagName.toLowerCase() === tag ? el : null;
