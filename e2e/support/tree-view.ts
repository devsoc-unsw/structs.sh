import { capDot, drawingBox, paintShows, shownStrength, strokeShows } from './drawing-geometry';
import type { TreeEdgeView, TreeNodeView, TreeView } from './tree-notation';

/**
 * How the binary search tree visualiser's drawing (#visualiser-canvas) is read; tree-notation.ts holds a reading
 * and writes it out for assertions. Only this file knows how the drawing is built: each node is two <line>s (the
 * edges to its children, hidden while it has none), then a <circle>, then the <text> of its value; each line's
 * arrowhead is a <marker> in <defs>. A node or a line that is gone stays in the drawing at opacity 0. All positions
 * below were measured from today's build (dev at 1e3f5e93) and follow its code (updateNodePositions in
 * client/src/visualiser-src/binary-search-tree-visualiser/util/helpers.ts, getPointerStartEndCoordinates in
 * common/helpers.ts):
 *
 * - A node is at its spot on today's grid: x = 40 + 64 × column, y = 40 + 75 × depth, where at rest the column is
 *   its place in order (the leftmost value is column 0) and the depth its distance from the root. Its circle is 50
 *   across (without the stroke), stroked 2 wide. Its number is centred on it (to within 1.5), filled, unstroked, and
 *   the size the same digits take in today's font (Fredoka at weight 400, 24 high), to within 1.5 each way.
 * - An edge is a straight line, stroked 3 wide with no dash, whose arrowhead (its computed marker-end) is a 15 by
 *   15 triangle centred on the line's end and turned to its direction, so its tip is 7.5 past the end. It runs
 *   along the line between the centres of the two nodes it joins, from 26 out of the first to 33.5 short of the
 *   second, so its tip lands 26 from the second's centre; it is sampled at eight points along its length against
 *   that line (to within 1.5) and must end within 3° of its direction. Its ends are found from where it is drawn:
 *   26 back from its start, and 26 on from its tip, along its direction. A tip with no drawn node there may be at
 *   the stub spot today's build points a missing child's edge to, 32 left (`↙`) or right (`↘`) of and 75 below the
 *   node it starts from. Any other end with no drawn node is named by the grid spot it is at, when it is at one
 *   (`·c,d`), else `?`.
 * - Colours are read as the canvas theme's roles (`plain` ink, `accent`, `danger`, `fill`, the node fill, which
 *   is also the colour of a number on a lit node in both themes). A node is `plain` (fill, plain outline and
 *   number), `outline` (fill, accent outline and number), `lit` (accent fill and outline, number in the node fill)
 *   or `red` (fill, danger outline and number); an edge is `plain` (plain line and arrowhead) or `lit` (accent).
 *   Any other mix is written as its roles.
 *
 * A shape counts as drawn when it paints (a line by its stroke alone, as a line has no inside; anything else by its
 * fill or its stroke, each judged on its own: none, opacity 0, a colour whose alpha is 0, or a stroke of no width is
 * unpainted), it has some size (or is a stroked line or path of zero length with round or square caps, which paints
 * a dot: an edge drawn so is marked `zero length`, anything else is stray), and it shows: its own opacity and that
 * of every ancestor up to the document (shownStrength in drawing-geometry.ts) is above 0. An edge's line and its arrowhead are judged apart: a painted
 * arrowhead on an unpainted line is read as an edge marked `arrowhead without a line`, and a painted line with no
 * painted arrowhead as one marked `no arrowhead`. Anything drawn away from the spots above, at another size, at
 * partial opacity, without its fill or stroke, or clipped is marked in the described view, so it fails an equality;
 * any other painted shape is listed as stray.
 */

/** The in-page helpers readTreeView uses, passed in so its source can run inside the page on its own. */
interface TreeHelpers {
  paintShows: typeof paintShows;
  strokeShows: typeof strokeShows;
  drawingBox: typeof drawingBox;
  shownStrength: typeof shownStrength;
  capDot: typeof capDot;
  /** TREE_SHAPES. */
  shapes: string;
}

/** The shapes a drawing can paint, for the stray and on-screen checks: everything but groups and text runs. */
export const TREE_SHAPES = 'circle, ellipse, rect, line, polyline, polygon, path, text, image, use';

