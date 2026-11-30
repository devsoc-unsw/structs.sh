import { beforeAll } from 'vitest';

/**
 * jsdom has no SVG layout, so `getBBox()` doesn't exist there. svg.js asks for it whenever it
 * moves a shape by its corner: sorting's pointer is placed with `polygon.x(...)` and
 * `polygon.y(...)`, which read the polygon's box first. A box of zeros (what the sorting parity
 * tests stub) puts that pointer in the wrong place, so these tests give each shape the box a
 * browser would: from a rect's x/y/width/height, a polygon's points, a circle's centre and radius,
 * a line's ends. Text gets an empty box at its own x/y, which is where centred text
 * (`text-anchor: middle`, `dominant-baseline: middle`) has its centre. Anything else gets zeros.
 */
const attr = (el: Element, name: string) => {
  const value = Number(el.getAttribute(name));
  return Number.isFinite(value) ? value : 0;
};

const boxOfPoints = (points: number[]) => {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  if (xs.length === 0 || ys.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

export const layoutBox = (el: Element) => {
  switch (el.tagName.toLowerCase()) {
    case 'rect':
    case 'image':
    case 'foreignobject':
    case 'use':
      return {
        x: attr(el, 'x'),
        y: attr(el, 'y'),
        width: attr(el, 'width'),
        height: attr(el, 'height'),
      };
    case 'polygon':
    case 'polyline':
      return boxOfPoints(
        (el.getAttribute('points') ?? '')
          .trim()
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number)
      );
    case 'circle': {
      const r = attr(el, 'r');
      return { x: attr(el, 'cx') - r, y: attr(el, 'cy') - r, width: 2 * r, height: 2 * r };
    }
    case 'ellipse': {
      const rx = attr(el, 'rx');
      const ry = attr(el, 'ry');
      return { x: attr(el, 'cx') - rx, y: attr(el, 'cy') - ry, width: 2 * rx, height: 2 * ry };
    }
    case 'line':
      return boxOfPoints([attr(el, 'x1'), attr(el, 'y1'), attr(el, 'x2'), attr(el, 'y2')]);
    case 'text':
    case 'tspan':
      return { x: attr(el, 'x'), y: attr(el, 'y'), width: 0, height: 0 };
    default:
      return { x: 0, y: 0, width: 0, height: 0 };
  }
};

/** Gives SVG elements a `getBBox()` from their own geometry for every test in the file. */
export const stubSvgLayout = () => {
  beforeAll(() => {
    (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = function getBBox(
      this: SVGElement
    ) {
      return layoutBox(this) as DOMRect;
    };
  });
};
