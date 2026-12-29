// Bombadil extraction for loading /crumbs (3a.1). Each state it reads the
// page (crumbsPage.ts), turns what happened into events for the reducer
// (loadWatch.ts) and compares the page with it. A document arriving on
// /crumbs (a load, a link, Back or Forward) is `arrived`, a click on Try
// again `retried`, and any other path `left` (`leftBody` when the answer
// had come but the page still showed loading: between its headers and its
// body). Answers come from the answer cookie the fixture API sets
// (crumbReplies.ts), not from resource timing: Chrome leaves a `no-store`
// answer out of it until its body is read, and the client has no need to read
// a failed one's. A document's answers are those received after it started.
// Module state resets on a reload, as the page's does, so the run-wide counts
// (asks, console errors) are kept by
// loadProperties.ts.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { clickLabel, fingerprintOf } from '../shared/actionOf.ts';
import { answerNoteOf, type AnswerNote } from './crumbReplies.ts';
import { historyOf, pathOf, type History } from './crumbsNav.ts';
import { crumbsTargets, CRUMBS_PATH, HOME_PATH, LABELS, readCrumbsPage, type CrumbsTargets } from './crumbsPage.ts';
import { AWAY, loadDifference, loadTransition, type LoadEvent, type LoadWatch, type SeenPage } from './loadWatch.ts';
import type { PageScroll } from './reach.ts';
import { drawingBoxes, gutterPoint, pageScroll } from './reachPage.ts';
import { STILL, scrollTransition, type ScrollWatch, type Way } from './scrollWatch.ts';
import { STRIP_WIDTH } from './stripChecks.ts';
import type { Box } from './swapChecks.ts';

/** A path a click on the header or a landing link must lead to, and its number in this document. */
type Heading = { to: string; subject: string; since: number };

export type LoadModel = History & {
  path: string;
  /** Unique per state, so run-wide counts add each state once. */
  stamp: string;
  watch: LoadWatch;
  seen: SeenPage;
  /** The document and the request the watch is about; null while away. */
  subject: string | null;
  difference: string | null;
  /** Requests asked for in this state (0 or 1). */
  asks: number;
  /** The server's note on its last answer (to any document), or null before the first. */
  answer: AnswerNote | null;
  /** The first line of each console error logged since the state before. */
  errors: string[];
  /** The path a click must lead to, not reached yet, and its subject. */
  heading: string | null;
  headingSubject: string | null;
  targets: CrumbsTargets;
  /** On /, no landing link to /crumbs can be clicked; on /crumbs, Go back or the home link cannot. */
  blocked: boolean;
  /** When the current request was made (Date.now()), while asking. */
  askedAt: number | null;
  /** Whether the window is as narrow as a phone's (3a.8d). */
  phone: boolean;
  scroll: PageScroll;
  scrollAsk: string | null;
  scrollStuck: boolean;
  wheelFrom: { x: number; y: number };
  arrival: string;
  /** The generator only waits: for an answer, the page to match, a path, scroll, or blocked controls. */
  waitFor: 'answer' | 'page' | 'path' | 'scroll' | 'controls' | null;
  did: string[];
};

/** The generator waits for a check at most this long; the properties give up sooner. */
const MAX_WAIT_MS = 6000;
const SAME_PX = 0.5;

let watch: LoadWatch = AWAY;
/** This document's answers, oldest first. */
let answers: string[] = [];
let lastSeq: number | null = null;
let check: Check = NO_CHECK;
let heading: Heading | null = null;
let headings = 0;
let states = 0;
let askedAt: number | null = null;
/** What the page showed in the state before. */
let seenBefore: SeenPage['kind'] = 'away';
/** Since when the controls are blocked. */
let blockedAt: number | null = null;
let scrollWatch: ScrollWatch = STILL;
let scrollStarted: { doc: number; path: string } | null = null;
let scrollPrev: { scroll: PageScroll; drawings: Box[] } | null = null;
let scrollWheels = 0;
let wheeledSinceClick = false;
let scrollSince: number | null = null;
let arrivals = 0;

function wheelOf(action: Action | null): { way: Way; origin: { x: number; y: number } } | null {
  if (action === null || typeof action !== 'object') return null;
  if ('ScrollUp' in action) return { way: 'up', origin: action.ScrollUp.origin };
  if ('ScrollDown' in action) return { way: 'down', origin: action.ScrollDown.origin };
  return null;
}

const inBox = (p: { x: number; y: number }, box: Box): boolean => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;

/** The path a click must lead to, or null when it was no header or landing link click. */
function clickHeading(action: Action | null): string | null {
  const label = clickLabel(action);
  if (label === LABELS.goBack || label === LABELS.home) return HOME_PATH;
  const href = fingerprintOf(action)?.href;
  return typeof href === 'string' && pathOf(href) === CRUMBS_PATH ? CRUMBS_PATH : null;
}

/** How a document arrived on /crumbs, for the trace. */
function arrivalWord(action: Action | null, fresh: boolean): string {
  if (action === 'Reload') return 'ask:reload';
  if (action === 'Back' || action === 'Forward') return `ask:${action.toLowerCase()}`;
  if (clickHeading(action) === CRUMBS_PATH) return 'ask:link';
  return fresh ? 'ask:load' : 'ask:other';
}

/** The first line of a console error's text, or its arguments as JSON. */
function errorText(args: readonly unknown[]): string {
  const [first] = args;
  return args.length === 1 && typeof first === 'string' ? first.split('\n')[0] : JSON.stringify(args);
}

/** Adds the answer cookie's answer to this document's, when it is new and was received after the document started. */
function noteAnswer(note: AnswerNote | null, started: number, did: string[]): void {
  if (note === null || note.seq === lastSeq) return;
  lastSeq = note.seq;
  if (note.receivedAt < started) return;
  answers = [...answers, note.name];
  did.push(`reply:${note.name}`);
}

