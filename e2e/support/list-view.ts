import { arrowheadOf, drawingBox, paintShows, shownStrength, strokeShows } from './drawing-geometry';
import type { ListArrow, ListNode, ListPointer, ListView } from './list-notation';

/**
 * How the linked list visualiser's drawing (#visualiser-canvas) is read; list-notation.ts holds a reading and
 * writes it out for assertions. Only this file knows how the drawing is built. Each node is a <path> (its
 * arrow), then a <circle>, then the <text> of its value. The word `head` is a <text> centred at (26, 148) in the drawing's own units,
 * followed by the head arrow's <path>. `curr` and `prev` are the groups #current and #prev: a triangle and its
 * label. All positions below were measured from today's build (dev at 8acafb3c) and follow its code
 * (getPointerPath in client/src/visualiser-src/linked-list-visualiser/util/util.ts):
 *
 * - A node on the row is centred at x = 128 + 102 × place, y = 150; its circle is 50 across (without the stroke),
 *   filled and stroked. Its number is centred on it (to within 1.5), filled and unstroked.
 *   A node below the row, where insert and prepend first draw a node, is centred at x = 78 + 102 × gap,
 *   y = 238.3: gap g is under the space before place g.
 * - An arrow is a path whose arrowhead (its computed marker-end) is a 15 by 15 triangle centred on the path's end
 *   and turned to its direction, so its tip is 7.5 past the end. It lands 26 from the centre of the node it reaches.
 *   A straight arrow runs along the line between the two centres, from 26 out of its own node to 33.5 short of the
 *   other. A curved one is today's quadratic: from 18.4 right of and above its node's centre, through a control
 *   point at y = 45, to 23.7 left of and above the other's centre (so it rises to y = 87). Each arrow is sampled at
 *   nine points along its length and must stay within 1.5 of today's line or curve, and end within 3° of its
 *   direction. The head arrow starts from the word `head` as if it were a node at (26, 150), except that a curved
 *   head arrow is drawn as if from a node at (0, 150), so it starts at (18.4, 131.6), left of the word.
 * - `curr`'s and `prev`'s triangles are each centred under the node they sit under: at its x (within 0.5, so
 *   a pointer whose group is placed by its left edge, which drew them 2.2 and 3.1 right, fails) and 39 below its
 *   centre (within 1); each triangle is 14 by 26, filled and stroked, with its label
 *   centred 27 below it, and so centred on the node too.
 *
 * A shape counts as drawn when its fill or its stroke is painted (each judged on its own: none, opacity 0, a
 * colour whose alpha is 0, or a stroke of no width is unpainted), it has some size, and it shows: its own opacity
 * and that of every ancestor up to the document (shownStrength in drawing-geometry.ts) is above 0. An arrow's
 * shaft and its arrowhead are judged apart: today's build hides a link by fading the whole path, so a painted
 * arrowhead on an unpainted shaft is read as an arrow marked `arrowhead without a shaft`, and a painted shaft
 * with no painted arrowhead as one marked `no arrowhead`. Anything drawn
 * away from the spots above, at another size, at partial opacity, without its fill or stroke, or in an unexpected
 * colour is marked in the described view, so it fails an equality; any other painted shape is listed as stray.
 */

/** The colour roles a node is drawn in, named after the canvas theme's tokens (client/src/visualiser/canvasThemes.ts). */
const NODE_ROLES: Record<'light' | 'dark', Record<string, string>> = {
  light: { plain: 'rgb(35, 34, 94)', accent: 'rgb(43, 101, 166)', danger: 'rgb(197, 58, 58)', fill: 'rgb(255, 255, 255)' },
  dark: { plain: 'rgb(236, 238, 255)', accent: 'rgb(91, 141, 184)', danger: 'rgb(255, 122, 122)', fill: 'rgb(27, 27, 66)' },
};

/** Each computed colour a node, its number or an arrow can be drawn in, mapped to its role. */
export const LIST_ROLES: Record<string, string> = Object.fromEntries(
  Object.values(NODE_ROLES).flatMap((palette) => Object.entries(palette).map(([role, colour]) => [colour, role])),
);

/** The fills each theme gives `curr`'s and `prev`'s triangles (canvasTheme.currFill and prevFill). */
const POINTER_FILLS: Record<string, string[]> = {
  curr: ['rgb(62, 124, 177)', 'rgb(91, 141, 184)'],
  prev: ['rgb(197, 58, 58)', 'rgb(255, 122, 122)'],
};

