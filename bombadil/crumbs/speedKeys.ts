// The Speed menu by keys (3a.7b), as a pure reducer for toolKeyExtractor.ts.
// The menu is closed or open, with the speed chosen (1× on arrival); open, one
// speed is lit (focused, with its ring). Enter, Space, Up or Down open it with
// the chosen speed lit, Home with the first, End with the last; in the open
// list Up and Down go round the ends, PageUp and PageDown ten back or on,
// stopping at the ends; Enter or Space chooses the lit speed, Escape or Tab
// keep the speed. A digit chooses (closed) or lights (open) the next speed
// after the one there, round the end, whose label starts with it.
// speedKeyDifference compares the watch with the menu. Unit tested in Node.
import { NORMAL, SPEEDS } from './speedChoice.ts';

export type SpeedKeys = { status: 'closed'; speed: string } | { status: 'open'; speed: string; lit: string };
export type SpeedKeyEvent =
  | { type: 'arrived' }
  | { type: 'opened'; at: 'chosen' | 'first' | 'last' }
  | { type: 'moved'; by: 'up' | 'down' | 'pageUp' | 'pageDown' | 'first' | 'last' }
  | { type: 'typed'; digit: string }
  /** Enter or Space in the open list. */
  | { type: 'chose' }
  /** Escape or Tab in the open list. */
  | { type: 'dropped' };

export const SPEED_CLOSED: SpeedKeys = { status: 'closed', speed: NORMAL };

/** How far PageUp and PageDown go. */
const PAGE = 10;
const LAST = SPEEDS.length - 1;

/** The speed `by` lights from `lit`, and whether it went round an end. */
export function litBy(lit: string, by: Extract<SpeedKeyEvent, { type: 'moved' }>['by']): { speed: string; wrapped: boolean } {
  const at = SPEEDS.indexOf(lit);
  const to = (index: number, wrapped = false) => ({ speed: SPEEDS[index], wrapped });
  switch (by) {
    case 'up':
      return at <= 0 ? to(LAST, true) : to(at - 1);
    case 'down':
      return at >= LAST ? to(0, true) : to(at + 1);
    case 'pageUp':
      return to(Math.max(0, at - PAGE));
    case 'pageDown':
      return to(Math.min(LAST, at + PAGE));
    case 'first':
      return to(0);
    case 'last':
      return to(LAST);
    default:
      return by satisfies never;
  }
}

/** The next speed after `from`, round the end, whose label starts with `digit`; `from` itself when only it does, null when none does. */
export function typedFrom(from: string, digit: string): string | null {
  const at = SPEEDS.indexOf(from);
  for (let i = 1; i <= SPEEDS.length; i++) {
    const speed = SPEEDS[(at + i) % SPEEDS.length];
    if (speed.startsWith(digit)) return speed;
  }
  return null;
}

export function speedKeyTransition(state: SpeedKeys, event: SpeedKeyEvent): SpeedKeys {
  switch (event.type) {
    case 'arrived':
      return state.status === 'closed' && state.speed === NORMAL ? state : SPEED_CLOSED;
    case 'opened': {
      if (state.status === 'open') return state;
      const lit = event.at === 'chosen' ? state.speed : event.at === 'first' ? SPEEDS[0] : SPEEDS[LAST];
      return { status: 'open', speed: state.speed, lit };
    }
    case 'moved': {
      if (state.status === 'closed') return state;
      const lit = litBy(state.lit, event.by).speed;
      return lit === state.lit ? state : { ...state, lit };
    }
    case 'typed': {
      const from = state.status === 'open' ? state.lit : state.speed;
      const to = typedFrom(from, event.digit);
      if (to === null || to === from) return state;
      return state.status === 'open' ? { ...state, lit: to } : { status: 'closed', speed: to };
    }
    case 'chose':
      return state.status === 'open' ? { status: 'closed', speed: state.lit } : state;
    case 'dropped':
      return state.status === 'open' ? { status: 'closed', speed: state.speed } : state;
    default:
      return event satisfies never;
  }
}

/** The menu as the page shows it. lit: the focused option (null: none has the focus); ring: whether it shows its focus ring; chosen: the options marked selected. */
export type SeenSpeedKeys = { label: string; open: boolean; options: string[]; lit: string | null; ring: boolean; chosen: string[] };

/** Null when the menu shows what the watch says, else the difference in words. */
export function speedKeyDifference(watch: SpeedKeys, seen: SeenSpeedKeys | null): string | null {
  if (seen === null) return 'there is no Speed menu';
  if (seen.label !== watch.speed) return `the speed is ${JSON.stringify(seen.label)}, not ${JSON.stringify(watch.speed)}`;
  if (watch.status === 'closed') return seen.open ? 'the Speed list is open' : null;
  if (!seen.open) return 'the Speed list is closed';
  const listed = JSON.stringify(seen.options);
  if (listed !== JSON.stringify(SPEEDS)) return `the Speed list holds ${listed}, not ${JSON.stringify(SPEEDS)}`;
  if (seen.lit !== watch.lit) return `${watch.lit} should be lit, but ${seen.lit === null ? 'no speed' : seen.lit} is`;
  if (!seen.ring) return `the lit ${watch.lit} shows no focus ring`;
  const chosen = JSON.stringify(seen.chosen);
  return chosen === JSON.stringify([watch.speed]) ? null : `the list marks ${chosen} as chosen, not ${JSON.stringify([watch.speed])}`;
}
