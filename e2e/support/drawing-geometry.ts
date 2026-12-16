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
 * Runs inside the page: whether `shape` is a stroked line, polyline or path of zero length with round or square
 * caps, which paints a dot though it has no size. `strokes` says whether a computed style's stroke is painted
 * (strokeShows). A path with no moveto (an empty `d`) has nothing to cap.
 */
export function capDot(shape: Element, strokes: (style: CSSStyleDeclaration) => boolean): boolean {
  if (!['line', 'polyline', 'path'].includes(shape.tagName)) return false;
  const style = getComputedStyle(shape);
  if (!strokes(style) || (style.strokeLinecap !== 'round' && style.strokeLinecap !== 'square')) return false;
  if (shape.tagName === 'path' && !/[Mm]/.test(shape.getAttribute('d') ?? '')) return false;
  if (shape.tagName === 'polyline' && (shape as SVGPolylineElement).points.length === 0) return false;
  const box = (shape as SVGGeometryElement).getBBox();
  return box.width === 0 && box.height === 0 && (shape as SVGGeometryElement).getTotalLength() === 0;
}

/**
 * Runs inside the page: every viewport between `shape` and the page that clips what it paints, each named and
 * boxed on screen in CSS pixels. That is each ancestor whose overflow isn't visible (on either axis; an axis left
 * visible isn't cut) or that has paint containment: an HTML element clips to its padding box (scrollbars left
 * out), an outer <svg> to its content box (where `overflow: visible` turns SVG's default clipping off), and a
 * nested <svg> to its x, y, width and height in its parent's units. Any other SVG element (a group) clips nothing
 * by overflow. A transformed viewport is boxed by its corners on screen. An ancestor counts even where an
 * absolutely positioned descendant would escape it, which errs on the side of reporting.
 */
export function clippingViewports(shape: Element): (ScreenBox & { name: string })[] {
  const out: (ScreenBox & { name: string })[] = [];
  for (let el: Element | null = shape.parentElement; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    const contained = style.contain.split(' ').some((value) => value === 'paint' || value === 'strict' || value === 'content');
    const [cutsX, cutsY] = [contained || style.overflowX !== 'visible', contained || style.overflowY !== 'visible'];
    if (!cutsX && !cutsY) continue;
    const tag = `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}>`;
    let box: ScreenBox;
    let what: string;
    if (el instanceof SVGSVGElement && el.ownerSVGElement) {
      const parent = el.parentElement as unknown as SVGGraphicsElement;
      const matrix = parent.getScreenCTM?.() ?? new DOMMatrix();
      const [x, y, w, h] = [el.x.baseVal.value, el.y.baseVal.value, el.width.baseVal.value, el.height.baseVal.value];
      const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([px, py]) => new DOMPoint(px, py).matrixTransform(matrix));
      box = { left: Math.min(...corners.map((p) => p.x)), top: Math.min(...corners.map((p) => p.y)), right: Math.max(...corners.map((p) => p.x)), bottom: Math.max(...corners.map((p) => p.y)) };
      what = 'viewport';
    } else if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) {
      continue;
    } else {
      const rect = el.getBoundingClientRect();
      const outerSvg = el instanceof SVGSVGElement;
      const [bl, br, bt, bb] = [style.borderLeftWidth, style.borderRightWidth, style.borderTopWidth, style.borderBottomWidth].map((v) => parseFloat(v) || 0);
      const [pl, pr, pt, pb] = outerSvg ? [style.paddingLeft, style.paddingRight, style.paddingTop, style.paddingBottom].map((v) => parseFloat(v) || 0) : [0, 0, 0, 0];
      const [width, height] = el instanceof HTMLElement ? [el.offsetWidth, el.offsetHeight] : [el.clientWidth + bl + br, el.clientHeight + bt + bb];
      const [sx, sy] = [width > 0 ? rect.width / width : 1, height > 0 ? rect.height / height : 1];
      const left = rect.left + (el.clientLeft + pl) * sx;
      const top = rect.top + (el.clientTop + pt) * sy;
      box = { left, top, right: left + (el.clientWidth - pl - pr) * sx, bottom: top + (el.clientHeight - pt - pb) * sy };
      what = outerSvg ? 'viewport' : 'padding box';
    }
    const cut = contained ? `paint containment (contain: ${style.contain})` : `overflow ${style.overflowX === style.overflowY ? style.overflowX : `${style.overflowX}/${style.overflowY}`}`;
    out.push({
      name: `${tag}'s ${what} (${cut})`,
      left: cutsX ? box.left : -Infinity,
      right: cutsX ? box.right : Infinity,
      top: cutsY ? box.top : -Infinity,
      bottom: cutsY ? box.bottom : Infinity,
    });
  }
  return out;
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
 * width. A zero-size shape paints no fill or stroke, except a stroked line, polyline or path of zero length with
 * round or square caps (capDot): its cap paints a dot, half the stroke width each way from its point (a square
 * cap on a zero-length path lies along the x axis).
 */
export function paintedBox(shape: SVGGraphicsElement, fills: (style: CSSStyleDeclaration) => boolean, strokes: (style: CSSStyleDeclaration) => boolean): ScreenBox | null {
  const points: DOMPoint[] = [];
  const style = getComputedStyle(shape);
  const box = shape.getBBox();
  const capped = ['line', 'polyline', 'path'].includes(shape.tagName) && strokes(style) && (style.strokeLinecap === 'round' || style.strokeLinecap === 'square');
  // capDot, inlined so this function runs in the page on its own.
  const hasPoint = shape.tagName === 'line' || (shape.tagName === 'path' ? /[Mm]/.test(shape.getAttribute('d') ?? '') : (shape as SVGPolylineElement).points?.length > 0);
  if (capped && hasPoint && box.width === 0 && box.height === 0 && (shape as SVGGeometryElement).getTotalLength() === 0) {
    const half = parseFloat(style.strokeWidth) / 2;
    for (const [x, y] of [
      [box.x - half, box.y - half],
      [box.x + half, box.y - half],
      [box.x - half, box.y + half],
      [box.x + half, box.y + half],
    ]) {
      points.push(new DOMPoint(x, y));
    }
  } else if ((fills(style) || strokes(style)) && (box.width > 0 || box.height > 0)) {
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
