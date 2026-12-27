// Reads the game on /crumbs for the swapping spec (3a.2): the slots (value,
// lock and aria-pressed), the live line after them, the drawings and readouts,
// the tries and the Run, Skip and Share buttons (swapChecks.ts, SeenPlay); and
// where each slot is, where its value sits and where it can be clicked. The
// running spec (runPage.ts) reads the same parts through readGame. Class
// names are hashed by CSS modules, so parts are found by role, label, id and
// position, never by class. It registers no extractor.
import { isShown } from '../shared/opacity.ts';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { CRUMBS_PATH, slotOf, textOf } from './crumbsPage.ts';
import { inReadingOrder, type Box, type Drawing, type Readout, type SeenPlay, type SeenSlot, type Shown } from './swapChecks.ts';

/** What the live line reads as when there is no `<p aria-live="polite">` right after the slots. */
const NO_LIVE_LINE = '(no live line after the slots)';
const TRIES_LABEL = 'crumbs-tries-label';
const SCORE_LABEL = 'crumbs-score-label';

/** The group of slots, or null. */
const crumbArray = (doc: Document): Element | null => doc.querySelector('main [role="group"][aria-label="Crumb array"]');
export const slotButtons = (group: Element): HTMLButtonElement[] => Array.from(group.querySelectorAll<HTMLButtonElement>(':scope > button'));

/** The texts an svg shows, left to right (then top to bottom). None when the svg itself, or anything around it, is not shown. */
function drawingOf(doc: Document, svg: SVGSVGElement, win: Window): Drawing {
  const texts = Array.from(svg.querySelectorAll('text'))
    .filter((text) => isShown(text, doc.body, win) && text.getBoundingClientRect().width > 0)
    .map((text) => {
      const box = text.getBoundingClientRect();
      return { label: textOf(text), x: box.left + box.width / 2, y: box.top + box.height / 2 };
    });
  return { id: svg.id, labels: inReadingOrder(texts).map((text) => text.label) };
}

/** Whether each text in `el` takes up room (not at font-size 0) and is not off the page: past a side of the window, or above the page's top. */
function textHasRoom(doc: Document, win: Window, el: Element): boolean {
  const texts = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  while (texts.nextNode() !== null) {
    if ((texts.currentNode.textContent ?? '').trim() === '') continue;
    range.selectNodeContents(texts.currentNode);
    const { left, right, bottom, width, height } = range.getBoundingClientRect();
    if (width === 0 || height === 0 || right <= 0 || left >= win.innerWidth || bottom + win.scrollY <= 0) return false;
  }
  return true;
}

/** An element's text, marked when it is not really shown: hidden, faded out, of no size or off the page. A colour or clipping that hides it is not noticed. */
export function seenText(doc: Document, win: Window, el: Element): string {
  const text = textOf(el);
  return isShown(el, doc.body, win) && textHasRoom(doc, win, el) ? text : `${text} (not shown)`;
}

/** The outputs named by a label element (aria-labelledby), but for Tries left and Score. */
function readoutsOf(doc: Document, win: Window): Readout[] {
  return Array.from(doc.querySelectorAll('main output[aria-labelledby]')).flatMap((output) => {
    const id = output.getAttribute('aria-labelledby') ?? '';
    if (id === TRIES_LABEL || id === SCORE_LABEL) return [];
    return [{ label: textOf(doc.getElementById(id)), value: seenText(doc, win, output) }];
  });
}

/** The game's button with this exact text, or undefined. */
export const gameButton = (doc: Document, text: string): HTMLButtonElement | undefined =>
  Array.from(doc.querySelectorAll<HTMLButtonElement>('main button')).find((el) => textOf(el) === text);

/** Whether a button with this exact text is in the game, and enabled. */
function buttonShown(doc: Document, text: string): Shown {
  const button = gameButton(doc, text);
  return button === undefined ? 'missing' : button.disabled ? 'off' : 'on';
}

/** A slot's value, lock and aria-pressed. A number that is not shown says so in the value, so it differs. */
function seenSlot(doc: Document, win: Window, button: HTMLButtonElement): SeenSlot {
  const number = button.querySelector(':scope > span');
  const { value, locked } = slotOf(button);
  const isNumberShown = number !== null && isShown(number, doc.body, win);
  return { value: isNumberShown ? value : `${value} (not shown)`, locked, pressed: button.getAttribute('aria-pressed') };
}

/** The Score output, or null. */
export const scoreOutput = (doc: Document): Element | null =>
  doc.querySelector(`main output[aria-labelledby="${SCORE_LABEL}"], main output[aria-label="Score"]`);
/** The try chips. */
export const chipItems = (doc: Document): Element[] => Array.from(doc.querySelectorAll('main ol[aria-label="Tries"] > li'));

/** The group of slots and the parts of the game but the slots, as the swapping spec reads them; null off /crumbs or with no slots. */
export function readGame(doc: Document, win: Window): { group: Element; game: Omit<SeenPlay, 'slots'> } | null {
  if (win.location.pathname !== CRUMBS_PATH) return null;
  const group = crumbArray(doc);
  if (group === null) return null;
  const live = group.nextElementSibling;
  const score = scoreOutput(doc);
  const triesLeft = doc.querySelector(`main output[aria-labelledby="${TRIES_LABEL}"]`);
  const game = {
    announced: live?.tagName === 'P' && live.getAttribute('aria-live') === 'polite' ? textOf(live) : NO_LIVE_LINE,
    drawings: Array.from(doc.querySelectorAll<SVGSVGElement>('main svg[id$="canvas"]:not([id$="code-canvas"])'), (svg) => drawingOf(doc, svg, win)),
    readouts: readoutsOf(doc, win),
    triesLeft: triesLeft === null ? '' : seenText(doc, win, triesLeft),
    chips: chipItems(doc).map((chip) => textOf(chip)),
    run: buttonShown(doc, 'Run'),
    skip: buttonShown(doc, 'Skip'),
    share: buttonShown(doc, 'Share'),
    score: score === null ? null : textOf(score),
  };
  return { group, game };
}

/** The game /crumbs shows, or null off /crumbs or when it shows no slots. */
export function readPlay(doc: Document, win: Window): SeenPlay | null {
  const read = readGame(doc, win);
  return read === null ? null : { slots: slotButtons(read.group).map((button) => seenSlot(doc, win, button)), ...read.game };
}

export const boxOf = (el: Element | null): Box => {
  if (el === null) return { left: NaN, top: NaN, right: NaN, bottom: NaN };
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};

/** A slot on screen: its box, its value's box, and where it can be clicked. */
export type SlotSpot = {
  slot: Box;
  value: Box;
  /** Where to click it, locked slots too (a click there must do nothing); null when covered or off screen. */
  target: ClickTarget | null;
  /** Whether it can be clicked as a free slot: enabled, on screen and not covered. */
  clickable: boolean;
};

/** Every slot of the game on screen, in order; empty when there is none. */
export function slotSpots(doc: Document, win: Window): SlotSpot[] {
  const group = win.location.pathname === CRUMBS_PATH ? crumbArray(doc) : null;
  if (group === null) return [];
  return slotButtons(group).map((button) => ({
    slot: boxOf(button),
    // The number is the span that slides when two values swap.
    value: boxOf(button.querySelector(':scope > span')),
    target: clickTarget(doc, win, button, true),
    clickable: clickTarget(doc, win, button) !== null,
  }));
}
