// Base properties every Bombadil spec in this repo re-exports: Bombadil's own
// defaults plus geometry checks for the visualisers' SVG and page layout.
import { always } from '@antithesishq/bombadil';
import { extract } from '@antithesishq/bombadil/browser';
import {
  findInvalidSvgAttributes,
  hasHorizontalOverflow,
  SVG_GEOMETRY_ATTRIBUTES,
} from './geometry.ts';

export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  defaultActions,
} from '@antithesishq/bombadil/browser/defaults';

/** Most offending attributes kept per state, so traces stay small. */
const MAX_INVALID_SVG_ENTRIES = 5;

const invalidSvgEntries = extract((state) => {
  const entries: { tag: string; attr: string; value: string }[] = [];
  for (const element of Array.from(state.document.querySelectorAll('svg, svg *'))) {
    const attributes: Record<string, string | null> = {};
    for (const attr of SVG_GEOMETRY_ATTRIBUTES) {
      attributes[attr] = element.getAttribute(attr);
    }
    for (const { attr, value } of findInvalidSvgAttributes(attributes)) {
      entries.push({ tag: element.tagName, attr, value });
      if (entries.length >= MAX_INVALID_SVG_ENTRIES) return entries;
    }
  }
  return entries;
});

/** No SVG element is positioned or sized with NaN or Infinity. */
export const noInvalidSvgGeometry = always(() => invalidSvgEntries.current.length === 0);

const horizontalOverflow = extract((state) => {
  const root = state.document.documentElement;
  return root ? hasHorizontalOverflow(root.scrollWidth, root.clientWidth) : false;
});

/** The page never scrolls sideways. */
export const noHorizontalOverflow = always(() => !horizontalOverflow.current);
