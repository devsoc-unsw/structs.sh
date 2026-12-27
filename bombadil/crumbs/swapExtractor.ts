// Bombadil extraction for swapping the numbers of today's crumb (3a.2). Each
// state it reads the page (swapPage.ts), turns what happened into events for
// the reducer (swapWatch.ts) and compares the page with it (swapChecks.ts). A
// document arriving on /crumbs is `arrived` and any other path `left`, as in
// loadExtractor.ts. The crumb is `shown` once the page shows slots and the
// answer cookie names a reply received since the document started. A click is
// on a slot when its point lies in that slot's box in the state before (slots
// do not move when values slide), and it clicked the value the watch has
// there. Module state resets on a reload, as the page's does; whether a slot
// was picked before a reload is kept in sessionStorage, for the trace only.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { answerNoteOf } from './crumbReplies.ts';
import { arrivalWord, clickedBox, storage } from './crumbsClicks.ts';
import { historyOf, type History } from './crumbsNav.ts';
import { crumbsTargets, CRUMBS_PATH, HOME_PATH, type CrumbsTargets } from './crumbsPage.ts';
import { slotsDifference, stagesDifference, triesDifference, valuesInPlace, type Box, type SeenPlay } from './swapChecks.ts';
import { readPlay, slotSpots } from './swapPage.ts';
import { AWAY, lockedSlots, swapTransition, type SwapEvent, type SwapWatch } from './swapWatch.ts';

/** The watch as the model carries it: a model is JSON, which has no read-only lists. */
type WatchCopy<W = SwapWatch> = W extends { values: readonly number[] } ? Omit<W, 'values'> & { values: number[] } : W;
const copyOf = (w: SwapWatch): WatchCopy => (w.status === 'free' || w.status === 'picked' ? { ...w, values: [...w.values] } : w);

export type SwapModel = History & {
  path: string;
  watch: WatchCopy;
  /** The game the page shows; null off /crumbs or with no slots. */
  seen: SeenPlay | null;
  /** This arrival on /crumbs (document and count); null while away. crumbShown is about it. */
  arrival: string | null;
  /** Changes with every click on a slot and every arrival; null while away. The match checks are about it. */
  click: string | null;
  /** Changes with every swap and every arrival; null while away. valuesSettle is about it. */
  swap: string | null;
  slotsDifference: string | null;
  stagesDifference: string | null;
  triesDifference: string | null;
  /** Every value sits in its slot (or there are no slots). */
  settled: boolean;
  /** Since when the values have not sat in their slots (Date.now()), or null. */
  unsettledSince: number | null;
  targets: CrumbsTargets;
  /** Where each slot can be clicked, locked ones too, by index; null when it cannot. */
  slots: (ClickTarget | null)[];
  /** On /crumbs, a free slot cannot be clicked, or neither Go back nor the home link can; on /, no landing link can. */
  blocked: boolean;
  /** The generator only waits: for the crumb, the page to match, or blocked controls. */
  waitFor: 'crumb' | 'page' | 'controls' | null;
  did: string[];
};

/** The generator waits for a check at most this long; the properties give up sooner. */
const MAX_WAIT_MS = 6000;
/** How far a value's centre may be from its slot's, in px, and still sit in it. */
const IN_PLACE_PX = 1.5;
/** Whether a slot was picked in the state before, kept across a reload. */
const PICKED_KEY = 'bombadil-crumbs-picked';

let watch: SwapWatch = AWAY;
let arrivals = 0;
let clicks = 0;
let swaps = 0;
let check: Check = NO_CHECK;
let arrivedAt: number | null = null;
let blockedAt: number | null = null;
let unsettledSince: number | null = null;
/** The slots' boxes in the state before, by index. */
let lastSlots: Box[] = [];

/** The click event on slot `slot` of the watch's game, and its word for the trace; null when the watch has no such slot. */
function slotClick(game: SwapWatch, slot: number): { event: SwapEvent; word: string } | null {
  if (game.status !== 'free' && game.status !== 'picked') return null;
  const value = game.values.at(slot);
  if (value === undefined) return null;
  const locked = lockedSlots(game.reply).includes(slot);
  const word = game.status === 'free' ? (locked ? 'locked' : 'pick')
    : locked ? 'lockedPicked' : game.slot === slot ? 'unpick' : 'swap';
  return { event: { type: 'clicked', value }, word };
}

