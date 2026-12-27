// What a key does on the header of /crumbs and on Share (3a.7d), pure, for
// headerKeyReader.ts, from the focus, the stops and About's watch of the
// state before alone. A Tab onto About opens its tooltip and a Tab off closes
// it. Enter or Space on Go back leaves, Enter on the home link leaves (Space
// there does nothing), Enter or Space on About opens or closes it, on the
// theme toggle switches the theme and on Share shares. Escape closes an open
// About and does nothing elsewhere there; Left and Right do nothing on any of
// the five. Unit tested in Node.
import type { AboutEvent, AboutWatch } from './aboutWatch.ts';
import { focusTransition, type FocusWatch, type Stop } from './focusWatch.ts';
import { KEYS } from './keyEvents.ts';
import type { Way } from './leaveWatch.ts';

export type HeaderKeyEffect = { toggled: boolean; about: AboutEvent | null; leave: Way | null; share: boolean; words: string[] };

/** The stops of the header and Share, where the keys of this step matter. */
export type HeaderStop = 'goBack' | 'home' | 'about' | 'theme' | 'share';
export const HEADER_STOPS: readonly HeaderStop[] = ['goBack', 'home', 'about', 'theme', 'share'];
const isHeaderStop = (stop: Stop): stop is HeaderStop => HEADER_STOPS.some((known) => known === stop);

const NOTHING: HeaderKeyEffect = { toggled: false, about: null, leave: null, share: false, words: [] };
const only = (...words: string[]): HeaderKeyEffect => ({ ...NOTHING, words });
const isOpen = (about: AboutWatch): boolean => about.status === 'open';

/** A Tab: onto About opens it, off it closes it; any other Tab is no matter of the header. */
function tab(focus: FocusWatch, stops: readonly Stop[], about: AboutWatch): HeaderKeyEffect | null {
  const was = focus.status === 'on' ? focus.stop : null;
  const after = focusTransition(focus, { type: 'tabbed', stops });
  const now = after.status === 'on' ? after.stop : null;
  if (was === now) return null;
  if (now === 'about') return { ...NOTHING, about: { type: 'tabbedOn' }, words: ['about:tabOn'] };
  if (was === 'about') return { ...NOTHING, about: { type: 'tabbedOff' }, words: isOpen(about) ? ['about:tabOff'] : [] };
  return null;
}

/** Enter or Space (`key`) on a stop of the header or Share. */
function pressed(stop: HeaderStop, key: 'enter' | 'space', about: AboutWatch): HeaderKeyEffect {
  switch (stop) {
    case 'goBack':
      return { ...NOTHING, leave: 'goBack', words: [`key:goBack:${key}`] };
    case 'home':
      return key === 'enter' ? { ...NOTHING, leave: 'home', words: ['key:home:enter'] } : only('dead:home:space');
    case 'about':
      return { ...NOTHING, about: { type: 'keyed' }, words: [`key:about:${key}`, isOpen(about) ? 'about:closes' : 'about:opens'] };
    case 'theme':
      return { ...NOTHING, toggled: true, words: [`key:theme:${key}`] };
    case 'share':
      return { ...NOTHING, share: true, words: [`key:share:${key}`] };
    default:
      return stop satisfies never;
  }
}

/** What pressing `code` does, by the focus, the stops, and About's watch of the state before; null when it is no matter of the header or Share. */
export function headerKeyEffectOf(code: number, focus: FocusWatch, stops: readonly Stop[], about: AboutWatch): HeaderKeyEffect | null {
  if (code === KEYS.tab) return focus.status === 'away' ? null : tab(focus, stops, about);
  if (focus.status !== 'on' || !isHeaderStop(focus.stop)) return null;
  const { stop } = focus;
  switch (code) {
    case KEYS.enter:
      return pressed(stop, 'enter', about);
    case KEYS.space:
      return pressed(stop, 'space', about);
    case KEYS.escape:
      return stop === 'about' && isOpen(about) ? { ...NOTHING, about: { type: 'escaped' }, words: ['about:escape'] } : only(`dead:${stop}:escape`);
    case KEYS.left:
    case KEYS.right:
      return only(`dead:${stop}:arrow`);
    default:
      return null;
  }
}
