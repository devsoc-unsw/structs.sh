import { arrowheadOf, drawingBox, paintShows, shownStrength, strokeShows } from './drawing-geometry';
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
 *   across (without the stroke), stroked 2 wide. Its number is centred on it (to within 1.5), filled and
 *   unstroked.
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
 * unpainted), it has some size, and it shows: its own opacity and that of every ancestor up to the document
 * (shownStrength in drawing-geometry.ts) is above 0. An edge's line and its arrowhead are judged apart: a painted
 * arrowhead on an unpainted line is read as an edge marked `arrowhead without a line`, and a painted line with no
 * painted arrowhead as one marked `no arrowhead`. Anything drawn away from the spots above, at another size, at
 * partial opacity, or without its fill or stroke is marked in the described view, so it fails an equality;
 * any other painted shape is listed as stray.
 */

/** The in-page helpers readTreeView uses, passed in so its source can run inside the page on its own. */
interface TreeHelpers {
  paintShows: typeof paintShows;
  strokeShows: typeof strokeShows;
  drawingBox: typeof drawingBox;
  shownStrength: typeof shownStrength;
  arrowheadOf: typeof arrowheadOf;
  /** TREE_SHAPES. */
  shapes: string;
}

/** The shapes a drawing can paint, for the stray and on-screen checks: everything but groups and text runs. */
export const TREE_SHAPES = 'circle, ellipse, rect, line, polyline, polygon, path, text, image, use';

/** The source of a page function `(svg, roles) => TreeView`, with readTreeView's helpers bound, for evaluate and stepToTheEnd. */
export const READ_TREE_SOURCE = `(svg, roles) => (${readTreeView.toString()})(svg, roles, { paintShows: ${paintShows.toString()}, strokeShows: ${strokeShows.toString()}, drawingBox: ${drawingBox.toString()}, shownStrength: ${shownStrength.toString()}, arrowheadOf: ${arrowheadOf.toString()}, shapes: ${JSON.stringify(TREE_SHAPES)} })`;

/** Runs inside the page (through READ_TREE_SOURCE): the tree drawing `svg` as a user sees it. */
function readTreeView(svg: SVGSVGElement, roles: Record<string, string>, helpers: TreeHelpers): TreeView {
  const { paintShows: fills, strokeShows: strokes, drawingBox: boxIn, shownStrength: strength, arrowheadOf: headOf, shapes: PAINTED } = helpers;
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
  const matrixOf = (shape: SVGGraphicsElement) => svg.getScreenCTM()?.inverse().multiply(shape.getScreenCTM() ?? new DOMMatrix()) ?? new DOMMatrix();
  const used = new Set<Element>();

  const arrowhead = (line: Element) => headOf(line, fills);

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
      if (style.strokeDasharray !== 'none') marks.push(`dashed ${style.strokeDasharray}`);
    }
    if (!near(node.centre.x, node.spot.x) || !near(node.centre.y, node.spot.y)) marks.push(`moved ${signed(node.centre.x - node.spot.x)},${signed(node.centre.y - node.spot.y)}`);
    if (!node.number || !numberStyle) marks.push('no number');
    else {
      used.add(node.number);
      marks.push(...paintMarks(node.number, true, false).map((mark) => `number ${mark}`));
      const box = boxOf(node.number);
      if (!near(box.cx, node.centre.x, 1.5) || !near(box.cy, node.centre.y, 1.5)) marks.push(`number moved ${signed(box.cx - node.centre.x)},${signed(box.cy - node.centre.y)}`);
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
    const lineShows = strokes(getComputedStyle(line)) && length > 0;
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
    const past = head?.tip ?? 7.5;
    const tipLocal = { x: local[1].x + past * Math.cos(angle), y: local[1].y + past * Math.sin(angle) };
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
      if (style.strokeDasharray !== 'none') marks.push(`dashed ${style.strokeDasharray}`);
    }
    marks.push(...fade(strength(line)));
    const lineRole = lineShows ? role(style.stroke) : '-';
    const headRole = head ? role(head.fill) : '-';
    if (!lineShows) marks.push('arrowhead without a line');
    if (!head) marks.push('no arrowhead');
    else if (head.orient !== 'auto' && head.orient !== 'auto-start-reverse') marks.push(`arrowhead orient ${head.orient}`);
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
      return box.right - box.left > 0 || box.bottom - box.top > 0;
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
