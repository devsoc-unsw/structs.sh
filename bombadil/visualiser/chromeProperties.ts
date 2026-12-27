// Checkpoint 1a.4 properties for the visualiser shell's chrome: theme, zoom
// and pan, the keyboard shortcuts dialog and StructureNav topic switching.
// The predicates live in chromeChecks.ts, which is unit tested in Node.
import { always, eventually } from '@antithesishq/bombadil';
import {
  shortcutsDialogCell,
  structureNavCell,
  themeCell,
  zoomControlsCell,
} from './chromeExtractors.ts';
import { routeCell, stageCell } from './extractors.ts';
import {
  hasThemeSynced,
  isShortcutsDialogConsistent,
  isStructureNavConsistent,
  isThemeConsistent,
  isZoomControlsConsistent,
} from './chromeChecks.ts';

/** The page theme is light or dark, the Dark mode toggle shows it, and the root agrees. */
export const themeConsistent = always(() => isThemeConsistent(themeCell.current));

/** A theme switch settles, with the page and root agreeing, within 2 seconds. */
export const themeSynced = always(
  () =>
    hasThemeSynced(themeCell.current) ||
    eventually(() => hasThemeSynced(themeCell.current)).within(2, 'seconds'),
);

/** Zoom in, Fit and Zoom out stay enabled, and the camera's scale stays in Stage's range. */
export const zoomControlsConsistent = always(() =>
  isZoomControlsConsistent(zoomControlsCell.current, stageCell.current.cameraTransform),
);

/** An open shortcuts dialog has a title, its shortcuts and an enabled Close button. */
export const shortcutsDialogConsistent = always(() =>
  isShortcutsDialogConsistent(shortcutsDialogCell.current),
);

/** StructureNav marks exactly the current topic, once. */
export const structureNavConsistent = always(() =>
  isStructureNavConsistent(routeCell.current, structureNavCell.current),
);
