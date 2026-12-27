// Helpers shared by the keyboard tests (3a.7a): run watch states and events
// written out as the contract gives them, focus watch states and events, the
// free slots of the crumbs used, and the Tab stops of quicksort's page written
// out by hand from the measured order (one drawing). A drawing's stop is named
// `drawing:<n>`; the contract leaves its number open, so stopsOf's drawings
// are checked by `shape`, and the hand lists here simply use drawing:0.
import { START_OF } from './crumbsTestKit.mjs';

// The run watch (runWatch.ts) -------------------------------------------------------
export const AWAY_RUN = { status: 'away' };
export const LOADING_RUN = { status: 'loading' };
export const free = (reply, values, announced = '') => ({ status: 'free', reply, values, announced });
export const picked = (reply, values, slot, announced = '') => ({ status: 'picked', reply, values, announced, slot });
export const ready = (board, tries = [], stages = 'before') => ({ status: 'ready', board, tries, stages });
export const running = (board, tries = [], begun = false) => ({ status: 'running', board, tries, begun });
export const over = (board, tries) => ({ status: 'over', board, tries });
export const solved = (score, goal) => ({ kind: 'solved', score, goal });
export const moved = (direction) => ({ type: 'moved', direction });
export const CLEARED = { type: 'cleared' };
export const RAN = { type: 'ran' };
export const SKIPPED = { type: 'skipped' };
export const clickedValue = (value) => ({ type: 'clicked', value });
export const said = (a, b) => `Swapped ${a} and ${b}`;
export const swapped = (values, i, j) => values.map((v, k) => (k === i ? values[j] : k === j ? values[i] : v));

/** quicksort's values [8, 1, 6, 3, 2, 7, 4, 5]; slots 1, 4 and 6 locked. */
export const Q = START_OF.quicksort;
/** Quicksort's start makes 30 comparisons, short of the goal. */
export const T30 = solved(30, false);

/** The free slots of each crumb used here, by hand from LOCKED_OF's fixtures. */
export const FREE_OF = {
  quicksort: [0, 2, 3, 5, 7],
  avl: [1, 2, 3, 4, 6, 7],
  upset: [2, 3, 4, 6, 7, 8, 10, 13],
  'forced-order': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
};

// The focus watch (focusWatch.ts) -----------------------------------------------------
export const F_AWAY = { status: 'away' };
export const nowhere = (from) => ({ status: 'nowhere', from });
export const WRAPPED = { status: 'wrapped' };
export const on = (stop, byKey) => ({ status: 'on', stop, byKey });
export const ARRIVED = { type: 'arrived' };
export const LEFT = { type: 'left' };
export const tabbed = (stops) => ({ type: 'tabbed', stops });
export const clickedOn = (stop) => ({ type: 'clicked', stop });
export const sent = (stop, byKey) => ({ type: 'sent', stop, byKey });
export const stopsNow = (stops) => ({ type: 'stops', stops });
export const seenStop = (stop) => ({ type: 'seen', stop });

const HEADER = ['goBack', 'home', 'about', 'theme'];
/** Quicksort ready before any try: no slider, Run. 14 stops. */
export const READY_Q = [...HEADER, 'slot:0', 'slot:2', 'slot:3', 'slot:5', 'slot:7', 'drawing:0', 'toolbar', 'speed', 'run', 'help'];
/** Quicksort ready after a try with no swap since: the slider is back. */
export const AFTER_Q = [...HEADER, 'slot:0', 'slot:2', 'slot:3', 'slot:5', 'slot:7', 'drawing:0', 'toolbar', 'slider', 'speed', 'run', 'help'];
/** Quicksort running: no slots, Skip. */
export const RUNNING_Q = [...HEADER, 'drawing:0', 'toolbar', 'slider', 'speed', 'skip', 'help'];
/** Quicksort over: no slots, Share. */
export const OVER_Q = [...HEADER, 'drawing:0', 'toolbar', 'slider', 'speed', 'share', 'help'];

/** The stops with each drawing's name replaced by 'drawing', so a list can be compared without fixing their numbers. */
export const shape = (stops) => stops.map((stop) => (/^drawing:\d+$/.test(stop) ? 'drawing' : stop));

/** Letters and digits only, lower case: 'Go back' and 'goBack', 'Slot 3' and 'slot:3' read the same. */
const flat = (text) => String(text).toLowerCase().replace(/[^a-z0-9]/g, '');
/** Whether words name a stop, however they spell it. */
export const names = (words, stop) => flat(words).includes(flat(stop));

// Key effects (keyEvents.ts) ----------------------------------------------------------
export const CODE = { tab: 9, enter: 13, escape: 27, space: 32, left: 37, right: 39 };
/** What a key that does nothing comes to. */
export const NONE = { run: null, focus: null, help: false, words: [] };
/** An effect with its words sorted, so their order is not pinned. */
export const sortedWords = (effect) => (effect && Array.isArray(effect.words) ? { ...effect, words: [...effect.words].sort() } : effect);