/** The source of a page function `(svg, roles) => TreeView`, with readTreeView's helpers bound, for evaluate and stepToTheEnd. */
export const READ_TREE_SOURCE = `(svg, roles) => (${readTreeView.toString()})(svg, roles, { paintShows: ${paintShows.toString()}, strokeShows: ${strokeShows.toString()}, drawingBox: ${drawingBox.toString()}, shownStrength: ${shownStrength.toString()}, capDot: ${capDot.toString()}, shapes: ${JSON.stringify(TREE_SHAPES)} })`;

/** Runs inside the page (through READ_TREE_SOURCE): the tree drawing `svg` as a user sees it. */
function readTreeView(svg: SVGSVGElement, roles: Record<string, string>, helpers: TreeHelpers): TreeView {
  const { paintShows: fills, strokeShows: strokes, drawingBox: boxIn, shownStrength: strength, capDot: dotOf, shapes: PAINTED } = helpers;
  type Point = { x: number; y: number };
  const RADIUS = 26;
  const near = (a: number, b: number, by = 1) => Math.abs(a - b) <= by;
  const signed = (n: number) => {
    const rounded = Math.round(n) || 0;
    return `${rounded > 0 ? '+' : ''}${rounded}`;
  };
  const role = (colour: string) => roles[colour] ?? colour;
  const boxOf = (shape: Element) => boxIn(svg, shape as SVGGraphicsElement);
  // A line paints by its stroke alone; any other shape by its fill or its stroke, each judged on its own.
  const painted = (el: Element) => (el.tagName === 'line' ? strokes(getComputedStyle(el)) : fills(getComputedStyle(el)) || strokes(getComputedStyle(el)));
  const sized = (shape: Element) => {
    const box = boxOf(shape);
    return box.right - box.left > 0 && box.bottom - box.top > 0;
  };
  const drawn = (shape: Element | null): shape is SVGGraphicsElement => !!shape && strength(shape) > 0 && painted(shape) && sized(shape);
  const fade = (value: number) => (near(value, 1, 0.02) ? [] : [`opacity ${value.toFixed(2)}`]);
  const paintMarks = (el: Element, fill: boolean, stroke: boolean) => {
    const style = getComputedStyle(el);
    return [
      ...(fills(style) === fill ? [] : [fill ? 'no fill' : `fill ${role(style.fill)}`]),
      ...(strokes(style) === stroke ? [] : [stroke ? 'no stroke' : `stroke ${role(style.stroke)}`]),
    ];
  };
  // A clip or mask on the shape or anything above it, up to the document, can hide it without changing its box.
  const clipMarks = (shape: Element, stop: Element | null = null) => {
    const marks: string[] = [];
    for (let el: Element | null = shape; el && el !== stop; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.clipPath !== 'none' || (style.maskImage && style.maskImage !== 'none')) marks.push(`clipped on <${el.tagName.toLowerCase()}>`);
    }
    return marks;
  };
  const matrixOf = (shape: SVGGraphicsElement) => svg.getScreenCTM()?.inverse().multiply(shape.getScreenCTM() ?? new DOMMatrix()) ?? new DOMMatrix();
  const used = new Set<Element>();

  // The size today's build draws `content` in at font size 24, measured from a hidden copy in the same font
  // (Fredoka at weight 400), cached once fonts load.
  const store = window as unknown as { treeTextSizes?: Record<string, { width: number; height: number }> };
  const numberSize = (content: string) => {
    const cached = store.treeTextSizes?.[content];
    if (cached) return cached;
    const ns = 'http://www.w3.org/2000/svg';
    const holder = document.createElementNS(ns, 'svg');
    holder.setAttribute('style', 'position: absolute; left: -10000px; top: 0; visibility: hidden');
    const text = document.createElementNS(ns, 'text');
    for (const [name, value] of Object.entries({ x: '0', y: '0', 'dominant-baseline': 'middle', 'text-anchor': 'middle', 'font-family': "'Fredoka Variable', sans-serif", 'font-size': '24', 'font-weight': '400' })) text.setAttribute(name, value);
    text.textContent = content;
    holder.appendChild(text);
    document.body.appendChild(holder);
    const box = text.getBBox();
    holder.remove();
    const measured = { width: box.width, height: box.height };
    if (document.fonts.status === 'loaded') store.treeTextSizes = { ...store.treeTextSizes, [content]: measured };
    return measured;
  };

  // The arrowhead of `line` in its own units: where its tip is from the line's end when the line runs along +x,
  // its fill's role, and what else is off about it. Null when no painted marker is drawn at the line's end.
  const arrowhead = (line: SVGGeometryElement): { tip: Point; colour: string; marks: string[] } | null => {
    const id = /url\(["']?[^#"')]*#([^"')]+)["']?\)/.exec(getComputedStyle(line).markerEnd)?.[1];
    const marker = id ? document.getElementById(id) : null;
    if (!marker || marker.tagName !== 'marker') return null;
    const content = Array.from(marker.querySelectorAll<SVGGraphicsElement>(PAINTED)).filter((shape) => strength(shape) > 0 && painted(shape));
    if (!content.length) return null;
    const m = marker as unknown as SVGMarkerElement;
    const [w, h] = [m.markerWidth.baseVal.value, m.markerHeight.baseVal.value];
    const vb = m.viewBox.baseVal;
    const scale = vb && vb.width > 0 && vb.height > 0 ? Math.min(w / vb.width, h / vb.height) : 1;
    const origin = vb && vb.width > 0 ? { x: vb.x, y: vb.y } : { x: 0, y: 0 };
    const shift = vb && vb.width > 0 ? { x: (w - vb.width * scale) / 2, y: (h - vb.height * scale) / 2 } : { x: 0, y: 0 };
    const units = m.getAttribute('markerUnits') === 'userSpaceOnUse' ? 1 : parseFloat(getComputedStyle(line).strokeWidth) || 1;
    const toLine = (p: Point) => ({
      x: ((p.x - origin.x) * scale + shift.x - ((m.refX.baseVal.value - origin.x) * scale + shift.x)) * units,
      y: ((p.y - origin.y) * scale + shift.y - ((m.refY.baseVal.value - origin.y) * scale + shift.y)) * units,
    });
    const points: Point[] = content.flatMap((shape) => {
      const own = shape.transform.baseVal.consolidate()?.matrix ?? new DOMMatrix();
      const local: Point[] =
        shape instanceof SVGGeometryElement && shape.getTotalLength() > 0
          ? Array.from({ length: 65 }, (_, i) => shape.getPointAtLength((shape.getTotalLength() * i) / 64))
          : (() => {
              const b = shape.getBBox();
              return [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x, y: b.y + b.height }, { x: b.x + b.width, y: b.y + b.height }];
            })();
      return local.map((p) => toLine(new DOMPoint(p.x, p.y).matrixTransform(own)));
    });
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const tip = points.reduce((best, p) => (p.x > best.x ? p : best));
    const marks: string[] = [];
    const [width, height] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    if (!near(width, 15, 0.5) || !near(height, 15, 0.5)) marks.push(`arrowhead ${Math.round(width)}x${Math.round(height)}`);
    if (!near((Math.max(...ys) + Math.min(...ys)) / 2, 0, 0.5) || !near(tip.y, 0, 0.5)) marks.push(`arrowhead ${signed(tip.y)} off its line`);
    const style = getComputedStyle(content[0]);
    // Today's marker holds one painted shape; the colour, fade and clip below are read from it alone.
    if (content.length !== 1) marks.push(`arrowhead of ${content.length} painted shapes`);
    if (!fills(style)) marks.push('arrowhead unfilled');
    // Today's arrowhead is filled only: a stroke on anything inside the marker would outline it.
    const stroked = content.map((shape) => getComputedStyle(shape)).find((shapeStyle) => strokes(shapeStyle));
    if (stroked) marks.push(`arrowhead stroked ${role(stroked.stroke)} ${stroked.strokeWidth} wide`);
    const shows = strength(content[0]) * (fills(style) ? Number(style.fillOpacity) : 1);
    marks.push(...fade(shows).map((mark) => `arrowhead ${mark}`));
    marks.push(...clipMarks(content[0], m.parentElement).map((mark) => `arrowhead ${mark}`));
    // Today's arrowhead is a triangle: its back edge, and two edges from the back corners to the tip. Every point
    // of its outline lies on one of them.
    const [left, top, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...ys)];
    const edges = [[{ x: left, y: top }, { x: left, y: bottom }], [{ x: left, y: top }, tip], [{ x: left, y: bottom }, tip]];
    const off = (p: Point) =>
      Math.min(
        ...edges.map(([a, b]) => {
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
        }),
      );
    const worst = Math.max(...points.map(off));
    if (worst > 0.5) marks.push(`arrowhead not a triangle (${worst.toFixed(1)} off)`);
    const orient = m.getAttribute('orient') ?? '0';
    if (orient !== 'auto' && orient !== 'auto-start-reverse') marks.push(`arrowhead orient ${orient}`);
    return { tip, colour: fills(style) ? role(style.fill) : '-', marks };
  };

  // Nodes: every circle with the number <text> after it, shown when its circle or its number is drawn.
  const raw = Array.from(svg.querySelectorAll(':scope > circle')).map((circle) => {
    const number = circle.nextElementSibling?.tagName === 'text' ? (circle.nextElementSibling as SVGTextElement) : null;
    const box = boxOf(circle);
    const circleShows = strength(circle) > 0 && painted(circle) && box.right - box.left > 0;
    return { circle, number: drawn(number) ? number : null, numberElement: number, box, circleShows };
  });
  const shown = raw.filter((node) => node.circleShows || node.number);
  const placed = shown.map((node) => {
    const centre = node.circleShows ? node.box : node.number ? boxOf(node.number) : node.box;
    const column = Math.round((centre.cx - 40) / 64);
    const depth = Math.round((centre.cy - 40) / 75);
    return { ...node, centre: { x: centre.cx, y: centre.cy }, column, depth, spot: { x: 40 + 64 * column, y: 40 + 75 * depth } };
  });
  placed.sort((a, b) => a.column - b.column || a.depth - b.depth);
  const values = placed.map((node) => node.numberElement?.textContent?.trim() || '?');
  const labels = values.map((value, index) => (values.filter((other) => other === value).length > 1 ? `${value}#${values.slice(0, index + 1).filter((other) => other === value).length}` : value));

  const nodes: TreeNodeView[] = placed.map((node, index) => {
    const style = getComputedStyle(node.circle);
    const numberStyle = node.number ? getComputedStyle(node.number) : null;
    const marks: string[] = [];
    if (!node.circleShows) marks.push('no circle');
    else {
      used.add(node.circle);
      marks.push(...paintMarks(node.circle, true, true));
      const [width, height] = [node.box.right - node.box.left, node.box.bottom - node.box.top];
      if (!near(width, 50) || !near(height, 50)) marks.push(`size ${Math.round(width)}x${Math.round(height)}`);
      if (strokes(style) && !near(parseFloat(style.strokeWidth), 2, 0.1)) marks.push(`stroke ${style.strokeWidth}`);
      if (!near(Number(style.fillOpacity), 1, 0.02) || !near(Number(style.strokeOpacity), 1, 0.02)) marks.push(`paint opacity ${style.fillOpacity}/${style.strokeOpacity}`);
      if (style.strokeDasharray !== 'none') marks.push(`dashed ${style.strokeDasharray}`);
      marks.push(...clipMarks(node.circle));
    }
    if (!near(node.centre.x, node.spot.x) || !near(node.centre.y, node.spot.y)) marks.push(`moved ${signed(node.centre.x - node.spot.x)},${signed(node.centre.y - node.spot.y)}`);
    if (!node.number || !numberStyle) marks.push('no number');
    else {
      used.add(node.number);
      marks.push(...paintMarks(node.number, true, false).map((mark) => `number ${mark}`));
      if (!near(Number(numberStyle.fillOpacity), 1, 0.02)) marks.push(`number fill-opacity ${numberStyle.fillOpacity}`);
      const box = boxOf(node.number);
      const want = numberSize(values[index]);
      if (!near(box.cx, node.centre.x, 1.5) || !near(box.cy, node.centre.y, 1.5)) marks.push(`number moved ${signed(box.cx - node.centre.x)},${signed(box.cy - node.centre.y)}`);
      if (!near(box.right - box.left, want.width, 1.5) || !near(box.bottom - box.top, want.height, 1.5)) {
        marks.push(`number ${Math.round(box.right - box.left)}x${Math.round(box.bottom - box.top)}, not ${Math.round(want.width)}x${Math.round(want.height)}`);
      }
      marks.push(...clipMarks(node.number).map((mark) => `number ${mark}`));
    }
    const circleFade = node.circleShows ? strength(node.circle) : 1;
    const numberFade = node.number ? strength(node.number) : 1;
    if (!near(circleFade, 1, 0.02) || !near(numberFade, 1, 0.02)) marks.push(`opacity ${circleFade.toFixed(2)}/${numberFade.toFixed(2)}`);
    const [fill, stroke, text] = [node.circleShows && fills(style) ? role(style.fill) : '-', node.circleShows && strokes(style) ? role(style.stroke) : '-', numberStyle && fills(numberStyle) ? role(numberStyle.fill) : '-'];
    const looks: Record<string, string> = { 'fill plain plain': 'plain', 'fill accent accent': 'outline', 'accent accent fill': 'lit', 'fill danger danger': 'red' };
    const colour = looks[`${fill} ${stroke} ${text}`] ?? `${fill}/${stroke}/${text}`;
    return { value: values[index], label: labels[index], column: node.column, depth: node.depth, colour, marks };
  });

  const centres = placed.map((node, index) => ({ label: labels[index], x: node.centre.x, y: node.centre.y }));
  // The drawn node whose centre is at `p` (to within 6), else the stub spot below `from` (32 to its left or right
  // and 75 down, where today's build points the edge to a child it doesn't have), else the grid spot there.
  const endAt = (p: Point, from: Point | null = null): { name: string; at: Point | null; off: number } => {
    const hit = centres.map((centre) => ({ centre, gap: Math.hypot(p.x - centre.x, p.y - centre.y) })).sort((a, b) => a.gap - b.gap)[0];
    if (hit && hit.gap <= 6) return { name: hit.centre.label, at: hit.centre, off: hit.gap };
    for (const [name, dx] of [['↙', -32], ['↘', 32]] as const) {
      const stub = from ? { x: from.x + dx, y: from.y + 75 } : null;
      if (stub && Math.hypot(p.x - stub.x, p.y - stub.y) <= 6) return { name, at: stub, off: Math.hypot(p.x - stub.x, p.y - stub.y) };
    }
    const [column, depth] = [Math.round((p.x - 40) / 64), Math.round((p.y - 40) / 75)];
    const spot = { x: 40 + 64 * column, y: 40 + 75 * depth };
    const gap = Math.hypot(p.x - spot.x, p.y - spot.y);
    return gap <= 6 ? { name: `·${column},${depth}`, at: spot, off: gap } : { name: '?', at: null, off: 0 };
  };

  // Edges: every line that shows, by its line or by its arrowhead.
  const edges: TreeEdgeView[] = Array.from(svg.querySelectorAll<SVGLineElement>(':scope > line')).flatMap((line) => {
    const length = line.getTotalLength();
    const dot = dotOf(line, strokes);
    const lineShows = strokes(getComputedStyle(line)) && (length > 0 || dot);
    const head = arrowhead(line);
    if (strength(line) === 0 || (!lineShows && !head)) return [];
    used.add(line);
    const matrix = matrixOf(line);
    const at = (distance: number) => {
      const p = line.getPointAtLength(Math.max(0, Math.min(length, distance)));
      return new DOMPoint(p.x, p.y).matrixTransform(matrix);
    };
    const [start, end] = [at(0), at(length)];
    const local = [line.getPointAtLength(Math.max(0, length - Math.min(0.5, length / 2))), line.getPointAtLength(length)];
    const angle = Math.atan2(local[1].y - local[0].y, local[1].x - local[0].x);
    const offset = head?.tip ?? { x: 7.5, y: 0 };
    const tipLocal = { x: local[1].x + offset.x * Math.cos(angle) - offset.y * Math.sin(angle), y: local[1].y + offset.x * Math.sin(angle) + offset.y * Math.cos(angle) };
    const tip = new DOMPoint(tipLocal.x, tipLocal.y).matrixTransform(matrix);
    const span = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    const unit = { x: (end.x - start.x) / span, y: (end.y - start.y) / span };
    const from = endAt({ x: start.x - RADIUS * unit.x, y: start.y - RADIUS * unit.y });
    const to = endAt({ x: tip.x + RADIUS * unit.x, y: tip.y + RADIUS * unit.y }, from.at);
    const marks: string[] = [];
    if (from.off > 1.5) marks.push(`start ${from.off.toFixed(0)} off`);
    if (to.off > 1.5) marks.push(`tip ${to.off.toFixed(0)} off`);
    if (from.at && to.at) {
      // Today's line between the two centres, compared at eight points along it and in its direction at the end.
      const gap = Math.hypot(to.at.x - from.at.x, to.at.y - from.at.y) || 1;
      const [ux, uy] = [(to.at.x - from.at.x) / gap, (to.at.y - from.at.y) / gap];
      const [a, b] = [
        { x: from.at.x + RADIUS * ux, y: from.at.y + RADIUS * uy },
        { x: to.at.x - (RADIUS + 7.5) * ux, y: to.at.y - (RADIUS + 7.5) * uy },
      ];
      const worst = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]
        .map((fraction) => {
          const got = at(length * fraction);
          return { fraction, off: Math.hypot(got.x - (a.x + fraction * (b.x - a.x)), got.y - (a.y + fraction * (b.y - a.y))) };
        })
        .sort((p, q) => q.off - p.off)[0];
      if (worst.off > 1.5) marks.push(`${Math.round(worst.off)} off today's line ${Math.round(worst.fraction * 100)}% along`);
      const turn = (Math.atan2(unit.y, unit.x) - Math.atan2(uy, ux)) * (180 / Math.PI);
      const turned = ((turn + 540) % 360) - 180;
      if (Math.abs(turned) > 3) marks.push(`ends turned ${signed(turned)}°`);
    }
    const style = getComputedStyle(line);
    if (lineShows) {
      if (!near(parseFloat(style.strokeWidth), 3, 0.1)) marks.push(`stroke ${style.strokeWidth}`);
      if (!near(Number(style.strokeOpacity), 1, 0.02)) marks.push(`stroke-opacity ${style.strokeOpacity}`);
      if (style.strokeDasharray !== 'none') marks.push(`dashed ${style.strokeDasharray}`);
    }
    marks.push(...fade(strength(line)), ...clipMarks(line));
    const lineRole = lineShows ? role(style.stroke) : '-';
    const headRole = head?.colour ?? '-';
    if (!lineShows) marks.push('arrowhead without a line');
    if (dot) marks.push(`zero length, painting a ${style.strokeLinecap}-capped dot`);
    marks.push(...(head ? head.marks : ['no arrowhead']));
    const looks: Record<string, string> = { 'plain plain': 'plain', 'accent accent': 'lit' };
    const colour = looks[`${lineRole} ${headRole}`] ?? `${lineRole}/${headRole}`;
    return [{ from: from.name, to: to.name, fromColumn: from.at ? Math.round((from.at.x - 40) / 64) : -1, toColumn: to.at ? Math.round((to.at.x - 40) / 64) : -1, colour, marks }];
  });
  edges.sort((p, q) => p.fromColumn - q.fromColumn || p.toColumn - q.toColumn || p.to.localeCompare(q.to));

  // Any other painted shape, anywhere in the drawing outside its definitions (markers and the like).
  const stray = Array.from(svg.querySelectorAll(PAINTED))
    .filter((el) => !used.has(el) && !el.closest('defs, marker, clipPath, mask, pattern, symbol') && strength(el) > 0)
    .filter((el) => {
      // A painted arrowhead is drawn at the shape's end whatever its size, even on a zero-length path with no stroke.
      if (el instanceof SVGGeometryElement && arrowhead(el) !== null) return true;
      if (!painted(el)) return false;
      const box = boxOf(el);
      return box.right - box.left > 0 || box.bottom - box.top > 0 || dotOf(el, strokes);
    })
    .map((el) => {
      const box = boxOf(el);
      return `${el.tagName}${el.textContent?.trim() ? ` "${el.textContent.trim()}"` : ''} at ${Math.round(box.cx)},${Math.round(box.cy)}`;
    });

  return { nodes, edges, stray };
}

