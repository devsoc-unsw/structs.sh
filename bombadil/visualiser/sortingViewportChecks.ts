// Pure checks that the sorting drawing's active items (highlighted bars, their
// labels and the comparison pointers) stay inside the stage on screen. Nothing
// here imports Bombadil, so Node can load it directly in
// sortingViewportChecks.test.mjs; sortingProperties.ts wraps it in a property.
import type { ThemeStateInput } from './chromeChecks.ts';

/** A box in screen (CSS pixel) coordinates. */
export type ScreenBox = { left: number; top: number; right: number; bottom: number };

/** A highlighted bar, its label, or a comparison pointer, and where it sits on screen. */
export type ActiveSortingItem = { kind: 'bar' | 'label' | 'pointer'; box: ScreenBox };

/** The stage: missing, unfitted, smoothly re-fitting its camera, or settled with active items. */
export type SortingViewportSnapshot =
  | { kind: 'absent' }
  | { kind: 'unfitted' }
  | { kind: 'transitioning' }
  | { kind: 'ready'; stage: ScreenBox; activeItems: ActiveSortingItem[] };

/** The plain (unhighlighted) bar and label fill in each theme. */
export const PLAIN_BAR_INK: Readonly<Record<'light' | 'dark', string>> = {
  light: 'rgb(35, 34, 94)',
  dark: 'rgb(236, 238, 255)',
};

/** Sub-pixel rounding and borders may push an item this far past the stage edge. */
export const STAGE_VIEWPORT_TOLERANCE_PX = 2;

const normalizeFill = (raw: string): string => raw.trim().toLowerCase().replace(/\s+/g, '');

const UNPAINTED_FILLS = new Set(['', 'none', 'transparent', 'rgba(0,0,0,0)']);

/** Whether a computed fill is a highlight: painted, and not the theme's plain bar ink. */
export function isHighlightedFill(
  fill: string | null | undefined,
  theme: 'light' | 'dark',
): boolean {
  const normalized = normalizeFill(fill ?? '');
  if (UNPAINTED_FILLS.has(normalized)) return false;
  return normalized !== normalizeFill(PLAIN_BAR_INK[theme]);
}

const isFiniteBox = (box: ScreenBox): boolean =>
  [box.left, box.top, box.right, box.bottom].every(Number.isFinite);

/** Whether `box` lies inside `stage`, give or take `tolerancePx`. */
export function isBoxInsideStage(
  box: ScreenBox,
  stage: ScreenBox,
  tolerancePx = STAGE_VIEWPORT_TOLERANCE_PX,
): boolean {
  if (!isFiniteBox(box) || !isFiniteBox(stage) || !Number.isFinite(tolerancePx)) return false;
  if (stage.right <= stage.left || stage.bottom <= stage.top) return false;
  if (box.right < box.left || box.bottom < box.top) return false;
  return (
    box.left >= stage.left - tolerancePx &&
    box.right <= stage.right + tolerancePx &&
    box.top >= stage.top - tolerancePx &&
    box.bottom <= stage.bottom + tolerancePx
  );
}

/**
 * Every active sorting item sits inside the stage. Nothing is checked before
 * the camera fits, or while the theme is unknown or mid-switch (highlight
 * colours are read against the theme's plain ink).
 */
export function areActiveSortingItemsInStage(
  snapshot: SortingViewportSnapshot,
  theme: ThemeStateInput,
): boolean {
  if (snapshot.kind !== 'ready') return true;
  if (theme.isSwitching || theme.pageTheme === 'absent' || theme.pageTheme === 'unknown') {
    return true;
  }
  return snapshot.activeItems.every((item) => isBoxInsideStage(item.box, snapshot.stage));
}
