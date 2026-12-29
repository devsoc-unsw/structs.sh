// Where the keyboard's focus must be on /crumbs (3a.7a), as a pure reducer
// for keyExtractor.ts. The page's Tab stops come in a fixed order (stopsOf):
// the header, the free slots while ready, the drawings, the playback toolbar
// (one stop), the slider with a run on the stages, Speed, Run or Skip, Share
// once over, and the "Keyboard controls" summary. The watch is away (off
// /crumbs), nowhere (nothing focused: the next Tab goes to the first stop
// after `from`), wrapped (a Tab went past the last stop: nothing is focused,
// or Go back already) or on a stop. A Tab goes to the next stop there is now;
// a click, Run (to Skip) and an arrow swap (with the number) send it; a
// focused Skip that goes away as its try ends hands the focus to Run, or to
// Share once over (B57); any other focused stop that goes away leaves nothing
// focused. A stop a key brought focus to must show its ring. focusDifference
// compares the watch with the page; tabAcrossEnd is for a Tab in the state a
// run ended by itself, which may have come before, during or after the end.
// Unit tested in Node.

export type Stop = 'goBack' | 'home' | 'about' | 'theme' | `slot:${number}` | `drawing:${number}` | 'toolbar' | 'slider' | 'speed' | 'run' | 'skip' | 'share' | 'help';

/** The facts the stops follow from. free: the free slots' indices, in order; drawings: how many; loaded: a run is on the stages. */
export type StopFacts = { game: 'ready' | 'running' | 'over'; free: readonly number[]; drawings: number; loaded: boolean };

/** The Tab stops of the page now, in order. */
export function stopsOf(facts: StopFacts): Stop[] {
  const { game, free, drawings, loaded } = facts;
  return [
    'goBack', 'home', 'about', 'theme',
    ...(game === 'ready' ? free.map((i): Stop => `slot:${i}`) : []),
    ...Array.from({ length: drawings }, (_, i): Stop => `drawing:${i}`),
    'toolbar',
    ...(loaded ? ['slider' as const] : []),
    'speed',
    game === 'ready' ? 'run' : game === 'running' ? 'skip' : 'share',
    'help',
  ];
}

export type FocusWatch =
  | { status: 'away' }
  /** Nothing is focused; the next Tab goes to the first stop after `from` (null: to the first of all). */
  | { status: 'nowhere'; from: Stop | null }
  /** Past the last stop: nothing is focused, or the first stop already. */
  | { status: 'wrapped' }
  /** byKey: a key brought it there, so its ring must show. */
  | { status: 'on'; stop: Stop; byKey: boolean };

export type FocusEvent =
  | { type: 'arrived' }
  | { type: 'left' }
  /** Tab was pressed; the stops as they were then. */
  | { type: 'tabbed'; stops: readonly Stop[] }
  /** A stop was clicked. */
  | { type: 'clicked'; stop: Stop }
  /** Focus moved with a swapped number, or to Skip by Run. */
  | { type: 'sent'; stop: Stop; byKey: boolean }
  /** The stops now: a focused Skip that is gone hands the focus to Run or Share; any other leaves nothing focused. */
  | { type: 'stops'; stops: readonly Stop[] }
  /** What the page shows focused now. */
  | { type: 'seen'; stop: Stop | null };

export const AWAY: FocusWatch = { status: 'away' };
const ARRIVED: FocusWatch = { status: 'nowhere', from: null };
const WRAPPED: FocusWatch = { status: 'wrapped' };

/** Each kind of stop's place in the fixed order, also of those not there now. */
const GROUPS = ['goBack', 'home', 'about', 'theme', 'slot', 'drawing', 'toolbar', 'slider', 'speed', 'run', 'skip', 'share', 'help'];

/** A stop's place in the fixed order: its kind, then its index (slots and drawings). */
function rankOf(stop: Stop): [number, number] {
  const [kind, index] = stop.split(':');
  return [GROUPS.indexOf(kind), index === undefined ? 0 : Number(index)];
}

/** Whether stop `a` comes after stop `b` in the fixed order. */
export function comesAfter(a: Stop, b: Stop): boolean {
  const [ga, ia] = rankOf(a);
  const [gb, ib] = rankOf(b);
  return ga !== gb ? ga > gb : ia > ib;
}

/** The first of `stops` after `place` (null: the first of all), or null when none is. */
export function firstAfter(stops: readonly Stop[], place: Stop | null): Stop | null {
  return stops.find((stop) => place === null || comesAfter(stop, place)) ?? null;
}

