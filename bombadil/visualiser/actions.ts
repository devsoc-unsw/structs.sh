// Guided Bombadil actions for the visualiser shell. Instead of clicking
// anything on the page, they pick operations, type numbers the inputs expect
// (and some they don't), run them, seek along the timeline slider, and drive
// playback, data, zoom and theme controls, drag the drawing, and visit share
// links. On a phone they also scroll the page and use the collapsed header's
// More menu. An open speed menu, dialog or menu takes priority so a popup
// never strands the run.
import {
  actions,
  extract,
  getFingerprint,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import { reload, waitOnce } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import {
  dataActionButtonsOf,
  isDisabledControl,
  operationInputs,
  operationsCell,
  routeCell,
  SELECTORS,
} from './extractors.ts';
import { clickTarget, type ClickTarget } from './clickTarget.ts';
import {
  collapsedMenuActions,
  collapsedMenuOpen,
  collapsedMoreButtonActions,
  pageScrollActions,
} from './phoneActions.ts';
import { buildSharePath, SHARE_LINK_SEGMENTS, withPreservedEngineQuery } from './shellChecks.ts';
import { stageDrags } from './stageDrag.ts';

type ClickTargets = {
  opRadios: ClickTarget[];
  opInputs: ClickTarget[];
  keypadButtons: ClickTarget[];
  submitButtons: ClickTarget[];
  playbackButtons: ClickTarget[];
  sliderTargets: ClickTarget[];
  speedOptions: ClickTarget[];
  dataActionButtons: ClickTarget[];
  zoomButtons: ClickTarget[];
  themeButtons: ClickTarget[];
  shortcutsButtons: ClickTarget[];
  dialogButtons: ClickTarget[];
};

const SLIDER_TRACK = '[data-slot="slider"] [data-slot="slider-track"]';
const SLIDER_PARTS =
  '[data-slot="slider-control"], [data-slot="slider-track"], [data-slot="slider-indicator"], [data-slot="slider-thumb"]';
const SCRUB_FRACTIONS = [0.25, 0.5, 0.75];

/** Points a quarter, half and three quarters along each enabled timeline slider track. */
function sliderTargets(doc: Document, win: Window): ClickTarget[] {
  const targets: ClickTarget[] = [];
  for (const track of Array.from(doc.querySelectorAll(SLIDER_TRACK))) {
    const root = track.closest('[data-slot="slider"]');
    if (!root || isDisabledControl(root) || isDisabledControl(track)) continue;
    const style = win.getComputedStyle(track);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const y = rect.top + rect.height / 2;
    for (const fraction of SCRUB_FRACTIONS) {
      const x = rect.left + rect.width * fraction;
      if (x < 0 || y < 0 || x >= win.innerWidth || y >= win.innerHeight) continue;
      const hit = doc.elementFromPoint(x, y);
      const part = hit?.closest(SLIDER_PARTS) ?? null;
      if (!part || !root.contains(part)) continue;
      targets.push({ fingerprint: getFingerprint(track), point: { x, y } });
    }
  }
  return targets;
}

/** Every clickable target in the visualiser shell, grouped by what it does. */
const clickableTargets = extract((state): ClickTargets => {
  const doc = state.document;
  const targetsOf = (elements: Iterable<Element>): ClickTarget[] => {
    const targets: ClickTarget[] = [];
    for (const element of elements) {
      const target = clickTarget(doc, state.window, element);
      if (target) targets.push(target);
    }
    return targets;
  };
  const all = (selector: string) => Array.from(doc.querySelectorAll(selector));
  const ops = SELECTORS.operations;
  const section = doc.querySelector(ops);
  return {
    opRadios: targetsOf(all(`${ops} [role="radio"]`)),
    opInputs: targetsOf(section ? operationInputs(section) : []),
    keypadButtons: targetsOf(all('[aria-label="Number keys"] button')),
    submitButtons: targetsOf(all(`${ops} button[type="submit"]`)),
    playbackButtons: targetsOf(all(`${SELECTORS.playback} button, ${SELECTORS.speed}`)),
    sliderTargets: sliderTargets(doc, state.window),
    speedOptions: targetsOf(all('[role="listbox"] [role="option"]')),
    dataActionButtons: targetsOf(dataActionButtonsOf(doc)),
    zoomButtons: targetsOf(all('[aria-label="Zoom"] button')),
    themeButtons: targetsOf(all('button[aria-label="Dark mode"]')),
    shortcutsButtons: targetsOf(all('button[aria-label="Keyboard shortcuts"]')),
    dialogButtons: targetsOf(all(`${SELECTORS.dialog} button`)),
  };
});

const clicksOn = (pick: (targets: ClickTargets) => ClickTarget[]) =>
  actions(() =>
    pick(clickableTargets.current).map(
      ({ fingerprint, point }): ActionTemplate => ({ Click: { fingerprint, point } }),
    ),
  );

const ENTER: ActionTemplate = { PressKey: { code: 13 } };
const BACKSPACE: ActionTemplate = { PressKey: { code: 8 } };
const ESCAPE: ActionTemplate = { PressKey: { code: 27 } };

const typeMatching = (pattern: string): ActionTemplate => ({
  TypeText: { text: { Regexp: pattern } },
});

/** Lists of values: mostly valid, sometimes one value, a negative, decimal, 100+ or text. */
const typeValues = weighted([
  [6, typeMatching('[0-9]{1,2}(,[0-9]{1,2}){1,3}')],
  [3, typeMatching('[0-9]{1,2}')],
  [3, typeMatching('(-[0-9]{1,2}|[0-9]{1,2}\\.[0-9]|[1-9][0-9]{2}|[0-9]{1,2},100|abc|,,,)')],
  [3, ENTER],
  [2, BACKSPACE],
]);

/** One value: mostly valid, with the 0 and 99 boundaries and some out-of-range or invalid text. */
const typeNumber = weighted([
  [6, typeMatching('[0-9]{1,2}')],
  [2, typeMatching('(0|99)')],
  [3, typeMatching('(-[0-9]|100|999|[0-9]\\.[0-9]|abc)')],
  [3, ENTER],
  [2, BACKSPACE],
]);

/** One index: mostly small, sometimes likely past the end, negative, decimal or text. */
const typeIndex = weighted([
  [6, typeMatching('[0-9]')],
  [3, typeMatching('(15|99|100)')],
  [2, typeMatching('(-[0-9]|[0-9]\\.[0-9]|abc)')],
  [3, ENTER],
  [2, BACKSPACE],
]);

const focusedInput = () => {
  const ops = operationsCell.current;
  return ops.kind === 'present' ? (ops.inputs.find((input) => input.focused) ?? null) : null;
};

/** Typing into whichever operation input has focus, shaped by what it takes. */
const typing = actions(() => {
  const focused = focusedInput();
  if (!focused) return [];
  switch (focused.kind) {
    case 'values':
      return typeValues.generate();
    case 'index':
      return typeIndex.generate();
    case 'value':
      return typeNumber.generate();
  }
});

/** Navigates in place to a share-link path, mirroring React Router's history state. */
export const visitSharePath = registerCustomAction(
  'visitSharePath',
  async (_doc: Document, win: Window, path: string) => {
    const page = win as Window & typeof globalThis;
    const prev = page.history.state as { idx?: unknown } | null;
    const idx = typeof prev?.idx === 'number' ? prev.idx + 1 : 1;
    const key = Math.random().toString(36).slice(2, 10);
    page.history.pushState({ usr: null, key, idx }, '', withPreservedEngineQuery(path, page.location.search));
    page.dispatchEvent(new page.PopStateEvent('popstate'));
  },
);

/** Every other share link for the current topic: valid, boundary and malformed data. */
const shareNavActions = actions(() => {
  const route = routeCell.current;
  if (route.kind !== 'visualiser') return [];
  return SHARE_LINK_SEGMENTS.filter((segment) => segment !== route.dataSegment).map((segment) =>
    visitSharePath(buildSharePath(route.topic, segment)),
  );
});

const isSpeedTrigger = ({ fingerprint }: ClickTarget) =>
  fingerprint.role === 'combobox' || fingerprint.accessibleName === 'Speed';

const inputFocused = () => focusedInput() !== null;

/** Whether the speed menu or a dialog is open. */
export const popupOpen = () => {
  const targets = clickableTargets.current;
  return targets.speedOptions.length > 0 || targets.dialogButtons.length > 0;
};

/** An open speed menu or dialog: choose from it, or close it with Escape. */
const popupActions = weighted([
  [10, clicksOn((t) => t.speedOptions)],
  [10, clicksOn((t) => t.dialogButtons)],
  [3, ESCAPE],
]);

type Weighted = [number, ActionGenerator<ActionTemplate>];

type VisualiserActionOptions = {
  /** Whether to fuzz Zoom in/out and stage drags, or only Fit to screen. */
  allowManualCamera?: boolean;
};

const isFitButton = ({ fingerprint }: ClickTarget) =>
  fingerprint.accessibleName === 'Fit to screen';

function createVisualiserActions({
  allowManualCamera = true,
}: VisualiserActionOptions = {}): ActionGenerator<ActionTemplate> {
  // Stage stops auto-fitting after a manual zoom or drag, so sorting skips
  // them to stay in auto-fit for sortingActiveBarsInView; visualiser-nav.ts
  // and the other topic specs still fuzz manual zoom and drag.
  const zoomButtons = allowManualCamera
    ? clicksOn((t) => t.zoomButtons)
    : clicksOn((t) => t.zoomButtons.filter(isFitButton));
  const shellActions = weighted([
    // Operations: choose one, fill its inputs by keypad or typing, run it.
    [12, clicksOn((t) => t.opRadios)],
    [12, clicksOn((t) => t.opInputs)],
    [30, typing],
    [14, clicksOn((t) => t.keypadButtons)],
    [16, clicksOn((t) => t.submitButtons)],
    // Playback, and the speed menu, which stays clickable while the transport is idle.
    [16, clicksOn((t) => t.playbackButtons.filter((target) => !isSpeedTrigger(target)))],
    [4, clicksOn((t) => t.playbackButtons.filter(isSpeedTrigger))],
    // Seek along the timeline, mid-run or after it completes.
    [6, clicksOn((t) => t.sliderTargets)],
    // New, Clear and Copy link.
    [10, clicksOn((t) => t.dataActionButtons)],
    // Open share links with valid, boundary and malformed data.
    [4, shareNavActions],
    // Zoom, pan, theme (the toggle, or the collapsed header's More menu) and shortcuts.
    [5, zoomButtons],
    ...(allowManualCamera ? [[3, stageDrags] satisfies Weighted] : []),
    [4, clicksOn((t) => t.themeButtons)],
    [3, collapsedMoreButtonActions],
    [2, clicksOn((t) => t.shortcutsButtons)],
    // Scroll a page taller than the viewport, as on a phone.
    [8, pageScrollActions],
    // Let animations run, and now and then start over.
    [3, waitOnce],
    [1, reload],
  ]);
  const withPopup = weighted([
    [8, popupActions],
    [1, shellActions],
  ]);
  const withCollapsedMenu = weighted([
    [8, collapsedMenuActions],
    [1, shellActions],
  ]);
  // Clicking anything else moves focus off the input, so typing goes first.
  const withFocusedInput = weighted([
    [3, typing],
    [2, shellActions],
  ]);
  return actions(() => {
    if (popupOpen()) return withPopup.generate();
    if (collapsedMenuOpen()) return withCollapsedMenu.generate();
    if (inputFocused()) return withFocusedInput.generate();
    return shellActions.generate();
  });
}

/** The visualiser shell's action generator: popups, then menus, then typing, then the controls. */
export const visualiserActions = createVisualiserActions();

/** The sorting spec's actions: the shell's, with Fit to screen as the only camera control. */
export const sortingVisualiserActions = createVisualiserActions({ allowManualCamera: false });
