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

/** A box on screen, in CSS pixels. */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Runs inside the page: the screen box of what `shape` paints, or null when it paints nothing. `fills` and
 * `strokes` say whether a computed style's fill and stroke are painted (paintShows and strokeShows). Its own fill counts with its geometry box; its stroke widens
 * that box by half the stroke width each way (today's drawings have no mitred corners, so no join reaches
 * further); and a painted marker at its end (its computed marker-end, with its content's own stroke) counts where
 * it is drawn: placed at the end of the path, turned to the path's direction there (orient auto), scaled by its
 * viewBox (whose origin cancels out against refX and refY) and, unless it is in userSpaceOnUse, by the stroke
 * width. A zero-size shape paints no fill or stroke.
 */
export function paintedBox(shape: SVGGraphicsElement, fills: (style: CSSStyleDeclaration) => boolean, strokes: (style: CSSStyleDeclaration) => boolean): ScreenBox | null {
  const points: DOMPoint[] = [];
  const style = getComputedStyle(shape);
  const box = shape.getBBox();
  if ((fills(style) || strokes(style)) && (box.width > 0 || box.height > 0)) {
    const half = strokes(style) ? parseFloat(style.strokeWidth) / 2 : 0;
    for (const [x, y] of [
      [box.x - half, box.y - half],
      [box.x + box.width + half, box.y - half],
      [box.x - half, box.y + box.height + half],
      [box.x + box.width + half, box.y + box.height + half],
    ]) {
      points.push(new DOMPoint(x, y));
    }
  }
  const id = /url\(["']?[^#"')]*#([^"')]+)["']?\)/.exec(style.markerEnd)?.[1];
  const marker = id ? document.getElementById(id) : null;
  if (marker instanceof SVGMarkerElement && shape instanceof SVGGeometryElement) {
    const length = shape.getTotalLength();
    const end = shape.getPointAtLength(length);
    const back = shape.getPointAtLength(Math.max(0, length - 0.5));
    const angle = length > 0 ? Math.atan2(end.y - back.y, end.x - back.x) : 0;
    const [w, h] = [marker.markerWidth.baseVal.value, marker.markerHeight.baseVal.value];
    const vb = marker.viewBox.baseVal;
    const fitted = vb && vb.width > 0 && vb.height > 0;
    const scale = fitted ? Math.min(w / vb.width, h / vb.height) : 1;
    const units = marker.getAttribute('markerUnits') === 'userSpaceOnUse' ? 1 : parseFloat(style.strokeWidth) || 1;
    const [refX, refY] = [marker.refX.baseVal.value, marker.refY.baseVal.value];
    for (const content of Array.from(marker.querySelectorAll<SVGGraphicsElement>('circle, ellipse, rect, line, polyline, polygon, path, text, image, use'))) {
      const look = getComputedStyle(content);
      if ((!fills(look) && !strokes(look)) || Number(look.opacity) === 0) continue;
      const b = content.getBBox();
      const half = strokes(look) ? parseFloat(look.strokeWidth) / 2 : 0;
      const own = content.transform.baseVal.consolidate()?.matrix ?? new DOMMatrix();
      for (const [x, y] of [
        [b.x - half, b.y - half],
        [b.x + b.width + half, b.y - half],
        [b.x - half, b.y + b.height + half],
        [b.x + b.width + half, b.y + b.height + half],
      ]) {
        const p = new DOMPoint(x, y).matrixTransform(own);
        const [mx, my] = [(p.x - refX) * scale * units, (p.y - refY) * scale * units];
        points.push(new DOMPoint(end.x + mx * Math.cos(angle) - my * Math.sin(angle), end.y + mx * Math.sin(angle) + my * Math.cos(angle)));
      }
    }
  }
  if (!points.length) return null;
  const matrix = shape.getScreenCTM() ?? new DOMMatrix();
  const onScreen = points.map((p) => p.matrixTransform(matrix));
  const xs = onScreen.map((p) => p.x);
  const ys = onScreen.map((p) => p.y);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
