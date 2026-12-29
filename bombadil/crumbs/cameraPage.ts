// Reads the drawings' cameras on /crumbs for the drawing keys spec (3a.7c).
// For each drawing in order: its view from its svg's inline style
// (`translate(Xpx, Ypx) scale(S)`; null when it has none), the stage's rect
// (the svg's parent, the focusable element), the box round its visible shapes
// in window px, chosen as the client's stageBounds.ts chooses them (none in
// defs, markers or clip paths, none hidden or at opacity 0), and whether the
// picture is where the style says: the computed transform is the style's
// within 0.5px and 0.002, so a picture still gliding (420ms) is not. A stage
// hides what overflows it, so a moved drawing's shapes may be outside it.
// It registers no extractor.
import type { Rect } from './cameraFit.ts';
import type { View } from './cameraWatch.ts';
import { DRAWINGS } from './keyPage.ts';

/** What the page shows of one drawing's camera. */
export type SeenCamera = { view: View | null; stage: Rect; box: Rect | null; glided: boolean };

/** The rects over the drawings that belong to another control: the open Speed list. */
export const coveredRects = (doc: Document, speedOpen: boolean): Rect[] => {
  const b = speedOpen ? doc.querySelector('[role="listbox"]')?.getBoundingClientRect() : null;
  return b ? [{ x: b.left, y: b.top, width: b.width, height: b.height }] : [];
};

const SHAPES = 'circle, ellipse, line, path, polygon, polyline, rect, text, image';
const HIDDEN_IN = 'defs, marker, clipPath, mask, pattern, symbol';
const NUMBER = '(-?[\\d.]+(?:e[-+]?\\d+)?)';
const STYLE = new RegExp(`^translate\\(${NUMBER}px, ${NUMBER}px\\) scale\\(${NUMBER}\\)$`);
/** How far the picture may be from the style and still be where it says. */
const PX_SLACK = 0.5;
const SCALE_SLACK = 0.002;

/** The view an inline transform says, or null when it says none. */
export function viewOfStyle(transform: string): View | null {
  const match = STYLE.exec(transform.trim());
  if (match === null) return null;
  const [x, y, scale] = [match[1], match[2], match[3]].map(Number);
  return [x, y, scale].every(Number.isFinite) ? { x, y, scale } : null;
}

const rectOf = (el: Element): Rect => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left, y: top, width, height };
};

/** Whether a shape shows, as the client counts it: not inside defs and the like, and nothing up to the svg hidden or at opacity 0. */
function shown(shape: Element, svg: Element, win: Window): boolean {
  if (shape.closest(HIDDEN_IN) !== null) return false;
  for (let node: Element | null = shape; node !== null && node !== svg; node = node.parentElement) {
    const style = win.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
  }
  return true;
}

/** The box round the svg's visible shapes, in window px; null when none shows. */
function boxOf(svg: Element, win: Window): Rect | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  svg.querySelectorAll(SHAPES).forEach((shape) => {
    if (!shown(shape, svg, win)) return;
    const box = shape.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) return;
    [left, top, right, bottom] = [Math.min(left, box.left), Math.min(top, box.top), Math.max(right, box.right), Math.max(bottom, box.bottom)];
  });
  return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top };
}

/** Whether the computed transform is the style's view; with no view, whether it is none. */
function glidedTo(svg: Element, view: View | null, win: Window): boolean {
  const computed = win.getComputedStyle(svg).transform;
  if (view === null) return computed === 'none' || computed === '';
  const matrix = /^matrix\(([^)]*)\)$/.exec(computed);
  if (matrix === null) return false;
  const [a, b, c, d, e, f] = matrix[1].split(',').map(Number);
  const near = (n: number, m: number, slack: number) => Math.abs(n - m) <= slack;
  return near(a, view.scale, SCALE_SLACK) && near(d, view.scale, SCALE_SLACK) && near(b, 0, SCALE_SLACK) && near(c, 0, SCALE_SLACK)
    && near(e, view.x, PX_SLACK) && near(f, view.y, PX_SLACK);
}

/** Each drawing's camera, in order. */
export function readCameras(doc: Document, win: Window): SeenCamera[] {
  return Array.from(doc.querySelectorAll(DRAWINGS), (stage) => {
    const svg = stage.querySelector<SVGSVGElement>(':scope > svg');
    if (svg === null) return { view: null, stage: rectOf(stage), box: null, glided: true };
    const view = viewOfStyle(svg.style.transform);
    return { view, stage: rectOf(stage), box: boxOf(svg, win), glided: glidedTo(svg, view, win) };
  });
}
