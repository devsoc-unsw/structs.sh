// Reads the game on /crumbs for the running spec (3a.3): what swapPage.ts
// reads, with each slot's lock icon and `disabled` apart, the step caption,
// the Goal reached badge, the Try result and the messages (runChecks.ts,
// SeenRun); and where the slots, Run, Skip, Share and the Speed menu are and
// whether they can be clicked. A chip, score, badge, reason or message must really be
// seen, as swapPage.ts asks of the readouts and Tries left: when it is not,
// its text says so, so it differs. The step caption is only read: the page
// hides it in windows up to 1360px wide. Class names are hashed by CSS
// modules, so parts are found by role, label and position. It registers no
// extractor.
import { isShown } from '../shared/opacity.ts';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { reachTarget } from './reachPage.ts';
import { textOf } from './crumbsPage.ts';
import type { SeenRun, SeenRunSlot } from './runChecks.ts';
import { FASTEST } from './runGuards.ts';
import type { Box } from './swapChecks.ts';
import { boxOf, chipItems, gameButton, readGame, scoreOutput, seenText, slotButtons } from './swapPage.ts';

const NO_CAPTION = '(no step caption)';

/** A shown output's text, or null when there is none. */
function outputText(doc: Document, win: Window, el: Element | null): string | null {
  return el === null ? null : seenText(doc, win, el);
}

/** A slot's number as seen; when it is not shown, its text says so. */
export function slotValue(doc: Document, win: Window, button: HTMLButtonElement): string {
  const number = button.querySelector(':scope > span');
  return number === null ? `${textOf(button)} (not shown)` : seenText(doc, win, number);
}

function seenSlot(doc: Document, win: Window, button: HTMLButtonElement): SeenRunSlot {
  return {
    value: slotValue(doc, win, button),
    lockIcon: button.querySelector('svg') !== null,
    disabled: button.disabled,
    pressed: button.getAttribute('aria-pressed'),
  };
}

/** The playback toolbar's step caption: the paragraph beside the toolbar. */
const captionOf = (doc: Document): Element | null =>
  doc.querySelector('main [role="toolbar"][aria-label="Playback"]')?.parentElement?.querySelector(':scope > p') ?? null;

/** The game /crumbs shows, or null off /crumbs or when it shows no slots. */
export function readRun(doc: Document, win: Window): SeenRun | null {
  const read = readGame(doc, win);
  if (read === null) return null;
  const caption = captionOf(doc);
  return {
    ...read.game,
    slots: slotButtons(read.group).map((button) => seenSlot(doc, win, button)),
    chips: chipItems(doc).map((chip) => seenText(doc, win, chip)),
    score: outputText(doc, win, scoreOutput(doc)),
    caption: caption === null ? NO_CAPTION : textOf(caption),
    badge: outputText(doc, win, doc.querySelector('main output[aria-label="Goal reached"]')),
    miss: outputText(doc, win, doc.querySelector('main output[aria-label="Try result"]')),
    messages: Array.from(doc.querySelectorAll('main span[aria-live="polite"]'), (span) => seenText(doc, win, span)),
  };
}

/** The alerts the page shows; in a game that loaded and saves its tries there are none. */
export const alertsOf = (doc: Document, win: Window): string[] =>
  Array.from(doc.querySelectorAll('main [role="alert"]')).filter((alert) => isShown(alert, doc.body, win)).map((alert) => textOf(alert));

/** A control: its box, where to click it (disabled too), and whether it is enabled and can be clicked; off screen, once scrolled to (reachPage.ts). */
export type Spot = { box: Box; target: ClickTarget | null; enabled: boolean; clickable: boolean };

const spotOf = (doc: Document, win: Window, el: HTMLButtonElement): Spot => ({
  box: boxOf(el),
  target: reachTarget(doc, win, el, true),
  enabled: !el.disabled,
  clickable: reachTarget(doc, win, el) !== null,
});

/** The controls of the game on screen; no slots and null buttons when there is no game. */
export type RunSpots = {
  slots: Spot[];
  run: Spot | null;
  skip: Spot | null;
  /** Share, there once the game is over. */
  share: Spot | null;
  /** The Speed menu's trigger, what it says (`1×`), whether its list is open, and its fastest option once open. */
  speed: { box: Box; target: ClickTarget | null; label: string; open: boolean; fastest: { box: Box; target: ClickTarget | null } | null } | null;
};

export function runSpots(doc: Document, win: Window): RunSpots {
  const read = readGame(doc, win);
  if (read === null) return { slots: [], run: null, skip: null, share: null, speed: null };
  const button = (text: string): Spot | null => {
    const el = gameButton(doc, text);
    return el === undefined ? null : spotOf(doc, win, el);
  };
  const trigger = doc.querySelector('main [aria-label="Speed"]');
  const fastest = Array.from(doc.querySelectorAll('[role="option"]')).find((option) => textOf(option) === FASTEST);
  const open = trigger?.getAttribute('aria-expanded') === 'true';
  return {
    slots: slotButtons(read.group).map((el) => spotOf(doc, win, el)),
    run: button('Run'),
    skip: button('Skip'),
    share: button('Share'),
    speed: trigger
      ? {
        box: boxOf(trigger), target: reachTarget(doc, win, trigger), label: textOf(trigger), open,
        fastest: open && fastest ? { box: boxOf(fastest), target: clickTarget(doc, win, fastest) } : null,
      }
      : null,
  };
}
