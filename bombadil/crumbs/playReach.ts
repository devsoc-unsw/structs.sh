// Where the playback generator (playActions.ts) must scroll before it uses the
// toolbar on a phone (3a.8c). The slider's thumb moves while a run plays, so
// a click on the toolbar is not kept while scrolling as reachActions.ts keeps
// one on a slot: the page is scrolled first, and the act then chooses its
// place from what it sees. Pure; it registers no extractor.
import type { Act } from './playPlan.ts';
import type { PlayModel } from './playReader.ts';
import type { ButtonName } from './playbackWatch.ts';
import { onScreen } from './reach.ts';
import type { ToolbarSpots } from './playPage.ts';
import type { Box } from './swapChecks.ts';

/** What is known of the page when an act is about to be done. */
export type PartView = Pick<PlayModel, 'phone' | 'spots' | 'scroll' | 'playback' | 'choice'>;

const middle = (box: Box | undefined): number | null => (box === undefined ? null : (box.top + box.bottom) / 2);

/** Where in the window the part lies that an act uses next; null when it uses none now. */
function partOf(act: Act, { spots, playback, choice }: PartView): number | null {
  const paused = playback.status === 'paused' || playback.status === 'complete';
  const button = (name: ButtonName): number | null => middle(spots.buttons[name]?.box);
  switch (act.type) {
    case 'button':
      return button(act.name);
    case 'rail':
    case 'drag':
      return spots.rail?.y ?? null;
    case 'menu':
    case 'choose':
      return choice.status === 'open' ? null : middle(spots.menu?.box);
    case 'hold':
      return act.playing && paused ? button('play') : null;
    case 'untilEnd':
      return paused ? button(act.by) : null;
    case 'gameSkip':
    case 'run':
    case 'swap':
    case 'away':
    case 'nextCrumb':
    case 'move':
    case 'end':
    case 'then':
      return null;
    default:
      return act satisfies never;
  }
}

/** The place in the page to scroll to before the act, or null when its part is on screen or it uses none; always null in a wider window, where a part off screen is a fault. */
export function scrollFirst(act: Act, view: PartView): number | null {
  const y = view.phone ? partOf(act, view) : null;
  return y === null || onScreen(y, view.scroll) ? null : y + view.scroll.y;
}

/** Whether all five buttons, the slider's rail and, with its list closed, the Speed menu can be clicked. */
export const toolbarUsable = ({ buttons, rail, menu }: ToolbarSpots, listOpen: boolean): boolean =>
  Object.values(buttons).every((spot) => spot.clickable) && rail?.clickable === true && (listOpen || (menu?.target ?? null) !== null);

/** Whether, on a phone, the toolbar's buttons and slider lie below the window when the page is at its top. */
export function toolbarBelow({ phone, spots, scroll }: PartView): boolean {
  const places = [middle(spots.buttons.play?.box), spots.rail?.y ?? null];
  return phone && places.every((y) => y !== null && y + scroll.y >= scroll.height);
}
