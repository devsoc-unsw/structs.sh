// The Speed menu with all eleven speeds (3a.5), as a pure reducer for
// playExtractor.ts; 3a.3's runGuards.ts knows only 1× and 5×. The watch is
// closed, opening (the menu was clicked, its list not seen open yet) or open,
// each with the speed chosen; a new arrival is 1× again. A click on the menu
// opens or closes it, and a speed is chosen only from the open list.
// choiceDifference compares the watch with the menu. Unit tested in Node.

/** The Speed list as the page must show it, written out by hand. */
export const SPEEDS: readonly string[] = ['0.25×', '0.5×', '0.75×', '1×', '1.25×', '1.5×', '1.75×', '2×', '3×', '4×', '5×'];
export const NORMAL = '1×';

export type ChoiceWatch = { status: 'closed'; speed: string } | { status: 'opening'; speed: string } | { status: 'open'; speed: string };
export type ChoiceEvent =
  /** A new game on the page: speeds are not kept over a load. */
  | { type: 'arrived' }
  | { type: 'clickedMenu' }
  /** A speed in the open list was clicked. */
  | { type: 'chose'; speed: string }
  | { type: 'seenOpen' };
/** The Speed menu as the page shows it: what it says, whether its list is open, and the options listed. */
export type SeenChoice = { label: string; open: boolean; options: string[] };

export const CLOSED: ChoiceWatch = { status: 'closed', speed: NORMAL };

export function choiceTransition(state: ChoiceWatch, event: ChoiceEvent): ChoiceWatch {
  switch (event.type) {
    case 'arrived':
      return state.status === 'closed' && state.speed === NORMAL ? state : CLOSED;
    case 'clickedMenu':
      if (state.status === 'closed') return { status: 'opening', speed: state.speed };
      return state.status === 'open' ? { status: 'closed', speed: state.speed } : state;
    case 'chose':
      return state.status === 'open' ? { status: 'closed', speed: event.speed } : state;
    case 'seenOpen':
      return state.status === 'opening' ? { status: 'open', speed: state.speed } : state;
    default:
      return event satisfies never;
  }
}

/** Null when the Speed menu shows what the watch says, else the difference in words. */
export function choiceDifference(watch: ChoiceWatch, seen: SeenChoice | null): string | null {
  if (seen === null) return 'there is no Speed menu';
  if (seen.label !== watch.speed) return `the speed is ${JSON.stringify(seen.label)}, not ${JSON.stringify(watch.speed)}`;
  if (watch.status === 'closed') return seen.open ? 'the Speed list is open' : null;
  if (!seen.open) return watch.status === 'open' ? 'the Speed list closed by itself' : 'the Speed list did not open';
  const listed = JSON.stringify(seen.options);
  return listed === JSON.stringify(SPEEDS) ? null : `the Speed list holds ${listed}, not ${JSON.stringify(SPEEDS)}`;
}
