// Page readers for the resize spec: where the visualiser's landmarks sit
// (resizeChecks.ts's VisualiserLayoutSnapshot), which popup is open and where
// its parts sit, and where to click or scroll to for each control the
// generator steers toward. It registers no extractor; resizeExtractor.ts does.
import { hasHorizontalOverflow } from '../shared/geometry.ts';
import { isAriaHidden, OPEN_MENU, STRUCTURE_NAV } from './chromeExtractors.ts';
import { clickTarget, isDisabledControl, type ClickTarget } from './clickTarget.ts';
import {
  dataActionButtonsOf,
  operationInputs,
  readCameraTransform,
  SELECTORS,
  visibleSvgShapes,
} from './extractors.ts';
import type { PopupSnapshot, RectBox, VisualiserLayoutSnapshot } from './resizeChecks.ts';
import { speedListScrolls } from './resizePopupChecks.ts';
import type { PopupTriggers } from './resizeWatch.ts';

const THEME_TOGGLE = 'button[aria-label="Dark mode"]';
const SPEED_MENU = '[role="listbox"]:not([hidden]):not([data-closed])';
const MENU_ITEMS = '[role="menuitem"], [role="menuitemcheckbox"]';
const SHORTCUTS_BUTTON = 'button[aria-label="Keyboard shortcuts"]';

const boxOf = (element: Element | null | undefined): RectBox | null => {
  if (!element) return null;
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
  return { left, top, right, bottom, width, height };
};

/** The smallest box holding every box, or null when there are none. */
function unionOf(boxes: RectBox[]): RectBox | null {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.right));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

const boxesOf = (elements: Element[]): RectBox[] =>
  elements.map(boxOf).filter((box): box is RectBox => box !== null && box.width > 0 && box.height > 0);

/** StructureNav's shown More button, not the one in its hidden measuring copy. */
const moreButtonOf = (doc: Document): Element | null =>
  Array.from(doc.querySelectorAll(`${STRUCTURE_NAV} button`)).find((button) => !isAriaHidden(button)) ?? null;

/** The band Stage keeps free on one side when fitting (`--fit-inset-*`, stageBounds.ts insetOf). */
const insetOf = (win: Window, element: Element | null, side: 'top' | 'right'): number =>
  element ? parseFloat(win.getComputedStyle(element).getPropertyValue(`--fit-inset-${side}`)) || 0 : 0;

/** Where the visualiser's landmarks sit now. */
export function readVisualiserLayoutSnapshot(doc: Document, win: Window): VisualiserLayoutSnapshot {
  const root = doc.documentElement;
  const drawing = doc.querySelector(SELECTORS.drawing);
  const svg = drawing?.querySelector('svg') ?? null;
  const shapes = svg ? Array.from(visibleSvgShapes(svg, win)) : [];
  const themeToggle = doc.querySelector(THEME_TOGGLE);
  return {
    viewport: { width: win.innerWidth, height: win.innerHeight },
    horizontalOverflow: root ? hasHorizontalOverflow(root.scrollWidth, root.clientWidth) : false,
    brandBox: boxOf(doc.querySelector('header a[aria-label="structs.sh home"]')),
    hasHeaderThemeToggle: themeToggle !== null,
    themeToggleBox: boxOf(themeToggle),
    hasMoreButton: moreButtonOf(doc) !== null,
    stageBox: boxOf(drawing),
    stageInsets: { top: insetOf(win, drawing, 'top'), right: insetOf(win, drawing, 'right') },
    ...readCameraTransform(svg),
    visibleShapeCount: shapes.length,
    shapesBox: unionOf(boxesOf(shapes)),
    dataActionsBox: unionOf(boxesOf(dataActionButtonsOf(doc))),
    zoomControlsBox: boxOf(doc.querySelector('[aria-label="Zoom"]')),
    transportBox: boxOf(doc.querySelector(SELECTORS.playback)),
    sliderBox: boxOf(doc.querySelector('[data-slot="slider"]')),
    speedTriggerBox: boxOf(doc.querySelector(SELECTORS.speed)),
    operationsBox: boxOf(doc.querySelector(SELECTORS.operations)),
    codePanelBox: boxOf(doc.querySelector(SELECTORS.codePanel)),
  };
}

/** The open Speed menu, More menu or Shortcuts dialog, in that order, and where its parts sit. */
export function readPopupSnapshot(doc: Document, win: Window): PopupSnapshot {
  const speed = doc.querySelector(SPEED_MENU);
  if (speed) {
    return { kind: 'speed', box: boxOf(speed), options: boxesOf(Array.from(speed.querySelectorAll('[role="option"]'))) };
  }
  const menu = doc.querySelector(OPEN_MENU);
  if (menu) return { kind: 'menu', box: boxOf(menu), itemCount: menu.querySelectorAll(MENU_ITEMS).length };
  const dialog = doc.querySelector(SELECTORS.dialog);
  if (dialog) {
    const close = dialog.querySelector('button[aria-label="Close"]');
    const dialogClose = {
      box: boxOf(close),
      disabled: close !== null && isDisabledControl(close),
      target: close ? clickTarget(doc, win, close) : null,
    };
    return { kind: 'dialog', box: boxOf(dialog), dialogClose };
  }
  return { kind: 'closed' };
}

