// Reads the playback toolbar on /crumbs for the playback spec (3a.5): what it
// shows (playbackWatch.ts, SeenPlayback), the Speed menu with its list
// (speedChoice.ts, SeenChoice), and where its parts are: the five buttons in
// order (Back to the start, Previous step, Play, Next step, Skip to the end;
// only Play has a name), the slider's rail and thumb, and the speeds of the
// open list. Disabled buttons carry aria-disabled, not `disabled`
// (clickTarget.ts, isDisabledControl); the slider's input has `disabled`. The
// step caption is only read: the page hides it in windows up to 1360px wide.
// Class names are hashed, so parts are found by role, label and position. It
// registers no extractor.
import { getFingerprint, type Fingerprint } from '@antithesishq/bombadil/browser';
import { isShown } from '../shared/opacity.ts';
import { clickTarget, isDisabledControl, type ClickTarget } from '../visualiser/clickTarget.ts';
import { textOf } from './crumbsPage.ts';
import { reachTarget, scrollsTo } from './reachPage.ts';
import { BUTTONS, type ButtonName, type SeenPlayback } from './playbackWatch.ts';
import type { SeenChoice } from './speedChoice.ts';
import type { Box } from './swapChecks.ts';
import { boxOf, seenText } from './swapPage.ts';

/** A button: its box, where to click it (disabled too), and whether it is really shown and can be clicked; off screen on a phone, once scrolled to (reachPage.ts). */
export type ButtonSpot = { box: Box; target: ClickTarget | null; clickable: boolean };
/** The slider's rail (the track two levels above its input) and the thumb's middle. */
export type RailSpot = { box: Box; fingerprint: Fingerprint; y: number; thumbX: number; clickable: boolean };
/** A speed in the open list. */
export type OptionSpot = { label: string; box: Box; target: ClickTarget | null };
export type ToolbarSpots = {
  buttons: Partial<Record<ButtonName, ButtonSpot>>;
  rail: RailSpot | null;
  /** The Speed menu's trigger. */
  menu: { box: Box; target: ClickTarget | null } | null;
  options: OptionSpot[];
};
export const NO_SPOTS: ToolbarSpots = { buttons: {}, rail: null, menu: null, options: [] };

type Parts = { toolbar: Element; buttons: Element[]; input: HTMLInputElement | null; caption: Element | null; menu: Element | null };

function partsOf(doc: Document): Parts | null {
  const toolbar = doc.querySelector('main [role="toolbar"][aria-label="Playback"]');
  const around = toolbar?.parentElement;
  if (!toolbar || !around) return null;
  return {
    toolbar,
    buttons: Array.from(toolbar.querySelectorAll('button')),
    input: around.querySelector<HTMLInputElement>('input[type="range"]'),
    caption: around.querySelector(':scope > p'),
    menu: around.querySelector('[aria-label="Speed"]'),
  };
}

/** The slider's value in tenths, as the page shows it; null when there is none. */
function sliderOf(input: HTMLInputElement | null): number | null {
  const value = input === null ? NaN : Number(input.value);
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

/** What the toolbar shows, or null when there is none. */
export function readToolbar(doc: Document): SeenPlayback | null {
  const parts = partsOf(doc);
  if (parts === null) return null;
  const on = (name: ButtonName): boolean => {
    const button = parts.buttons[BUTTONS.indexOf(name)];
    return button !== undefined && !isDisabledControl(button);
  };
  return {
    on: { start: on('start'), back: on('back'), play: on('play'), next: on('next'), end: on('end'), slider: parts.input !== null && !parts.input.disabled },
    label: parts.buttons[BUTTONS.indexOf('play')]?.getAttribute('aria-label') ?? '',
    caption: parts.caption === null ? '(no step caption)' : textOf(parts.caption),
    slider: sliderOf(parts.input),
    speed: textOf(parts.menu),
  };
}

const speedOptions = (doc: Document): Element[] => Array.from(doc.querySelectorAll('[role="listbox"][aria-label="Speed"] [role="option"]'));

/** The Speed menu, or null when there is none. Its label says so when it is not really shown, and a speed when it cannot be clicked. */
export function readChoice(doc: Document, win: Window): SeenChoice | null {
  const menu = partsOf(doc)?.menu ?? null;
  if (menu === null) return null;
  const open = menu.getAttribute('aria-expanded') === 'true';
  const optionOf = (option: Element): string => (clickTarget(doc, win, option) === null ? `${textOf(option)} (cannot be clicked)` : textOf(option));
  return { label: seenText(doc, win, menu), open, options: open ? speedOptions(doc).map(optionOf) : [] };
}

/** Whether a click at this point reaches the slider (its thumb or rail), not something over it. */
function reaches(doc: Document, slider: Element, x: number, y: number): boolean {
  const hit = doc.elementFromPoint(x, y);
  return hit !== null && slider.contains(hit);
}

/** Where the toolbar's parts are. */
export function toolbarSpots(doc: Document, win: Window): ToolbarSpots {
  const parts = partsOf(doc);
  if (parts === null) return NO_SPOTS;
  const buttons: Partial<Record<ButtonName, ButtonSpot>> = {};
  BUTTONS.forEach((name, i) => {
    const button = parts.buttons[i];
    if (button !== undefined) buttons[name] = { box: boxOf(button), target: reachTarget(doc, win, button, true), clickable: isShown(button, doc.body, win) && reachTarget(doc, win, button) !== null };
  });
  const thumb = parts.input?.parentElement ?? null;
  const track = thumb?.parentElement ?? null;
  let rail: RailSpot | null = null;
  if (thumb !== null && track !== null) {
    const box = boxOf(track);
    const y = (box.top + box.bottom) / 2;
    const thumbBox = boxOf(thumb);
    const slider = track.closest('[role="group"]') ?? track;
    const fits = box.right - box.left > 2 && box.left >= 0 && box.right <= win.innerWidth;
    const uncovered = y >= 0 && y < win.innerHeight ? [0.1, 0.5, 0.9].every((f) => reaches(doc, slider, box.left + (box.right - box.left) * f, y)) : scrollsTo(win, box.left, y);
    const clickable = fits && uncovered && isShown(track, doc.body, win) && !parts.input?.disabled;
    rail = { box, fingerprint: getFingerprint(track), y, thumbX: (thumbBox.left + thumbBox.right) / 2, clickable };
  }
  const options = speedOptions(doc).map((option) => ({ label: textOf(option), box: boxOf(option), target: clickTarget(doc, win, option) }));
  return { buttons, rail, menu: parts.menu && { box: boxOf(parts.menu), target: reachTarget(doc, win, parts.menu) }, options };
}
