// The About button of the /crumbs header and its tooltip (3a.6), as a pure
// reducer for headerExtractor.ts. The watch is away (not on /crumbs), closed,
// hovering (the pointer came to rest on the button without a press there;
// the tooltip opens after about 140ms) or open, by a click or by the pointer.
// A press on the button opens it, or keeps one opened by the pointer open,
// and closes one opened by a click; a press anywhere else closes it. Nothing
// else closes it: not a run, not its end, not waiting. By keys (3a.7d) a
// Tab onto the button opens it and a Tab off closes it; Enter or Space
// closes an open one, however it was opened, and opens a closed one; Escape
// closes it. aboutDifference compares the watch with the page. The words are written out here by hand,
// never imported from client/, so a change there is caught. Unit tested in
// Node.
import type { Box } from './swapChecks.ts';

export type AboutWatch = { status: 'away' } | { status: 'closed' } | { status: 'hovering' } | { status: 'open'; by: 'click' | 'hover' | 'key' };
export type AboutEvent =
  /** A new arrival on /crumbs: closed. */
  | { type: 'arrived' }
  /** The page was left: away. */
  | { type: 'left' }
  | { type: 'pressed'; on: 'about' | 'elsewhere' }
  /** The pointer came to rest on the button without a press there. */
  | { type: 'rested' }
  | { type: 'seenOpen' }
  /** A Tab brought the focus to the button. */
  | { type: 'tabbedOn' }
  /** A Tab took the focus off it. */
  | { type: 'tabbedOff' }
  /** Enter or Space was pressed on it. */
  | { type: 'keyed' }
  /** Escape was pressed on it. */
  | { type: 'escaped' };
/** The About button and its tooltip as the page shows them; boxes in window px. */
export type SeenAbout = {
  button: boolean;
  open: boolean;
  paragraphs: string[];
  /** The bold letters of the paragraphs, in order. */
  bold: string;
  /** Whether the button is described by the tooltip (aria-describedby). */
  described: boolean;
  box: Box | null;
  buttonBox: Box | null;
  window: { width: number; height: number };
  /** Vertical scroll of the page, in px (0 at the top). */
  scrollY?: number;
};

export const AWAY: AboutWatch = { status: 'away' };
const CLOSED: AboutWatch = { status: 'closed' };
const HOVERING: AboutWatch = { status: 'hovering' };
const BY_CLICK: AboutWatch = { status: 'open', by: 'click' };
const BY_HOVER: AboutWatch = { status: 'open', by: 'hover' };
const BY_KEY: AboutWatch = { status: 'open', by: 'key' };

/** What the open tooltip says, and the letters it makes bold. */
export const ABOUT_TEXT: readonly string[] = [
  'Coding Riddles Using/Manipulating Basic Structures',
  'A new algorithm puzzle every day. Tweak the input and aim for the best score.',
];
export const ABOUT_BOLD = 'CRUMBS';
/** How far the tooltip may be out of place (px), and max vertical gap below a scrolled-off button (sideOffset 10px + tolerance). */
const SLACK = 1;
const MAX_SCROLLED_GAP = 24;

/** The watch after a press on the button. */
function pressedAbout(state: Exclude<AboutWatch, { status: 'away' }>): AboutWatch {
  switch (state.status) {
    case 'closed':
    case 'hovering':
      return BY_CLICK;
    case 'open':
      return state.by === 'hover' ? BY_CLICK : CLOSED;
    default:
      return state satisfies never;
  }
}

export function aboutTransition(state: AboutWatch, event: AboutEvent): AboutWatch {
  if (event.type === 'arrived') return state.status === 'closed' ? state : CLOSED;
  if (event.type === 'left') return state.status === 'away' ? state : AWAY;
  if (state.status === 'away') return state;
  switch (event.type) {
    case 'pressed':
      if (event.on === 'about') return pressedAbout(state);
      return state.status === 'closed' ? state : CLOSED;
    case 'rested':
      return state.status === 'closed' ? HOVERING : state;
    case 'seenOpen':
      return state.status === 'hovering' ? BY_HOVER : state;
    case 'tabbedOn':
      return state.status === 'closed' ? BY_KEY : state;
    case 'tabbedOff':
    case 'escaped':
      return state.status === 'open' ? CLOSED : state;
    case 'keyed':
      return state.status === 'open' ? CLOSED : state.status === 'closed' ? BY_KEY : state;
    default:
      return event satisfies never;
  }
}

/** Text as read aloud: trimmed, with runs of white space as one space. */
const plain = (text: string): string => text.trim().replace(/\s+/g, ' ');
const boxWords = (box: Box): string => `${Math.round(box.left)},${Math.round(box.top)} to ${Math.round(box.right)},${Math.round(box.bottom)}`;

/** Null when the open tooltip says what it must, where it must; else the difference. */
function openDifference(seen: SeenAbout): string | null {
  const paragraphs = seen.paragraphs.map(plain);
  if (JSON.stringify(paragraphs) !== JSON.stringify(ABOUT_TEXT)) return `the About tooltip says ${JSON.stringify(paragraphs)}, not ${JSON.stringify(ABOUT_TEXT)}`;
  if (seen.bold !== ABOUT_BOLD) return `the About tooltip's bold letters spell ${JSON.stringify(seen.bold)}, not "${ABOUT_BOLD}"`;
  if (!seen.described) return 'the About button is not described by its tooltip (aria-describedby)';
  const { box, buttonBox } = seen;
  if (box === null) return 'the About tooltip is open but has no box';
  if (buttonBox !== null && box.top < buttonBox.bottom - SLACK) return `the About tooltip (${boxWords(box)}) is not below its button (${boxWords(buttonBox)})`;
  const { width, height } = seen.window;
  const scrollY = seen.scrollY ?? 0;
  // On a scrolled phone page the tooltip stays anchored below its scrolled-off button: check document top then, window elsewhere.
  const buttonAbove = scrollY > SLACK && buttonBox !== null && buttonBox.top < -SLACK;
  if (buttonAbove && box.top - buttonBox.bottom > MAX_SCROLLED_GAP) {
    return `the About tooltip (${boxWords(box)}) detached from its scrolled button (${boxWords(buttonBox)})`;
  }
  const topOut = buttonAbove ? box.top + scrollY < -SLACK : box.top < -SLACK;
  if (box.left < -SLACK || topOut || box.right > width + SLACK || box.bottom > height + SLACK) {
    return `the About tooltip (${boxWords(box)}) is not inside the ${width}x${height} window`;
  }
  return null;
}

/** Null when the page shows what the watch says, else the first difference in words. */
export function aboutDifference(watch: AboutWatch, seen: SeenAbout | null): string | null {
  if (watch.status === 'away') return null;
  if (seen === null || !seen.button) return 'there is no About button';
  switch (watch.status) {
    case 'closed':
      return seen.open ? 'the About tooltip is shown, but it was closed' : null;
    case 'hovering':
      return seen.open ? openDifference(seen) : 'the About tooltip did not open with the pointer resting on its button';
    case 'open':
      return seen.open ? openDifference(seen) : `the About tooltip opened by a ${watch.by} is not shown`;
    default:
      return watch satisfies never;
  }
}