/** Where the operations panel's Run button sits, to tell a click on it. */
export const readRunButtonBox = (doc: Document): RectBox | null =>
  boxOf(doc.querySelector(SELECTORS.operations)?.querySelector('button[type="submit"]'));

/** Where the controls that open each popup sit, to tell which one a click landed on. */
export function readPopupTriggers(doc: Document): PopupTriggers {
  return {
    speed: boxOf(doc.querySelector(SELECTORS.speed)),
    menu: boxOf(moreButtonOf(doc)),
    dialog: boxOf(doc.querySelector(SHORTCUTS_BUTTON)),
  };
}

/** Whether the open Speed menu's list scrolls inside its own box, clipping some speeds (B72). */
export function speedMenuScrolls(doc: Document, win: Window): boolean {
  const speed = doc.querySelector(SPEED_MENU);
  return speed !== null && speedListScrolls(win.getComputedStyle(speed).overflowY, speed.scrollHeight, speed.clientHeight);
}

/** Where to click a control, if it is on screen, and how far down the page its centre is. */
export type Spot = { target: ClickTarget | null; docY: number | null };

/** How far the page scrolls, and a point off the drawing and code listing to wheel from. */
export type ScrollMetrics = {
  y: number;
  max: number;
  height: number;
  origin: { x: number; y: number } | null;
};

export type ResizeSpots = {
  speedTrigger: Spot;
  moreButton: Spot;
  submitButton: Spot;
  firstInput: Spot;
  themeToggle: Spot;
  shortcutsButton: Spot;
  speedOptions: Spot[];
  selectedSpeedOption: Spot;
  themeMenuItems: Spot[];
  dialogClose: Spot;
  playbackButtons: Spot[];
  scroll: ScrollMetrics;
};

const NO_SPOT: Spot = { target: null, docY: null };

function spotOf(doc: Document, win: Window, element: Element | null | undefined): Spot {
  if (!element) return NO_SPOT;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return NO_SPOT;
  return { target: clickTarget(doc, win, element), docY: rect.top + rect.height / 2 + win.scrollY };
}

/**
 * Points to wheel from: the page gutters first, then bottom and top centre.
 * Stage zooms on wheel events and the code listing scrolls on its own, so
 * neither may be under the point.
 */
function scrollOrigin(doc: Document, win: Window): { x: number; y: number } | null {
  const candidates = [
    { x: 6, y: Math.round(win.innerHeight / 2) },
    { x: Math.max(1, win.innerWidth - 6), y: Math.round(win.innerHeight / 2) },
    { x: Math.round(win.innerWidth / 2), y: Math.max(1, win.innerHeight - 32) },
    { x: Math.round(win.innerWidth / 2), y: 24 },
  ];
  return (
    candidates.find(({ x, y }) => {
      const hit = doc.elementFromPoint(x, y);
      return hit !== null && hit.closest(`${SELECTORS.drawing}, ${SELECTORS.codeList}`) === null;
    }) ?? null
  );
}

/** Where each control the resize generator uses sits, and how the page scrolls. */
export function readResizeSpots(doc: Document, win: Window): ResizeSpots {
  const spot = (element: Element | null | undefined) => spotOf(doc, win, element);
  const all = (selector: string) => Array.from(doc.querySelectorAll(selector));
  const section = doc.querySelector(SELECTORS.operations);
  const speedMenu = doc.querySelector(SPEED_MENU);
  const dialog = doc.querySelector(SELECTORS.dialog);
  const scroller = doc.scrollingElement ?? doc.documentElement;
  return {
    speedTrigger: spot(doc.querySelector(SELECTORS.speed)),
    moreButton: spot(moreButtonOf(doc)),
    submitButton: spot(section?.querySelector('button[type="submit"]')),
    firstInput: spot(section ? operationInputs(section)[0] : null),
    themeToggle: spot(doc.querySelector(THEME_TOGGLE)),
    shortcutsButton: spot(doc.querySelector(SHORTCUTS_BUTTON)),
    speedOptions: Array.from(speedMenu?.querySelectorAll('[role="option"]') ?? [], spot),
    selectedSpeedOption: spot(speedMenu?.querySelector('[role="option"][aria-selected="true"]')),
    themeMenuItems: all(`${OPEN_MENU} [role="menuitemcheckbox"]`).map(spot),
    dialogClose: spot(dialog?.querySelector('button[aria-label="Close"]')),
    playbackButtons: all(`${SELECTORS.playback} button`).map(spot),
    scroll: {
      y: win.scrollY,
      max: Math.max(0, scroller.scrollHeight - win.innerHeight),
      height: win.innerHeight,
      origin: scrollOrigin(doc, win),
    },
  };
}
