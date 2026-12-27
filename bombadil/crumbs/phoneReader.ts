// What the running reader (runReader.ts) reads of /crumbs that only a phone
// shows (3a.8a): where the page is scrolled to and whether it moved after a
// wheel turn on its gutter (scrollWatch.ts), whether the client brought the
// drawings and the playback toolbar into view on Run (reach.ts,
// runnerDifference), and the score strip above the slots (stripChecks.ts).
// A ScrollUp or ScrollDown whose origin was not on a drawing of the state
// before is a wheel turn on the gutter; it counts only when the page had
// room to go that way. What became of a run's own scroll is runScroll.ts's.
// The desktop specs turn the wheel on a drawing only, so they read as
// before. A new document or path arrives. Its state lives in the reader's
// closure. It registers no extractor.
import type { Action, State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, type Check } from '../debugger/configProgress.ts';
import { clickedBox } from './crumbsClicks.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { drawingBoxes, gutterPoint, pageScroll, runnerBox } from './reachPage.ts';
import { runnerDifference, type PageScroll } from './reach.ts';
import type { SeenRun } from './runChecks.ts';
import type { Controls } from './runEvents.ts';
import { NO_RUN, runScrollTransition, runToShow, type RunScroll } from './runScroll.ts';
import type { RunWatch } from './runWatch.ts';
import { scrollTransition, STILL, type ScrollWatch, type Way } from './scrollWatch.ts';
import { STRIP_WIDTH, stripDifference, stripUnlike } from './stripChecks.ts';
import { readStrip, stepCardComparison } from './stripPage.ts';
import type { Box } from './swapChecks.ts';

/** What the phone adds to the run model. */
export type PhoneModel = {
  /** Whether the window is as narrow as a phone's (stripChecks.ts, STRIP_WIDTH). */
  phone: boolean;
  scroll: PageScroll;
  /** Names the last wheel turn on the gutter that had room; null before one. pageScrolls is about it. */
  scrollAsk: string | null;
  /** A wheel turn was sent and the page has not moved that way yet. */
  scrollStuck: boolean;
  /** While a run runs and no wheel turn came since its Run: which run; else null. runShown is about it. */
  runScroll: string | null;
  /** Why the drawings and the playback toolbar are not in view, or null. */
  runnerDifference: string | null;
  /** Why the score strip is wrong, or null (stripChecks.ts). */
  stripDifference: string | null;
  /** Why the strip says something else than the cards it repeats in this state, or null (stripChecks.ts). */
  stripUnlike: string | null;
  /** Where the generator turns the wheel to scroll the page: the left gutter, off every drawing. */
  wheelFrom: { x: number; y: number };
};

/** What the running reader knows this state. */
export type PhoneFacts = {
  watch: RunWatch;
  seen: SeenRun | null;
  /** The move the strip is checked for (runReader.ts). */
  move: string | null;
  /** While running: which run; else null. */
  run: string | null;
  /** The game's controls in the state before. */
  before: Controls;
  /** The part of the playback toolbar the action clicked, by name (runReader.ts, ToolbarHooks); null when none. */
  toolbar: string | null;
};

/** What the reader adds: the model, and since when the generator should wait for the page to stop moving and for the strip (null when not). */
export type PhoneRead = { model: PhoneModel; scrollSince: number | null; stripSince: number | null };

/** Places closer than this, in px, are the same; and the least room that counts. */
const SAME_PX = 0.5;
const MARKS: Record<string, string> = { '⭐': 'goal', '✗': 'missed', '': 'none' };

/** The way and origin of a wheel turn, or null when the action was none. */
function wheelOf(action: Action | null): { way: Way; origin: { x: number; y: number } } | null {
  if (action === null || typeof action !== 'object') return null;
  if ('ScrollUp' in action) return { way: 'up', origin: action.ScrollUp.origin };
  if ('ScrollDown' in action) return { way: 'down', origin: action.ScrollDown.origin };
  return null;
}

const inBox = (p: { x: number; y: number }, box: Box): boolean => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;
const hit = (action: Action | null, box: Box | null): boolean => box !== null && clickedBox(action, [box]) !== null;

/** The words of the playback toolbar's parts; its buttons are `toolbar`. */
const TOOLBAR_WORDS: Readonly<Record<string, string>> = { slide: 'slider', menu: 'speed', option: 'speed' };

/** The control a click of this state landed on in the state before, by its word; null when it was no click. */
function controlOf(action: Action | null, { before, toolbar }: PhoneFacts): string | null {
  if (toolbar !== null) return TOOLBAR_WORDS[toolbar] ?? 'toolbar';
  if (action === null || typeof action !== 'object' || !('Click' in action)) return null;
  if (clickedBox(action, before.slots.map((slot) => slot.box)) !== null) return 'slot';
  if (hit(action, before.run?.box ?? null)) return 'run';
  if (hit(action, before.skip?.box ?? null)) return 'skip';
  if (hit(action, before.speed) || hit(action, before.fastest)) return 'speed';
  if (hit(action, before.share)) return 'share';
  return 'leave';
}