/**
 * One animation frame of the tree drawing, read cheaply enough to sample every frame while a step plays (see
 * tree-frames.ts). Nodes are listed in the drawing's own order, which never changes during a run, so `edges` name
 * their nodes by index into `nodes`.
 */
export interface TreeFrame {
  /** Each node: the number it shows and that number's opacity (its own times every ancestor's), its centre, and whether its circle shows. */
  nodes: { number: string; numberOpacity: number; x: number; y: number; shown: boolean }[];
  /**
   * Each node's left and right edge and where it points: the index of the node its tip reaches (26 short of that
   * node's centre, starting 26 out of its own node's, to within 2), `↙` or `↘` for the stub spot below its node,
   * `hidden` at opacity 0, `fading` at an opacity between 0 and 1, and `moving` when its ends are at neither.
   */
  edges: { owner: number; side: 'left' | 'right'; end: number | '↙' | '↘' | 'hidden' | 'fading' | 'moving' }[];
}

/** The source of a page function `(svg) => TreeFrame`, with its helpers bound, for `TreeFrames` in tree-frames.ts. */
export const READ_TREE_FRAME_SOURCE = `(svg) => (${readTreeFrame.toString()})(svg, ${drawingBox.toString()}, ${shownStrength.toString()})`;

/** Runs inside the page (through READ_TREE_FRAME_SOURCE): the tree drawing `svg` at this frame, as `TreeFrame`. */
function readTreeFrame(svg: SVGSVGElement, boxIn: typeof drawingBox, strength: typeof shownStrength): TreeFrame {
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) <= 2;
  const circles = Array.from(svg.querySelectorAll<SVGCircleElement>(':scope > circle'));
  const nodes = circles.map((circle) => {
    const number = circle.nextElementSibling?.tagName === 'text' ? circle.nextElementSibling : null;
    const box = boxIn(svg, circle);
    return { number: number?.textContent?.trim() ?? '', numberOpacity: number ? strength(number) : 0, x: box.cx, y: box.cy, shown: strength(circle) > 0 };
  });
  const matrixOf = (shape: SVGGraphicsElement) => svg.getScreenCTM()?.inverse().multiply(shape.getScreenCTM() ?? new DOMMatrix()) ?? new DOMMatrix();
  // Each node is its left line, its right line, its circle and its number, in that order.
  const edges = Array.from(svg.querySelectorAll<SVGLineElement>(':scope > line')).map((line) => {
    let circle: Element | null = line;
    while (circle && circle.tagName !== 'circle') circle = circle.nextElementSibling;
    const owner = circles.indexOf(circle as SVGCircleElement);
    const side: 'left' | 'right' = line.nextElementSibling?.tagName === 'line' ? 'left' : 'right';
    const opacity = strength(line);
    if (opacity === 0) return { owner, side, end: 'hidden' as const };
    if (opacity < 0.999) return { owner, side, end: 'fading' as const };
    const matrix = matrixOf(line);
    const length = line.getTotalLength();
    const [start, end] = [0, length].map((at) => {
      const p = line.getPointAtLength(at);
      return new DOMPoint(p.x, p.y).matrixTransform(matrix);
    });
    const span = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    const unit = { x: (end.x - start.x) / span, y: (end.y - start.y) / span };
    const from = nodes[owner];
    if (!from || !near({ x: start.x - 26 * unit.x, y: start.y - 26 * unit.y }, from)) return { owner, side, end: 'moving' as const };
    const reaches = { x: end.x + 33.5 * unit.x, y: end.y + 33.5 * unit.y };
    const hit = nodes.findIndex((node, index) => index !== owner && node.shown && near(reaches, node));
    if (hit >= 0) return { owner, side, end: hit };
    if (near(reaches, { x: from.x - 32, y: from.y + 75 })) return { owner, side, end: '↙' as const };
    if (near(reaches, { x: from.x + 32, y: from.y + 75 })) return { owner, side, end: '↘' as const };
    return { owner, side, end: 'moving' as const };
  });
  return { nodes, edges };
}