function nextModel(state: State): LoadModel {
  const now = Date.now();
  const fresh = states === 0;
  const started = state.window.performance.timeOrigin;
  const stamp = `${Math.round(started)}:${states}`;
  states += 1;
  const path = state.window.location.pathname;
  const action = state.lastAction;
  const did: string[] = [];
  const before = answers.length;
  const note = answerNoteOf(state.document.cookie);
  noteAnswer(note, started, did);

  const events: LoadEvent[] = [];
  if (path !== CRUMBS_PATH) {
    if (watch.status === 'asking') did.push('leftAsking');
    else if (watch.status === 'answered') did.push(seenBefore === 'loading' ? 'leftBody' : 'left');
    events.push({ type: 'left' });
  } else if (watch.status === 'away') {
    did.push(arrivalWord(action, fresh));
    events.push({ type: 'arrived', answers: before });
  } else if (clickLabel(action) === LABELS.tryAgain) {
    events.push({ type: 'retried', answers: before });
  }
  events.push({ type: 'answers', answers });
  const was = watch;
  for (const event of events) watch = loadTransition(watch, event);
  const requestOf = (w: LoadWatch) => (w.status === 'away' ? w.requests : w.request);
  // A quick answer may already be in: the watch then goes from away straight to answered.
  const asked = requestOf(watch) !== requestOf(was);
  if (asked) askedAt = now;
  if (asked && events[0].type === 'retried') did.push('ask:tryAgain');
  if (action === 'Reload') did.push('reloaded');

  const seen = readCrumbsPage(state.document, state.window);
  seenBefore = seen.kind;
  const difference = loadDifference(watch, seen);
  const subject = watch.status === 'away' ? null : `${Math.round(started)}:${watch.request}`;
  const open = check;
  check = checkTransition(check, checkEvent(subject, difference !== null, now));
  did.push(...checkWords('page', open, check));

  const expected = clickHeading(action);
  if (expected !== null) {
    const clickWord = expected === CRUMBS_PATH ? 'link' : clickLabel(action) === LABELS.goBack ? 'goBack' : 'home';
    did.push(`click:${clickWord}`);
    if (wheeledSinceClick) did.push(`reached:${clickWord}`);
    wheeledSinceClick = false;
    headings += 1;
    heading = { to: expected, subject: `${Math.round(started)}:${headings}`, since: now };
  }
  if (heading !== null && heading.to === path) heading = null;

  const scroll = pageScroll(state.window);
  if (scrollStarted === null || scrollStarted.doc !== started || scrollStarted.path !== path) {
    arrivals += 1;
    scrollWatch = scrollTransition(scrollWatch, { type: 'arrived', y: scroll.y });
    scrollStarted = { doc: started, path };
    scrollPrev = null;
    wheeledSinceClick = false;
  }
  const wheel = scrollPrev === null ? null : wheelOf(action);
  if (wheel !== null && scrollPrev !== null && !scrollPrev.drawings.some((box) => inBox(wheel.origin, box))) {
    const room = wheel.way === 'down' ? scrollPrev.scroll.max - scrollPrev.scroll.y > SAME_PX : scrollPrev.scroll.y > SAME_PX;
    scrollWatch = scrollTransition(scrollWatch, { type: 'wheeled', way: wheel.way, room });
    if (room) {
      scrollWheels += 1;
      wheeledSinceClick = true;
    }
  } else if (action !== null && action !== 'Wait' && expected === null) {
    wheeledSinceClick = false;
  }
  const askedScroll = scrollWatch;
  scrollWatch = scrollTransition(scrollWatch, { type: 'seen', y: scroll.y, now });
  if (askedScroll.status === 'asked' && scrollWatch.status === 'moving') did.push(`scroll:${askedScroll.way}`);
  scrollSince = scrollWatch.status !== 'still' ? scrollSince ?? now : null;
  scrollPrev = { scroll, drawings: drawingBoxes(state.document) };

  const targets = crumbsTargets(state.document, state.window);
  const blocked = path === HOME_PATH ? targets.links.length === 0 : path === CRUMBS_PATH && (targets.goBack === null || targets.home === null);
  blockedAt = blocked ? blockedAt ?? now : null;

  const waiting = (since: number | null) => since !== null && now - since < MAX_WAIT_MS;
  const waitFor = watch.status === 'asking' && waiting(askedAt) ? 'answer'
    : check.status === 'open' && waiting(check.since) ? 'page'
      : heading !== null && waiting(heading.since) ? 'path'
        : waiting(scrollSince) ? 'scroll'
          : waiting(blockedAt) ? 'controls'
            : null;
  return {
    path,
    stamp,
    watch,
    seen,
    subject,
    difference,
    asks: asked ? 1 : 0,
    answer: note,
    errors: state.console.filter((entry) => entry.level === 'error').map((entry) => errorText(entry.args)),
    heading: heading?.to ?? null,
    headingSubject: heading?.subject ?? null,
    targets,
    blocked,
    ...historyOf(state),
    askedAt: watch.status === 'asking' ? askedAt : null,
    phone: state.window.innerWidth <= STRIP_WIDTH,
    scroll,
    scrollAsk: scrollWheels === 0 ? null : `${Math.round(started)}:${scrollWheels}`,
    scrollStuck: scrollWatch.status === 'asked',
    wheelFrom: gutterPoint(state.document, state.window),
    arrival: `${Math.round(started)}:${arrivals}`,
    waitFor,
    did,
  };
}

/** The load watch, what /crumbs shows against it, and what the generator may do. */
export const loadCell = extract((state): LoadModel => nextModel(state));
