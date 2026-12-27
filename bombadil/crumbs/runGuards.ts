// What the running spec (3a.3) checks beside the game itself, as pure
// reducers for runReader.ts: the Speed menu, which the generator needs for
// a run that ends by itself, and whether /crumbs was left because the player
// asked. Without them a dead menu, or a button that throws the player off the
// page, would only make the generator do something else. Unit tested in Node.

export const NORMAL_SPEED = '1×';
export const FASTEST = '5×';

export type SpeedWatch =
  /** At 1×, the list closed. */
  | { status: 'normal' }
  /** The menu was clicked, its list not seen open yet. */
  | { status: 'opening' }
  | { status: 'open' }
  /** 5× was chosen; it stays until the page is left or loaded again. */
  | { status: 'fast' };
export type SpeedEvent =
  /** A new game on the page: speeds are not kept. */
  | { type: 'arrived' }
  | { type: 'clickedMenu' }
  | { type: 'clickedFastest' }
  | { type: 'seenOpen' };
export const NORMAL: SpeedWatch = { status: 'normal' };

export function speedTransition(state: SpeedWatch, event: SpeedEvent): SpeedWatch {
  switch (event.type) {
    case 'arrived':
      return state.status === 'normal' ? state : NORMAL;
    case 'clickedMenu':
      if (state.status === 'normal') return { status: 'opening' };
      return state.status === 'open' ? NORMAL : state;
    case 'clickedFastest':
      return state.status === 'open' ? { status: 'fast' } : state;
    case 'seenOpen':
      return state.status === 'opening' ? { status: 'open' } : state;
    default:
      return event satisfies never;
  }
}

/** The Speed menu as the page shows it: what it says, whether its list is open, and whether 5× can be clicked there. */
export type SeenSpeed = { label: string; open: boolean; fastest: boolean };

/** Null when the Speed menu shows what the watch says, else the difference in words. */
export function speedDifference(watch: SpeedWatch, seen: SeenSpeed | null): string | null {
  if (seen === null) return 'there is no Speed menu';
  const label = watch.status === 'fast' ? FASTEST : NORMAL_SPEED;
  if (seen.label !== label) return `the speed is ${JSON.stringify(seen.label)}, not ${JSON.stringify(label)}`;
  switch (watch.status) {
    case 'normal':
    case 'fast':
      return seen.open ? 'the Speed list is open' : null;
    case 'opening':
      return 'the Speed list did not open';
    case 'open':
      if (!seen.open) return 'the Speed list closed by itself';
      return seen.fastest ? null : `${FASTEST} cannot be clicked in the Speed list`;
    default:
      return watch satisfies never;
  }
}

/** Whether the player asked to leave /crumbs since they last came or clicked in the game. */
export type ExitWatch = { status: 'staying' } | { status: 'asked' };
export const STAYING: ExitWatch = { status: 'staying' };

/** The last action, as far as leaving goes: a click on a control of the game, a way out, or neither. */
export type ExitAction = { type: 'game'; control: string } | { type: 'wayOut' } | { type: 'other' };

/** A click in the game takes back an earlier way out; anything else but a way out changes nothing. */
export function exitTransition(state: ExitWatch, action: ExitAction): ExitWatch {
  switch (action.type) {
    case 'game':
      return state.status === 'staying' ? state : STAYING;
    case 'wayOut':
      return state.status === 'asked' ? state : { status: 'asked' };
    case 'other':
      return state;
    default:
      return action satisfies never;
  }
}

/** Why leaving /crumbs now is wrong, or null when the player asked to. */
export function thrownOffBy(state: ExitWatch, action: ExitAction): string | null {
  if (state.status === 'asked') return null;
  return action.type === 'game' ? `clicking ${action.control} left /crumbs` : '/crumbs was left though nobody asked';
}