/** The events of this state, in order, with words for the trace. */
function eventsOf(state: State, started: number, did: string[]): SwapEvent[] {
  const path = state.window.location.pathname;
  const action = state.lastAction;
  if (path !== CRUMBS_PATH) {
    if (watch.status === 'away') return [];
    did.push(watch.status === 'picked' ? 'leftPicked' : 'left');
    return [{ type: 'left' }];
  }
  const events: SwapEvent[] = [];
  if (watch.status === 'away') {
    did.push(arrivalWord(action, storage(state.window)?.getItem(PICKED_KEY) === 'yes'));
    events.push({ type: 'arrived' });
  } else {
    const slot = clickedBox(action, lastSlots);
    const clicked = slot === null ? null : slotClick(watch, slot);
    if (clicked !== null) {
      did.push(clicked.word);
      events.push(clicked.event);
    }
  }
  const note = answerNoteOf(state.document.cookie);
  const shown = readPlay(state.document, state.window) !== null && note !== null && note.receivedAt >= started;
  if (shown && (watch.status === 'loading' || events.some((event) => event.type === 'arrived'))) {
    did.push(`reply:${note.name}`);
    events.push({ type: 'shown', reply: note.name });
  }
  return events;
}

function nextModel(state: State): SwapModel {
  const now = Date.now();
  const doc = state.document;
  const win = state.window;
  const started = win.performance.timeOrigin;
  const path = win.location.pathname;
  const did: string[] = [];

  for (const event of eventsOf(state, started, did)) {
    const was = watch;
    watch = swapTransition(watch, event);
    if (event.type === 'arrived') {
      arrivals += 1;
      arrivedAt = now;
    }
    if (event.type === 'clicked') clicks += 1;
    if (was.status === 'picked' && watch.status === 'free' && watch.values !== was.values) swaps += 1;
  }
  storage(win)?.setItem(PICKED_KEY, watch.status === 'picked' ? 'yes' : 'no');

  const seen = readPlay(doc, win);
  const differences = {
    slotsDifference: slotsDifference(watch, seen),
    stagesDifference: stagesDifference(watch, seen),
    triesDifference: triesDifference(watch, seen),
  };
  const here = watch.status === 'away' ? null : `${Math.round(started)}:${arrivals}`;
  const click = here && `${here}:${clicks}`;
  const open = check;
  const differs = Object.values(differences).some((difference) => difference !== null);
  check = checkTransition(check, checkEvent(click, differs, now));
  did.push(...checkWords('page', open, check));

  const spots = slotSpots(doc, win);
  lastSlots = spots.map((spot) => spot.slot);
  const settled = spots.length === 0 || valuesInPlace(spots, IN_PLACE_PX);
  unsettledSince = settled ? null : unsettledSince ?? now;

  const targets = crumbsTargets(doc, win);
  const game = watch.status === 'free' || watch.status === 'picked' ? watch : null;
  const locked = game ? lockedSlots(game.reply) : [];
  const deadSlot = game !== null && game.values.some((_, i) => !locked.includes(i) && spots.at(i)?.clickable !== true);
  const blocked = path === HOME_PATH ? targets.links.length === 0
    : path === CRUMBS_PATH && game !== null && (deadSlot || (targets.goBack === null && targets.home === null));
  blockedAt = blocked ? blockedAt ?? now : null;

  const waiting = (since: number | null) => since !== null && now - since < MAX_WAIT_MS;
  const waitFor = watch.status === 'loading' && waiting(arrivedAt) ? 'crumb'
    : check.status === 'open' && waiting(check.since) ? 'page'
      : waiting(blockedAt) ? 'controls'
        : null;
  return {
    path,
    watch: copyOf(watch),
    seen,
    arrival: here,
    click,
    swap: here && `${here}:${swaps}`,
    ...differences,
    settled,
    unsettledSince,
    targets,
    slots: spots.map((spot) => spot.target),
    blocked,
    ...historyOf(state),
    waitFor,
    did,
  };
}

/** The swap watch, what /crumbs shows against it, and what the generator may do. */
export const swapCell = extract((state): SwapModel => nextModel(state));
