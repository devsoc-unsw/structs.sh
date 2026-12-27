// Bombadil extractor for the sorting drawing (GraphicalSorts). Each value is a
// `rect` bar followed by its `text` label, and the comparison pointers are
// `polygon` triangles below the labels. Faded elements stay in the DOM at
// opacity 0, so visibility is read from computed opacity (shared/opacity.ts).
import { extract } from '@antithesishq/bombadil/browser';
import { drawingBox, drawingCenter, siblingTagged } from './drawingHelpers.ts';
import { effectiveOpacity, isShown } from '../shared/opacity.ts';
import { SELECTORS } from './extractors.ts';
import type {
  SortingBarLabel,
  SortingBarState,
  SortingPointerState,
  SortingSnapshot,
} from './sortingChecks.ts';
import {
  isHighlightedFill,
  type ActiveSortingItem,
  type ScreenBox,
  type SortingViewportSnapshot,
} from './sortingViewportChecks.ts';

function readBarLabel(svg: SVGSVGElement, labelEl: Element | null, win: Window): SortingBarLabel {
  if (!labelEl || !isShown(labelEl, svg, win)) return { kind: 'missing' };
  const raw = (labelEl.textContent ?? '').trim();
  if (!/^-?\d+$/.test(raw)) return { kind: 'invalid' };
  return {
    kind: 'integer',
    value: Number(raw),
    ...drawingCenter(svg, labelEl as SVGGraphicsElement),
    opacity: effectiveOpacity(labelEl, svg, win),
  };
}

/** The sorting drawing: every shown bar with its label, and every shown pointer. */
export const sortingCell = extract((state): SortingSnapshot => {
  const win = state.window;
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  if (!svg) return { kind: 'absent' };

  const bars: SortingBarState[] = [];
  for (const rect of Array.from(svg.querySelectorAll<SVGRectElement>(':scope > rect'))) {
    if (!isShown(rect, svg, win)) continue;
    const box = drawingBox(svg, rect);
    bars.push({
      x: box.left,
      cx: box.cx,
      bottom: box.bottom,
      height: box.height,
      opacity: effectiveOpacity(rect, svg, win),
      label: readBarLabel(svg, siblingTagged(rect.nextElementSibling, 'text'), win),
    });
  }

  const shownPointers: SortingPointerState[] = [];
  for (const poly of Array.from(svg.querySelectorAll<SVGPolygonElement>(':scope > polygon'))) {
    if (!isShown(poly, svg, win)) continue;
    shownPointers.push(drawingCenter(svg, poly));
  }

  return { kind: 'drawn', bars, shownPointers };
});

const toScreenBox = (rect: DOMRect): ScreenBox => ({
  left: rect.left,
  top: rect.top,
  right: rect.right,
  bottom: rect.bottom,
});

/**
 * The stage on screen with every active sorting item: highlighted bars (bar
 * or label filled with something other than the theme's plain ink), their
 * labels, and the shown comparison pointers.
 */
export const sortingViewportCell = extract((state): SortingViewportSnapshot => {
  const win = state.window;
  const stageEl = state.document.querySelector(SELECTORS.drawing);
  const svg = stageEl?.querySelector('svg') ?? null;
  if (!stageEl || !svg) return { kind: 'absent' };
  if (svg.style.opacity === '0') return { kind: 'unfitted' };
  // Stage eases auto-fit camera updates over 420ms via CSS transform transition
  // on the root <svg>; wait for that transition to land before judging edges.
  if (
    typeof svg.getAnimations === 'function' &&
    svg.getAnimations().some((animation) => animation.playState === 'running')
  ) {
    return { kind: 'transitioning' };
  }
  const themeAttr = state.document.querySelector('[data-theme]')?.getAttribute('data-theme');
  if (themeAttr !== 'light' && themeAttr !== 'dark') return { kind: 'absent' };
  const stage = toScreenBox(stageEl.getBoundingClientRect());
  if (stage.right <= stage.left || stage.bottom <= stage.top) return { kind: 'absent' };

  const activeItems: ActiveSortingItem[] = [];
  for (const rect of Array.from(svg.querySelectorAll<SVGRectElement>(':scope > rect'))) {
    if (!isShown(rect, svg, win)) continue;
    const labelEl = siblingTagged(rect.nextElementSibling, 'text');
    const labelShown = labelEl !== null && isShown(labelEl, svg, win);
    const rectLit = isHighlightedFill(win.getComputedStyle(rect).fill, themeAttr);
    const labelLit = labelShown && isHighlightedFill(win.getComputedStyle(labelEl).fill, themeAttr);
    if (!rectLit && !labelLit) continue;
    activeItems.push({ kind: 'bar', box: toScreenBox(rect.getBoundingClientRect()) });
    if (labelShown) {
      activeItems.push({ kind: 'label', box: toScreenBox(labelEl.getBoundingClientRect()) });
    }
  }
  for (const poly of Array.from(svg.querySelectorAll<SVGPolygonElement>(':scope > polygon'))) {
    if (!isShown(poly, svg, win)) continue;
    activeItems.push({ kind: 'pointer', box: toScreenBox(poly.getBoundingClientRect()) });
  }
  return { kind: 'ready', stage, activeItems };
});
