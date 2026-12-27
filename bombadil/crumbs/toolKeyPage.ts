// Reads /crumbs for the toolbar keys spec (3a.7b): which toolbar buttons are
// Tab stops (tabindex 0), the one focused, and the toolbar's tooltips really
// shown (toolFocus.ts, SeenTools); and the Speed menu as keys see it: its
// label, whether its list is open, the speeds listed, the one focused and
// whether it shows its ring, and those marked selected (speedKeys.ts,
// SeenSpeedKeys). The tooltips are always in the page, hidden; one counts as
// shown when it is not `hidden`, has a size and shows (visibility, opacity).
// Class names are hashed, so parts are found by role, label and position. It
// registers no extractor.
import { isShown } from '../shared/opacity.ts';
import { textOf } from './crumbsPage.ts';
import { drawsRing } from './focusRing.ts';
import { BUTTONS, NAMES, type ButtonName } from './playbackWatch.ts';
import type { SeenSpeedKeys } from './speedKeys.ts';
import { seenText } from './swapPage.ts';
import type { SeenTools } from './toolFocus.ts';

const TOOLBAR = 'main [role="toolbar"][aria-label="Playback"]';
const SPEED = 'main [aria-label="Speed"]';
const OPTIONS = '[role="listbox"][aria-label="Speed"] [role="option"]';
/** The names a tooltip of the toolbar could show, Play's too, though it should have none (toolFocus.ts). */
const TOOL_NAMES: readonly string[] = [...BUTTONS.map((name) => NAMES[name]), 'Pause', 'Replay'];

/** Whether an element is really shown: not hidden, with a size, and visible. */
function really(doc: Document, win: Window, el: Element): boolean {
  if (el.hasAttribute('hidden')) return false;
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && isShown(el, doc.body, win);
}

/** The toolbar's Tab stops, focused button and tooltips shown; null when there is no toolbar. */
export function readTools(doc: Document, win: Window): SeenTools | null {
  const toolbar = doc.querySelector(TOOLBAR);
  if (toolbar === null) return null;
  const buttons = Array.from(toolbar.querySelectorAll('button'));
  const named = (pick: (button: HTMLButtonElement) => boolean): ButtonName[] =>
    BUTTONS.filter((_, i) => buttons[i] !== undefined && pick(buttons[i]));
  const names = Array.from(doc.querySelectorAll('[role="tooltip"]'))
    .filter((tip) => TOOL_NAMES.includes(textOf(tip)) && really(doc, win, tip))
    .map((tip) => textOf(tip));
  return {
    stops: named((button) => button.getAttribute('tabindex') === '0'),
    focused: named((button) => button === doc.activeElement).at(0) ?? null,
    names,
  };
}

/** The Speed menu as keys see it; null when there is none. */
export function readSpeedKeys(doc: Document, win: Window): SeenSpeedKeys | null {
  const menu = doc.querySelector(SPEED);
  if (menu === null) return null;
  const open = menu.getAttribute('aria-expanded') === 'true';
  const options = open ? Array.from(doc.querySelectorAll(OPTIONS)) : [];
  const lit = options.find((option) => option === doc.activeElement) ?? null;
  return {
    label: seenText(doc, win, menu),
    open,
    options: options.map((option) => textOf(option)),
    lit: lit === null ? null : textOf(lit),
    ring: lit !== null && isShown(lit, doc.body, win) && drawsRing(win.getComputedStyle(lit), 'outline'),
    chosen: options.filter((option) => option.getAttribute('aria-selected') === 'true').map((option) => textOf(option)),
  };
}