/** A reader of what a phone shows beyond the desktop, for createRunReader. */
export function createPhoneReader(): (state: State, facts: PhoneFacts, did: string[]) => PhoneRead {
  let watch: ScrollWatch = STILL;
  let started: { doc: number; path: string } | null = null;
  let previous: { scroll: PageScroll; drawings: Box[] } | null = null;
  let wheels = 0;
  let wheeledSinceClick = false;
  let runScroll: RunScroll = NO_RUN;
  let stripCheck: Check = NO_CHECK;
  let markWritten: string | null = null;
  let comparisonWritten: string | null = null;
  let scrollSince: number | null = null;

  return (state, facts, did) => {
    const now = Date.now();
    const doc = state.document;
    const win = state.window;
    const path = win.location.pathname;
    const scroll = pageScroll(win);
    const action = state.lastAction;

    const docStart = win.performance.timeOrigin;
    if (started === null || started.doc !== docStart || started.path !== path) {
      const control = started?.path === CRUMBS_PATH && wheeledSinceClick ? controlOf(action, facts) : null;
      if (control === 'leave') did.push('reached:leave');
      watch = scrollTransition(watch, { type: 'arrived', y: scroll.y });
      started = { doc: docStart, path };
      previous = null;
      wheeledSinceClick = false;
    }
    const wheel = previous === null ? null : wheelOf(action);
    if (wheel !== null && previous !== null && !previous.drawings.some((box) => inBox(wheel.origin, box))) {
      const room = wheel.way === 'down' ? previous.scroll.max - previous.scroll.y > SAME_PX : previous.scroll.y > SAME_PX;
      watch = scrollTransition(watch, { type: 'wheeled', way: wheel.way, room });
      if (room) {
        wheels += 1;
        wheeledSinceClick = true;
        runScroll = runScrollTransition(runScroll, { type: 'wheeled' });
      }
    }
    const asked = watch;
    watch = scrollTransition(watch, { type: 'seen', y: scroll.y, now });
    if (asked.status === 'asked' && watch.status === 'moving') did.push(`scroll:${asked.way}`, ...(facts.run === null ? [] : ['scroll:running']));

    if (previous !== null && wheel === null) {
      const control = controlOf(action, facts);
      if (control !== null && wheeledSinceClick && control !== 'leave') did.push(`reached:${control}`);
      if (control !== null) wheeledSinceClick = false;
    }
    const runner = runnerDifference(runnerBox(doc), scroll);
    const ran = runScrollTransition(runScroll, { type: 'running', run: facts.run, from: previous?.scroll.y ?? scroll.y });
    runScroll = runScrollTransition(ran, { type: 'seen', y: scroll.y, shown: runner === null && watch.status === 'still' });
    if (runScroll !== ran) did.push('runShown:scrolled');
    const waits = watch.status !== 'still' || (runToShow(runScroll) !== null && runner !== null);
    scrollSince = waits ? scrollSince ?? now : null;

    const strip = readStrip(doc, win);
    const stepCard = stepCardComparison(doc);
    const stripWrong = stripDifference(facts.watch, facts.seen, strip, win.innerWidth, stepCard);
    stripCheck = checkTransition(stripCheck, checkEvent(facts.move, stripWrong !== null, now));
    if (stripWrong === null && strip !== null && facts.move !== null) {
      if (markWritten !== facts.move) did.push(`strip:${MARKS[strip.mark] ?? 'none'}`, ...(facts.watch.status === 'over' ? ['strip:over'] : []));
      if (comparisonWritten !== facts.move && strip.comparison !== null) {
        did.push('strip:comparison');
        comparisonWritten = facts.move;
      }
      markWritten = facts.move;
    }
    previous = { scroll, drawings: drawingBoxes(doc) };
    return {
      model: {
        phone: win.innerWidth <= STRIP_WIDTH,
        scroll,
        scrollAsk: wheels === 0 ? null : `${Math.round(docStart)}:${wheels}`,
        scrollStuck: watch.status === 'asked',
        runScroll: runToShow(runScroll),
        runnerDifference: runner,
        stripDifference: stripWrong,
        stripUnlike: stripUnlike(facts.watch, facts.seen, strip, stepCard),
        wheelFrom: gutterPoint(doc, win),
      },
      scrollSince,
      stripSince: stripCheck.status === 'open' ? stripCheck.since : null,
    };
  };
}