/** Where the focus goes when its stop is gone from `stops`: from Skip to Run, else Share; otherwise nowhere. */
function gone(state: { status: 'on'; stop: Stop; byKey: boolean }, stops: readonly Stop[]): FocusWatch {
  const heir = state.stop !== 'skip' ? undefined : stops.find((stop) => stop === 'run') ?? stops.find((stop) => stop === 'share');
  return heir === undefined ? { status: 'nowhere', from: state.stop } : { status: 'on', stop: heir, byKey: state.byKey };
}

/** A Tab with these stops. */
function tabbed(state: Exclude<FocusWatch, { status: 'away' }>, stops: readonly Stop[]): FocusWatch {
  if (stops.length === 0) return state;
  switch (state.status) {
    case 'wrapped':
      return { status: 'on', stop: stops[0], byKey: true };
    case 'nowhere':
    case 'on': {
      const next = firstAfter(stops, state.status === 'on' ? state.stop : state.from);
      return next === null ? WRAPPED : { status: 'on', stop: next, byKey: true };
    }
    default:
      return state satisfies never;
  }
}

/** Focus on `stop`; the same object when it is there already. */
const onStop = (state: FocusWatch, stop: Stop, byKey: boolean): FocusWatch =>
  state.status === 'on' && state.stop === stop && state.byKey === byKey ? state : { status: 'on', stop, byKey };

export function focusTransition(state: FocusWatch, event: FocusEvent): FocusWatch {
  if (event.type === 'arrived') return state.status === 'nowhere' && state.from === null ? state : ARRIVED;
  if (state.status === 'away') return state;
  switch (event.type) {
    case 'left':
      return AWAY;
    case 'tabbed':
      return tabbed(state, event.stops);
    case 'clicked':
      return onStop(state, event.stop, false);
    case 'sent':
      return onStop(state, event.stop, event.byKey);
    case 'stops':
      return state.status === 'on' && !event.stops.includes(state.stop) ? gone(state, event.stops) : state;
    case 'seen':
      return state.status === 'wrapped' && event.stop === 'goBack' ? { status: 'on', stop: 'goBack', byKey: true } : state;
    default:
      return event satisfies never;
  }
}

/** What the page shows: the focused stop, 'other' for anything else focused (with its label), null for nothing; whether its ring shows. */
export type SeenFocus = { stop: Stop | 'other' | null; label: string; ring: boolean };

/** The focus the page shows, in words. */
const shown = (seen: SeenFocus): string =>
  seen.stop === null ? 'nothing is focused' : seen.stop === 'other' ? `"${seen.label}" (no stop) is focused` : `${seen.stop} is focused`;

/** How the page's focus differs from the watch, in words; null when it matches. */
export function focusDifference(watch: FocusWatch, seen: SeenFocus): string | null {
  switch (watch.status) {
    case 'away':
      return null;
    case 'nowhere':
      return seen.stop === null ? null : `Nothing should be focused, but ${shown(seen)}`;
    case 'wrapped':
      return seen.stop === null || seen.stop === 'goBack' ? null : `Nothing or goBack should be focused after the last stop, but ${shown(seen)}`;
    case 'on':
      if (seen.stop !== watch.stop) return `${watch.stop} should be focused, but ${shown(seen)}`;
      return watch.byKey && !seen.ring ? `${watch.stop} is focused by a key but shows no focus ring` : null;
    default:
      return watch satisfies never;
  }
}

/** Whether the page has the focus on the stop the watch says, so a key pressed now lands there. */
export const isFocusSeen = (watch: FocusWatch, seen: SeenFocus['stop']): boolean => watch.status === 'on' && watch.stop === seen;

/**
 * A Tab in the state a run ended by itself. It went round the stops `before`
 * the end, or those `now`, or those between, for a moment only: the page
 * disables Skip first, then enables Run and the slots (or shows Share).
 * Nothing says which, so the one the page's focus is on is right, its ring
 * (which may come a moment later) aside, and the first when it is on none.
 */
export function tabAcrossEnd(state: FocusWatch, before: readonly Stop[], now: readonly Stop[], seen: SeenFocus): FocusWatch {
  const tabAmong = (stops: readonly Stop[]): FocusWatch => {
    const events: FocusEvent[] = [{ type: 'stops', stops }, { type: 'tabbed', stops }, { type: 'stops', stops: now }];
    return events.reduce(focusTransition, state);
  };
  const first = tabAmong(before);
  const between = before.filter((stop) => now.includes(stop));
  return [first, tabAmong(between), tabAmong(now)].find((watch) => focusDifference(watch, { ...seen, ring: true }) === null) ?? first;
}
