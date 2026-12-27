// Which button of the playback toolbar is its Tab stop, and whether its name
// shows (3a.7b), as a pure reducer for toolKeyExtractor.ts. The toolbar is one
// Tab stop: one button has tabindex 0, `start` on arrival. Left and Right move
// to the button beside, round the ends, Home and End to the first and the
// last; the button moved to stays the stop when the focus leaves, so a later
// Tab lands on it. A button but Play shows its name in a tooltip when a key
// brings the focus to it; Escape, and Enter or Space with a run on the stages,
// hide it until the focus moves to another button or comes back. toolFocusDifference compares the
// watch with the page. Unit tested in Node.
import type { FocusWatch } from './focusWatch.ts';
import { BUTTONS, NAMES, type ButtonName } from './playbackWatch.ts';

export type ToolFocus =
  /** The focus is elsewhere; a Tab onto the toolbar lands on `stop`. */
  | { status: 'outside'; stop: ButtonName }
  /** `stop` has the focus; named: its tooltip shows its name (never for Play). */
  | { status: 'inside'; stop: ButtonName; named: boolean };

export type ToolFocusEvent =
  /** A new page: outside, `start`. */
  | { type: 'arrived' }
  /** Tab brought the focus onto the toolbar. */
  | { type: 'entered' }
  | { type: 'left' }
  | { type: 'moved'; way: 'left' | 'right' | 'home' | 'end' }
  /** Escape, or Enter or Space on a button that is on. */
  | { type: 'pressed' };

export const OUTSIDE: ToolFocus = { status: 'outside', stop: 'start' };

/** Whether a button shows its name when a key brings the focus to it: all but Play. */
const namedOn = (stop: ButtonName): boolean => stop !== 'play';

/** The button a move goes to from `stop`, round the ends. */
export function movedTo(stop: ButtonName, way: 'left' | 'right' | 'home' | 'end'): ButtonName {
  const at = BUTTONS.indexOf(stop);
  const last = BUTTONS.length - 1;
  switch (way) {
    case 'left':
      return BUTTONS[at === 0 ? last : at - 1];
    case 'right':
      return BUTTONS[at === last ? 0 : at + 1];
    case 'home':
      return BUTTONS[0];
    case 'end':
      return BUTTONS[last];
    default:
      return way satisfies never;
  }
}

export function toolFocusTransition(state: ToolFocus, event: ToolFocusEvent): ToolFocus {
  switch (event.type) {
    case 'arrived':
      return state.status === 'outside' && state.stop === OUTSIDE.stop ? state : OUTSIDE;
    case 'entered':
      return state.status === 'inside' ? state : { status: 'inside', stop: state.stop, named: namedOn(state.stop) };
    case 'left':
      return state.status === 'outside' ? state : { status: 'outside', stop: state.stop };
    case 'moved': {
      if (state.status === 'outside') return state;
      const stop = movedTo(state.stop, event.way);
      return stop === state.stop ? state : { status: 'inside', stop, named: namedOn(stop) };
    }
    case 'pressed':
      return state.status === 'outside' || !state.named ? state : { ...state, named: false };
    default:
      return event satisfies never;
  }
}

/** What the page shows: the buttons that are Tab stops, the one focused, the toolbar's tooltips shown. */
export type SeenTools = { stops: ButtonName[]; focused: ButtonName | null; names: string[] };

/** In words, how the page differs; null when it matches. */
export function toolFocusDifference(watch: ToolFocus, seen: SeenTools | null): string | null {
  if (seen === null) return 'there is no playback toolbar';
  if (seen.stops.length !== 1 || seen.stops[0] !== watch.stop) return `the toolbar's Tab stop should be ${watch.stop}, but it is ${JSON.stringify(seen.stops)}`;
  const focused = watch.status === 'inside' ? watch.stop : null;
  if (seen.focused !== focused) return `${focused ?? 'no toolbar button'} should be focused, but ${seen.focused ?? 'no toolbar button'} is`;
  const names = watch.status === 'inside' && watch.named ? [NAMES[watch.stop]] : [];
  return JSON.stringify(seen.names) === JSON.stringify(names) ? null : `the toolbar should show the tooltips ${JSON.stringify(names)}, but it shows ${JSON.stringify(seen.names)}`;
}

/** The watch after the focus watch moved: entered when it is now on 'toolbar', left when it no longer is. */
export function followFocus(state: ToolFocus, focus: FocusWatch): ToolFocus {
  const on = focus.status === 'on' && focus.stop === 'toolbar';
  return toolFocusTransition(state, { type: on ? 'entered' : 'left' });
}