/** The in-page helpers readListView uses, passed in so its source can run inside the page on its own. */
interface ListHelpers {
  paintShows: typeof paintShows;
  strokeShows: typeof strokeShows;
  drawingBox: typeof drawingBox;
  shownStrength: typeof shownStrength;
  arrowheadOf: typeof arrowheadOf;
  pointerFills: Record<string, string[]>;
  /** PAINTED_SHAPES. */
  shapes: string;
}

/** The shapes a drawing can paint, for the stray and on-screen checks: everything but groups and text runs. */
export const PAINTED_SHAPES = 'circle, ellipse, rect, line, polyline, polygon, path, text, image, use';

/** The source of a page function `(svg, roles) => ListView`, with readListView's helpers bound, for evaluate and stepToTheEnd. */
export const READ_LIST_SOURCE = `(svg, roles) => (${readListView.toString()})(svg, roles, { paintShows: ${paintShows.toString()}, strokeShows: ${strokeShows.toString()}, drawingBox: ${drawingBox.toString()}, shownStrength: ${shownStrength.toString()}, arrowheadOf: ${arrowheadOf.toString()}, pointerFills: ${JSON.stringify(POINTER_FILLS)}, shapes: ${JSON.stringify(PAINTED_SHAPES)} })`;

/** Runs inside the page (through READ_LIST_SOURCE): the linked list drawing `svg` as a user sees it. */
function readListView(svg: SVGSVGElement, roles: Record<string, string>, helpers: ListHelpers): ListView {
  const { paintShows: fills, strokeShows: strokes, drawingBox: boxIn, shownStrength: strength, arrowheadOf: headOf, pointerFills, shapes: PAINTED } = helpers;
  type Point = { x: number; y: number };
  const RADIUS = 26;
  const BELOW = 150 + 102 * Math.sin(Math.PI / 3);
  const DIAGONAL = Math.SQRT1_2;
  const near = (a: number, b: number, by = 1) => Math.abs(a - b) <= by;
  const signed = (n: number) => {
    const rounded = Math.round(n) || 0;
    return `${rounded > 0 ? '+' : ''}${rounded}`;
  };
  const role = (colour: string) => roles[colour] ?? colour;
  const boxOf = (shape: Element) => boxIn(svg, shape as SVGGraphicsElement);
  // Painted: its fill or its stroke shows, each judged on its own.
  const painted = (el: Element) => fills(getComputedStyle(el)) || strokes(getComputedStyle(el));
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

  const arrowhead = (path: Element) => headOf(path, fills);

  // Nodes: every circle with the arrow <path> before it and the number <text> after it.
  const raw = Array.from(svg.querySelectorAll(':scope > circle')).map((circle) => {
    const arrow = circle.previousElementSibling?.tagName === 'path' ? (circle.previousElementSibling as SVGPathElement) : null;
    const number = circle.nextElementSibling?.tagName === 'text' ? (circle.nextElementSibling as SVGTextElement) : null;
    const box = boxOf(circle);
    const circleShows = strength(circle) > 0 && painted(circle) && box.right - box.left > 0;
    return { circle, arrow, number: drawn(number) ? number : null, box, circleShows, numberElement: number };
  });
  // A link shows when its shaft or its arrowhead is painted, each judged on its own, so a shaft hidden by its
  // paint alone (stroke-opacity 0, say) still counts when its arrowhead is painted.
  const shaftShows = (path: SVGPathElement) => painted(path) && path.getTotalLength() > 0;
  const arrowShows = (path: SVGPathElement | null): path is SVGPathElement => !!path && strength(path) > 0 && (shaftShows(path) || arrowhead(path) !== null);
  const shown = raw.filter((node) => node.circleShows || node.number || arrowShows(node.arrow));
  const placed = shown.map((node) => {
    const below = Math.abs(node.box.cy - BELOW) < Math.abs(node.box.cy - 150);
    const place = Math.round((node.box.cx - (below ? 78 : 128)) / 102);
    return { ...node, below, place, spot: { x: (below ? 78 : 128) + 102 * place, y: below ? BELOW : 150 } };
  });
  placed.sort((a, b) => a.box.cx - b.box.cx || a.box.cy - b.box.cy);
  const values = placed.map((node) => node.numberElement?.textContent?.trim() || '?');
  const labels = values.map((value, index) => (values.filter((other) => other === value).length > 1 ? `${value}#${values.slice(0, index + 1).filter((other) => other === value).length}` : value));
  const centres = placed.flatMap((node, index) => (node.circleShows ? [{ label: labels[index], x: node.box.cx, y: node.box.cy }] : []));

  // Today's quadratic from `a` through `c` to `b`, sampled by length: the point `fraction` of the way along it.
  const curveAt = (a: Point, c: Point, b: Point) => {
    const points = Array.from({ length: 201 }, (_, i) => {
      const t = i / 200;
      return { x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y };
    });
    const lengths = [0];
    for (let i = 1; i < points.length; i += 1) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    const total = lengths[lengths.length - 1];
    return (fraction: number): Point => {
      const want = fraction * total;
      const i = Math.max(1, lengths.findIndex((length) => length >= want));
      const part = (want - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
      return { x: points[i - 1].x + part * (points[i].x - points[i - 1].x), y: points[i - 1].y + part * (points[i].y - points[i - 1].y) };
    };
  };

  // `from` is the centre the arrow leaves when straight, `curvedFrom` the centre today's curve is drawn from.
  const readArrow = (path: SVGPathElement, from: Point, curvedFrom: Point): ListArrow => {
    const length = path.getTotalLength();
    const matrix = matrixOf(path);
    const local = (distance: number) => path.getPointAtLength(Math.max(0, Math.min(length, distance)));
    const map = (p: Point) => new DOMPoint(p.x, p.y).matrixTransform(matrix);
    const at = (distance: number) => map(local(distance));
    const [start, end, middle] = [at(0), at(length), at(length / 2)];
    const endLocal = local(length);
    const backLocal = local(length - Math.min(0.5, length / 2));
    const angle = Math.atan2(endLocal.y - backLocal.y, endLocal.x - backLocal.x);
    const head = arrowhead(path);
    const past = head?.tip ?? 7.5;
    const tip = map({ x: endLocal.x + past * Math.cos(angle), y: endLocal.y + past * Math.sin(angle) });
    const chord = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    const offLine = Math.abs((end.x - start.x) * (middle.y - start.y) - (end.y - start.y) * (middle.x - start.x)) / chord;
    const kind = offLine > 1 ? ('curved' as const) : ('straight' as const);
    const target = centres.map((centre) => ({ centre, gap: Math.abs(Math.hypot(tip.x - centre.x, tip.y - centre.y) - RADIUS) })).sort((a, b) => a.gap - b.gap)[0];
    const reached = target && target.gap <= 6 ? target.centre : null;
    const marks: string[] = [];
    if (!reached) marks.push(`tip at ${Math.round(tip.x)},${Math.round(tip.y)}`);
    else if (target.gap > 1.5) marks.push(`tip ${signed(Math.hypot(tip.x - reached.x, tip.y - reached.y) - RADIUS)} from the circle`);
    if (reached) {
      // Today's line or curve to the node reached, compared at nine points along it and in its direction at the end.
      let along: (fraction: number) => Point;
      let direction: Point;
      if (kind === 'straight') {
        const span = Math.hypot(reached.x - from.x, reached.y - from.y) || 1;
        const [ux, uy] = [(reached.x - from.x) / span, (reached.y - from.y) / span];
        const [a, b] = [
          { x: from.x + RADIUS * ux, y: from.y + RADIUS * uy },
          { x: reached.x - (RADIUS + 7.5) * ux, y: reached.y - (RADIUS + 7.5) * uy },
        ];
        along = (fraction) => ({ x: a.x + fraction * (b.x - a.x), y: a.y + fraction * (b.y - a.y) });
        direction = { x: ux, y: uy };
      } else {
        const a = { x: curvedFrom.x + RADIUS * DIAGONAL, y: curvedFrom.y - RADIUS * DIAGONAL };
        const control = { x: (curvedFrom.x + RADIUS + reached.x - RADIUS - 7.5) / 2 + 15 / 4, y: 45 };
        const b = { x: reached.x - (RADIUS + 7.5) * DIAGONAL, y: reached.y - (RADIUS + 7.5) * DIAGONAL };
        along = curveAt(a, control, b);
        const span = Math.hypot(b.x - control.x, b.y - control.y) || 1;
        direction = { x: (b.x - control.x) / span, y: (b.y - control.y) / span };
      }
      const want = along(0);
      if (!near(start.x, want.x, 1.5) || !near(start.y, want.y, 1.5)) marks.push(`start ${signed(start.x - want.x)},${signed(start.y - want.y)}`);
      const worst = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]
        .map((fraction) => {
          const [got, expected] = [at(length * fraction), along(fraction)];
          return { fraction, off: Math.hypot(got.x - expected.x, got.y - expected.y) };
        })
        .sort((a, b) => b.off - a.off)[0];
      if (worst.off > 1.5) marks.push(`${Math.round(worst.off)} off today's ${kind === 'straight' ? 'line' : 'curve'} ${Math.round(worst.fraction * 100)}% along`);
      const back = at(length - Math.min(0.5, length / 2));
      const turn = (Math.atan2(end.y - back.y, end.x - back.x) - Math.atan2(direction.y, direction.x)) * (180 / Math.PI);
      const turned = ((turn + 540) % 360) - 180;
      if (Math.abs(turned) > 3) marks.push(`ends turned ${signed(turned)}°`);
    } else if (!near(Math.hypot(start.x - from.x, start.y - from.y), RADIUS, 1.5)) {
      marks.push(`start ${signed(start.x - from.x)},${signed(start.y - from.y)} from its node's centre`);
    }
    const style = getComputedStyle(path);
    marks.push(...paintMarks(path, false, true));
    if (strokes(style) && role(style.stroke) !== 'plain') marks.push(`colour ${role(style.stroke)}`);
    if (strokes(style) && !near(parseFloat(style.strokeWidth), 2, 0.1)) marks.push(`stroke ${style.strokeWidth}`);
    if (style.strokeDasharray !== 'none') marks.push(`dashed ${style.strokeDasharray}`);
    marks.push(...fade(strength(path)));
    if (!shaftShows(path)) marks.push('arrowhead without a shaft');
    if (!head) marks.push('no arrowhead');
    else if (head.orient !== 'auto' && head.orient !== 'auto-start-reverse') marks.push(`arrowhead orient ${head.orient}`);
    else if (role(head.fill) !== 'plain') marks.push(`arrowhead ${role(head.fill)}`);
    used.add(path);
    return { kind, to: reached?.label ?? null, marks };
  };

  const nodes: ListNode[] = placed.map((node, index) => {
    const style = getComputedStyle(node.circle);
    const marks: string[] = [];
    const numberStyle = node.number ? getComputedStyle(node.number) : null;
    if (numberStyle && fills(numberStyle) && role(numberStyle.fill) !== role(style.stroke)) marks.push(`label ${role(numberStyle.fill)}`);
    if (!node.circleShows) marks.push('no circle');
    else {
      used.add(node.circle);
      marks.push(...paintMarks(node.circle, true, true));
    }
    if (!node.number) marks.push('no number');
    if (!near(node.box.cx, node.spot.x) || !near(node.box.cy, node.spot.y)) marks.push(`moved ${signed(node.box.cx - node.spot.x)},${signed(node.box.cy - node.spot.y)}`);
    const width = node.box.right - node.box.left;
    const height = node.box.bottom - node.box.top;
    if (!near(width, 50) || !near(height, 50)) marks.push(`size ${Math.round(width)}x${Math.round(height)}`);
    if (fills(style) && role(style.fill) !== 'fill') marks.push(`fill ${role(style.fill)}`);
    if (strokes(style) && !near(parseFloat(style.strokeWidth), 2, 0.1)) marks.push(`stroke ${style.strokeWidth}`);
    if (node.number && numberStyle) {
      used.add(node.number);
      marks.push(...paintMarks(node.number, true, false).map((mark) => `number ${mark}`));
      const box = boxOf(node.number);
      if (!near(box.cx, node.box.cx, 1.5) || !near(box.cy, node.box.cy, 1.5)) marks.push(`number moved ${signed(box.cx - node.box.cx)},${signed(box.cy - node.box.cy)}`);
    }
    const circleFade = node.circleShows ? strength(node.circle) : 1;
    const numberFade = node.number ? strength(node.number) : 1;
    if (!near(circleFade, 1, 0.02) || !near(numberFade, 1, 0.02)) marks.push(`opacity ${circleFade.toFixed(2)}/${numberFade.toFixed(2)}`);
    const centre = { x: node.box.cx, y: node.box.cy };
    const arrow = arrowShows(node.arrow) ? readArrow(node.arrow, centre, centre) : null;
    return { value: values[index], label: labels[index], row: node.below ? 'below' : 'row', place: node.place, colour: role(style.stroke), marks, arrow };
  });

  // The word `head` and the head arrow after it.
  const word = Array.from(svg.querySelectorAll(':scope > text')).find((text) => text.textContent?.trim() === 'head') ?? null;
  let headLabel: string[] | null = null;
  if (drawn(word)) {
    used.add(word);
    const box = boxOf(word);
    headLabel = [
      ...(near(box.cx, 26, 1.5) && near(box.cy, 148, 1.5) ? [] : [`moved ${signed(box.cx - 26)},${signed(box.cy - 148)}`]),
      ...paintMarks(word, true, false),
      ...(role(getComputedStyle(word).fill) === 'plain' ? [] : [`colour ${role(getComputedStyle(word).fill)}`]),
      ...fade(strength(word)),
    ];
  }
  const headPath = word?.nextElementSibling?.tagName === 'path' ? (word.nextElementSibling as SVGPathElement) : null;
  const headArrow = arrowShows(headPath) ? readArrow(headPath, { x: 26, y: 150 }, { x: 0, y: 150 }) : null;

  // curr and prev: a triangle and a label in a group.
  const pointers: ListPointer[] = [];
  // How far a triangle's middle may sit from its node's x: tight enough to catch a leftover of 1.
  const CENTRED = 0.5;
  for (const [name, id] of [['curr', 'current'], ['prev', 'prev']] as const) {
    const group = svg.querySelector(`:scope > g#${id}`);
    const triangle = group?.querySelector('path') ?? null;
    const label = group?.querySelector('text') ?? null;
    if (!drawn(triangle) && !drawn(label)) continue;
    const marks: string[] = [];
    let place = 0;
    if (drawn(triangle)) {
      used.add(triangle);
      const box = boxOf(triangle);
      const style = getComputedStyle(triangle);
      place = Math.round((box.cx - 128) / 102);
      const spot = { x: 128 + 102 * place, y: 189 };
      const across = box.cx - spot.x;
      if (!near(across, 0, CENTRED)) marks.push(`${Math.abs(across).toFixed(1)} ${across > 0 ? 'right' : 'left'} of its node's centre`);
      if (!near(box.cy, spot.y)) marks.push(`moved 0,${signed(box.cy - spot.y)}`);
      if (!near(box.right - box.left, 14) || !near(box.bottom - box.top, 26)) marks.push(`size ${Math.round(box.right - box.left)}x${Math.round(box.bottom - box.top)}`);
      marks.push(...paintMarks(triangle, true, true));
      if (fills(style) && !pointerFills[name].includes(style.fill)) marks.push(`colour ${style.fill}`);
      marks.push(...fade(strength(triangle)));
      if (!drawn(label)) marks.push('no label');
      else {
        used.add(label);
        const text = boxOf(label);
        if (label.textContent?.trim() !== name) marks.push(`label "${label.textContent}"`);
        if (!near(text.cx, box.cx, 1.5) || !near(text.cy, box.cy + 27, 1.5)) marks.push(`label moved ${signed(text.cx - box.cx)},${signed(text.cy - box.cy - 27)}`);
        marks.push(...paintMarks(label, true, false).map((mark) => `label ${mark}`));
        marks.push(...fade(strength(label)).map((mark) => `label ${mark}`));
        if (role(getComputedStyle(label).fill) !== 'plain') marks.push(`label colour ${role(getComputedStyle(label).fill)}`);
      }
    } else {
      used.add(label as Element);
      const text = boxOf(label as SVGGraphicsElement);
      place = Math.round((text.cx - 128) / 102);
      marks.push('no triangle');
    }
    pointers.push({ name, place, marks });
  }

  // Any other painted shape, anywhere in the drawing outside its definitions (markers and the like).
  const stray = Array.from(svg.querySelectorAll(PAINTED))
    .filter((el) => !used.has(el) && !el.closest('defs, marker, clipPath, mask, pattern, symbol') && strength(el) > 0)
    .filter((el) => {
      // A painted arrowhead is drawn at the shape's end whatever its size, even on a zero-length path with no stroke.
      if (el instanceof SVGPathElement && arrowhead(el) !== null) return true;
      if (!painted(el)) return false;
      const box = boxOf(el);
      return box.right - box.left > 0 || box.bottom - box.top > 0;
    })
    .map((el) => {
      const box = boxOf(el);
      return `${el.tagName}${el.textContent?.trim() ? ` "${el.textContent.trim()}"` : ''} at ${Math.round(box.cx)},${Math.round(box.cy)}`;
    });

  return { headLabel, headArrow, nodes, pointers, stray };
}
