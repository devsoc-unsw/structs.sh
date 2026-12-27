// Bombadil extractors for the visualiser shell's chrome: theme, zoom
// controls, the keyboard shortcuts dialog and the StructureNav topic links.
// The checks they feed live in chromeChecks.ts, which is unit tested in Node.
import { extract } from '@antithesishq/bombadil/browser';
import { isDisabledControl, SELECTORS } from './extractors.ts';
import { parseVisualiserRoute } from './parsers.ts';
import type {
  ShortcutsDialogStateInput,
  StructureNavStateInput,
  ThemeStateInput,
  ThemeToggleState,
  ThemeValue,
  ZoomControlsStateInput,
} from './chromeChecks.ts';

/** The StructureNav landmark, shared with navActions.ts. */
export const STRUCTURE_NAV = 'nav[aria-label="Data structures"]';

/** An open menu, such as StructureNav's More menu. */
export const OPEN_MENU = '[role="menu"]:not([hidden]):not([data-closed])';

const textOf = (element: Element | null | undefined): string =>
  (element?.textContent ?? '').trim();

/** Whether an element sits inside StructureNav's hidden measuring copy. */
export const isAriaHidden = (element: Element): boolean =>
  element.closest('[aria-hidden="true"]') !== null;

function readThemeAttr(element: Element | null, attr: string): ThemeValue {
  if (!element || !element.hasAttribute(attr)) return 'absent';
  const value = element.getAttribute(attr);
  return value === 'light' || value === 'dark' ? value : 'unknown';
}

/**
 * The Dark mode control: the header's toggle, or, when the header collapses
 * (<= 560px), the Dark mode item in an open More menu.
 */
function readToggleState(doc: Document): ThemeToggleState {
  const toggle = doc.querySelector('button[aria-label="Dark mode"]');
  if (toggle) return toggleStateOf(toggle.getAttribute('aria-pressed'));
  const menuItem = doc.querySelector(`${OPEN_MENU} [role="menuitemcheckbox"]`);
  if (menuItem) return toggleStateOf(menuItem.getAttribute('aria-checked'));
  return 'absent';
}

const toggleStateOf = (value: string | null): ThemeToggleState =>
  value === 'true' ? 'pressed' : value === 'false' ? 'unpressed' : 'invalid';

/** The page's theme, the document root's theme, the Dark mode control and any switch in progress. */
export const themeCell = extract((state): ThemeStateInput => {
  const doc = state.document;
  return {
    pageTheme: readThemeAttr(doc.querySelector('[data-theme]'), 'data-theme'),
    rootTheme: readThemeAttr(doc.documentElement, 'data-structs-theme'),
    toggleState: readToggleState(doc),
    isSwitching: doc.documentElement.hasAttribute('data-theme-switching'),
  };
});

/** The Zoom toolbar's buttons. */
export const zoomControlsCell = extract((state): ZoomControlsStateInput => {
  const toolbar = state.document.querySelector('[aria-label="Zoom"]');
  if (!toolbar) return { kind: 'absent' };
  const buttons = Array.from(toolbar.querySelectorAll('button'));
  const labels = buttons.map((button) => button.getAttribute('aria-label'));
  return {
    kind: 'present',
    buttonCount: buttons.length,
    hasZoomIn: labels.includes('Zoom in'),
    hasFit: labels.includes('Fit to screen'),
    hasZoomOut: labels.includes('Zoom out'),
    anyDisabled: buttons.some(isDisabledControl),
  };
});

/** The open dialog's title, shortcut rows and Close button. */
export const shortcutsDialogCell = extract((state): ShortcutsDialogStateInput => {
  const doc = state.document;
  const dialog = doc.querySelector(SELECTORS.dialog);
  if (!dialog) return { kind: 'closed' };
  const ids = (dialog.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
  const labelled = ids
    .map((id) => textOf(doc.getElementById(id)))
    .filter(Boolean)
    .join(' ');
  const closeButton = dialog.querySelector('button[aria-label="Close"]');
  return {
    kind: 'open',
    title: labelled || textOf(dialog.querySelector('h1, h2, h3')),
    itemCount: dialog.querySelectorAll('dl > div').length,
    hasCloseButton: closeButton !== null,
    closeDisabled: closeButton ? isDisabledControl(closeButton) : true,
  };
});

/** The StructureNav's shown topic links, the current one, and whether More is there. */
export const structureNavCell = extract((state): StructureNavStateInput => {
  const nav = state.document.querySelector(STRUCTURE_NAV);
  if (!nav) return { kind: 'absent' };
  const origin = state.window.location.origin;
  const visibleSlugs: string[] = [];
  const activeSlugs: string[] = [];
  for (const link of Array.from(nav.querySelectorAll('a[href]'))) {
    if (isAriaHidden(link)) continue;
    const route = parseVisualiserRoute(new URL(link.getAttribute('href') ?? '', origin).pathname);
    if (route.kind !== 'visualiser') continue;
    visibleSlugs.push(route.topic);
    if (link.getAttribute('aria-current') === 'page') activeSlugs.push(route.topic);
  }
  return {
    kind: 'present',
    visibleSlugs,
    activeSlugs,
    hasMoreButton: Array.from(nav.querySelectorAll('button')).some(
      (button) => !isAriaHidden(button),
    ),
  };
});
