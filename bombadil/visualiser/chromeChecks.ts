// Pure checks for the visualiser shell's chrome: theme, zoom controls, the
// keyboard shortcuts dialog and the StructureNav topic links. Nothing here
// imports Bombadil, so Node can load it directly in chromeChecks.test.mjs.
import type { VisualiserRoute } from './parsers.ts';

/** Stage's camera transform: none yet, its pan and zoom, or something unreadable. */
export type ParsedCameraTransform =
  | { kind: 'none' }
  | { kind: 'parsed'; x: number; y: number; scale: number }
  | { kind: 'invalid'; raw: string };

const NUMBER = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?';
const CAMERA_TRANSFORM = new RegExp(
  `^\\s*translate\\(\\s*(${NUMBER})(px)?\\s*,\\s*(${NUMBER})(px)?\\s*\\)` +
    `\\s*scale\\(\\s*(${NUMBER})\\s*\\)\\s*$`,
  'i',
);

/** A length needs `px` unless it is zero, as in CSS. */
const lengthOf = (value: string, unit: string | undefined): number => {
  const number = Number(value);
  return unit === undefined && number !== 0 ? NaN : number;
};

/** Reads Stage's `translate(Xpx, Ypx) scale(S)` camera transform. */
export function parseCameraTransform(transform: string | null | undefined): ParsedCameraTransform {
  if (transform === null || transform === undefined || transform.trim() === '') {
    return { kind: 'none' };
  }
  const match = CAMERA_TRANSFORM.exec(transform);
  if (!match) return { kind: 'invalid', raw: transform };
  const x = lengthOf(match[1], match[2]);
  const y = lengthOf(match[3], match[4]);
  const scale = Number(match[5]);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale)) {
    return { kind: 'invalid', raw: transform };
  }
  return { kind: 'parsed', x, y, scale };
}

/** A theme attribute: missing, light, dark, or some other value. */
export type ThemeValue = 'absent' | 'light' | 'dark' | 'unknown';

/** The Dark mode toggle: missing, pressed, unpressed, or with a broken `aria-pressed`. */
export type ThemeToggleState = 'absent' | 'pressed' | 'unpressed' | 'invalid';

export type ThemeStateInput = {
  /** The visualiser page's `data-theme`. */
  pageTheme: ThemeValue;
  /** The document root's `data-structs-theme`. */
  rootTheme: ThemeValue;
  toggleState: ThemeToggleState;
  /** The root's `data-theme-switching`, set for two frames while the theme changes. */
  isSwitching: boolean;
};

/** The page theme is known, the toggle shows it, and the root matches it once a switch settles. */
export function isThemeConsistent(theme: ThemeStateInput): boolean {
  if (theme.pageTheme === 'absent') return true;
  if (theme.pageTheme === 'unknown' || theme.rootTheme === 'unknown') return false;
  if (theme.toggleState === 'invalid') return false;
  if (
    theme.toggleState !== 'absent' &&
    (theme.toggleState === 'pressed') !== (theme.pageTheme === 'dark')
  ) {
    return false;
  }
  if (!theme.isSwitching && theme.rootTheme !== 'absent' && theme.rootTheme !== theme.pageTheme) {
    return false;
  }
  return true;
}

/** The page and root agree on light or dark, with no switch in progress. */
export function hasThemeSynced(theme: ThemeStateInput): boolean {
  if (theme.pageTheme === 'absent') return true;
  return (
    (theme.pageTheme === 'light' || theme.pageTheme === 'dark') &&
    theme.rootTheme === theme.pageTheme &&
    !theme.isSwitching
  );
}

export type ZoomControlsStateInput =
  | { kind: 'absent' }
  | {
      kind: 'present';
      buttonCount: number;
      hasZoomIn: boolean;
      hasFit: boolean;
      hasZoomOut: boolean;
      anyDisabled: boolean;
    };

/** The smallest scale Stage fits a drawing to (client/src/visualiser/stageBounds.ts). */
export const MIN_CAMERA_SCALE = 0.05;
/** The largest scale Stage zooms to (client/src/visualiser/stageCamera.ts). */
export const MAX_CAMERA_SCALE = 3;

/** Zoom in, Fit and Zoom out are all there and enabled, and the camera's scale is in range. */
export function isZoomControlsConsistent(
  zoom: ZoomControlsStateInput,
  cameraTransform: string,
): boolean {
  if (zoom.kind === 'present') {
    const complete =
      zoom.buttonCount === 3 && zoom.hasZoomIn && zoom.hasFit && zoom.hasZoomOut;
    if (!complete || zoom.anyDisabled) return false;
  }
  const parsed = parseCameraTransform(cameraTransform);
  switch (parsed.kind) {
    case 'invalid':
      return false;
    case 'parsed':
      return parsed.scale >= MIN_CAMERA_SCALE && parsed.scale <= MAX_CAMERA_SCALE;
    case 'none':
      return true;
    default:
      return parsed satisfies never;
  }
}

export type ShortcutsDialogStateInput =
  | { kind: 'closed' }
  | {
      kind: 'open';
      title: string;
      itemCount: number;
      hasCloseButton: boolean;
      closeDisabled: boolean;
    };

/** An open shortcuts dialog has a title, at least one shortcut and an enabled Close button. */
export function isShortcutsDialogConsistent(dialog: ShortcutsDialogStateInput): boolean {
  switch (dialog.kind) {
    case 'closed':
      return true;
    case 'open':
      return (
        dialog.title.trim().length > 0 &&
        dialog.itemCount >= 1 &&
        dialog.hasCloseButton &&
        !dialog.closeDisabled
      );
    default:
      return dialog satisfies never;
  }
}

export type StructureNavStateInput =
  | { kind: 'absent' }
  | { kind: 'present'; visibleSlugs: string[]; activeSlugs: string[]; hasMoreButton: boolean };

/**
 * On a visualiser route, the StructureNav lists each topic at most once and
 * marks exactly the current topic, unless every link has moved into More.
 */
export function isStructureNavConsistent(
  route: VisualiserRoute,
  nav: StructureNavStateInput,
): boolean {
  if (route.kind !== 'visualiser' || nav.kind === 'absent') return true;
  if (new Set(nav.visibleSlugs).size !== nav.visibleSlugs.length) return false;
  if (nav.activeSlugs.length > 1) return false;
  if (nav.visibleSlugs.length === 0) return nav.hasMoreButton;
  return (
    nav.activeSlugs.length === 1 &&
    nav.activeSlugs[0] === route.topic &&
    nav.visibleSlugs.includes(route.topic)
  );
}
