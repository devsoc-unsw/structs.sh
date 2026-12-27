// Reads /crumbs for the keys spec (3a.7a): which Tab stop has the focus
// (document.activeElement) and whether its ring shows, the "Keyboard
// controls" help (open, and its text, marked when it is not shown), and the
// boxes of the slots, Run, Skip and the Speed menu, so a click of the next
// state can be told by where it landed. A ring (focusRing.ts) must be on an
// element that shows: the stop itself, or for the slider, whose input is
// hidden, the thumb around it. Class names are hashed, so parts are found by
// role, label and position. It registers no extractor.
import { isShown } from '../shared/opacity.ts';
import { LABELS, textOf } from './crumbsPage.ts';
import { DRAWINGS } from './reachPage.ts';
import { FASTEST } from './runGuards.ts';
import { drawsRing, type RingKind } from './focusRing.ts';
import type { SeenFocus, Stop } from './focusWatch.ts';
import type { Box } from './swapChecks.ts';
import { boxOf, gameButton, readGame, seenText, slotButtons } from './swapPage.ts';

export { DRAWINGS };

const ABOUT = 'header button[aria-label="About Structs CRUMBS"]';
const TOGGLE = 'header button[aria-label="Dark mode"]';
const HOME = `header a[aria-label="${LABELS.home}"]`;
const TOOLBAR = 'main [role="toolbar"][aria-label="Playback"]';
const SPEED = 'main [aria-label="Speed"]';
const HELP_SUMMARY = 'Keyboard controls';
/** What the open help says. */
export const HELP_TEXT = 'Press Enter or Space to pick a number. Use Left or Right to swap it with the next unlocked one, or Tab to another and press Enter or Space to swap. Escape clears the selection.';

/** Where the controls a click can focus were: slots by index, Run, Skip, the Speed menu and 5× in its open list. */
export type KeyBoxes = { slots: Box[]; run: Box | null; skip: Box | null; speed: Box | null; fastest: Box | null };
export const NO_BOXES: KeyBoxes = { slots: [], run: null, skip: null, speed: null, fastest: null };

/** The help as the page shows it; null when there is none. */
export type SeenHelp = { open: boolean; text: string } | null;

export type SeenKeys = { focus: SeenFocus; help: SeenHelp; speedOpen: boolean; boxes: KeyBoxes };

const drawingsOf = (doc: Document): Element[] => Array.from(doc.querySelectorAll(DRAWINGS));

/** The help's summary, or undefined when there is none. */
const helpSummary = (doc: Document): Element | undefined =>
  Array.from(doc.querySelectorAll('main details > summary')).find((summary) => textOf(summary) === HELP_SUMMARY);

/** The stop an element is, or null when it is none of them. */
function stopOf(doc: Document, el: Element): Stop | null {
  if (el.matches('header button') && textOf(el) === LABELS.goBack) return 'goBack';
  if (el.matches(HOME)) return 'home';
  if (el.matches(ABOUT)) return 'about';
  if (el.matches(TOGGLE)) return 'theme';
  const group = readGroup(doc);
  const slot = group === null ? -1 : slotButtons(group).indexOf(el as HTMLButtonElement);
  if (slot >= 0) return `slot:${slot}`;
  const drawing = drawingsOf(doc).indexOf(el);
  if (drawing >= 0) return `drawing:${drawing}`;
  if (el.closest(TOOLBAR) !== null) return 'toolbar';
  if (el.matches('main input[type="range"]')) return 'slider';
  if (el.matches(SPEED)) return 'speed';
  if (el === gameButton(doc, 'Run')) return 'run';
  if (el === gameButton(doc, 'Skip')) return 'skip';
  if (el === gameButton(doc, 'Share')) return 'share';
  return el === helpSummary(doc) ? 'help' : null;
}

const readGroup = (doc: Document): Element | null => doc.querySelector('main [role="group"][aria-label="Crumb array"]');

/** Whether an element shows, and draws a ring. */
const ringOn = (doc: Document, win: Window, el: Element, kind: RingKind): boolean => isShown(el, doc.body, win) && drawsRing(win.getComputedStyle(el), kind);

/** The focused stop and its ring; 'other' with its label for anything else focused. */
export function readFocus(doc: Document, win: Window): SeenFocus {
  const el = doc.activeElement;
  if (el === null || el === doc.body || el === doc.documentElement) return { stop: null, label: '', ring: false };
  const stop = stopOf(doc, el);
  const label = el.getAttribute('aria-label') ?? textOf(el).slice(0, 60);
  if (stop === null) return { stop: 'other', label: `${el.tagName.toLowerCase()} ${label}`.trim(), ring: ringOn(doc, win, el, 'outline') };
  const ringed = stop === 'slider' && el.parentElement !== null ? el.parentElement : el;
  return { stop, label, ring: ringOn(doc, win, ringed, stop.startsWith('drawing:') ? 'inset' : 'outline') };
}

/** The help, open or closed, with its text squeezed to single spaces; a paragraph that is not shown says so. */
export function readHelp(doc: Document, win: Window): SeenHelp {
  const summary = helpSummary(doc);
  const details = summary?.parentElement;
  if (!(details instanceof HTMLDetailsElement)) return null;
  const text = Array.from(details.querySelectorAll('p'), (p) => seenText(doc, win, p)).join(' ').replace(/\s+/g, ' ').trim();
  return { open: details.open, text };
}

/** Where the slots, Run, Skip and the Speed menu are; none when there is no game. */
export function readBoxes(doc: Document, win: Window): KeyBoxes {
  if (readGame(doc, win) === null) return NO_BOXES;
  const group = readGroup(doc);
  const box = (el: Element | null | undefined): Box | null => (el ? boxOf(el) : null);
  const speed = doc.querySelector(SPEED);
  const open = speed?.getAttribute('aria-expanded') === 'true';
  const fastest = open ? Array.from(doc.querySelectorAll('[role="option"]')).find((option) => textOf(option) === FASTEST) : undefined;
  return {
    slots: group === null ? [] : slotButtons(group).map((slot) => boxOf(slot)),
    run: box(gameButton(doc, 'Run')),
    skip: box(gameButton(doc, 'Skip')),
    speed: box(speed),
    fastest: box(fastest),
  };
}

/** What the keys spec reads of the page each state. */
export function readKeys(doc: Document, win: Window): SeenKeys {
  return {
    focus: readFocus(doc, win),
    help: readHelp(doc, win),
    speedOpen: doc.querySelector(SPEED)?.getAttribute('aria-expanded') === 'true',
    boxes: readBoxes(doc, win),
  };
}
