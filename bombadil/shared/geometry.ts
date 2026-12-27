// Pure geometry checks shared by the Bombadil specs. This module imports
// nothing, so Node can load it directly in bombadil/shared/geometry.test.mjs.

/** Viewport sizes the harness runs at. */
export const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844 },
} as const;

export type ViewportName = keyof typeof VIEWPORTS;

/** SVG attributes whose values position or size an element. */
export const SVG_GEOMETRY_ATTRIBUTES = [
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'd',
  'points',
  'transform',
  'viewBox',
] as const;

export interface InvalidSvgAttribute {
  attr: string;
  value: string;
}

const GEOMETRY_ATTRIBUTE_SET: ReadonlySet<string> = new Set(SVG_GEOMETRY_ATTRIBUTES);

// CSS and SVG length and angle units, longest first within each family, so a
// layout that stringifies NaN before a unit (`NaNpx`, `rotate(NaNdeg)`) is caught.
const UNIT_SUFFIX = '(?:px|rem|em|ex|ch|vw|vh|vmin|vmax|cm|mm|in|pt|pc|deg|grad|rad|turn|%)';

// A standalone NaN or Infinity, optionally signed and optionally followed by a
// unit. The lookarounds keep words that merely contain the letters, such as
// "financial" or "nanometer", from matching.
const NON_FINITE_TOKEN = new RegExp(
  `(?<![A-Za-z0-9_])[+-]?(?:nan|infinity)${UNIT_SUFFIX}?(?![A-Za-z0-9_])`,
  'i',
);

// Compact SVG path data allows command letters directly adjacent to numbers,
// e.g. `d="MNaN 0"`, `d="M0 0L-Infinity,5"`, or `d="M0 0LNaNZ"`.
const PATH_NON_FINITE_TOKEN =
  /(?<=^|[^A-Za-z0-9_]|[MmLlHhVvCcSsQqTtAaZz])[+-]?(?:nan|infinity)(?=$|[^A-Za-z0-9_]|[MmLlHhVvCcSsQqTtAaZz])/i;

/**
 * The geometry attributes whose values contain NaN or Infinity, which is what
 * a layout computed from a missing or divided-by-zero number renders as.
 */
export function findInvalidSvgAttributes(
  attributes: Record<string, string | null | undefined>,
): InvalidSvgAttribute[] {
  const invalid: InvalidSvgAttribute[] = [];
  for (const [attr, value] of Object.entries(attributes)) {
    if (!GEOMETRY_ATTRIBUTE_SET.has(attr)) continue;
    if (value === null || value === undefined || value === '') continue;
    const pattern = attr === 'd' ? PATH_NON_FINITE_TOKEN : NON_FINITE_TOKEN;
    if (pattern.test(value)) invalid.push({ attr, value });
  }
  return invalid;
}

/** Whether the page scrolls sideways by more than `tolerancePx` (rounding slack). */
export function hasHorizontalOverflow(
  scrollWidth: number,
  clientWidth: number,
  tolerancePx = 1,
): boolean {
  return scrollWidth > clientWidth + tolerancePx;
}

/**
 * The pan destinations from `origin` along `vectors` that stay inside the
 * viewport `[0, width) × [0, height)` (so drag endpoints are never negative).
 */
export function stagePanDestinations(
  origin: { x: number; y: number },
  viewport: { width: number; height: number },
  vectors: readonly (readonly [number, number])[],
): { x: number; y: number }[] {
  if (
    ![origin.x, origin.y, viewport.width, viewport.height].every(Number.isFinite) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return [];
  }
  const destinations: { x: number; y: number }[] = [];
  for (const [dx, dy] of vectors) {
    const x = origin.x + dx;
    const y = origin.y + dy;
    if (x < 0 || y < 0 || x >= viewport.width || y >= viewport.height) continue;
    destinations.push({ x, y });
  }
  return destinations;
}
