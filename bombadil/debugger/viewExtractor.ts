// Bombadil extraction for the drawing's view (2c.5). Each state it reads the
// view (viewPage.ts), turns the last action into events for the view's
// reducer (viewWatch.ts), and compares the page with it. A click on the lock
// button, a wheel event or zoomBy over the svg, and a drag that starts on
// the svg are judged by the places of the state before. Every event that
// changes the view raises a version, so one time-limited check
// (configProgress.ts) is about one drawing subject and one version: the
// generator can leave the view alone until it has really been compared.
// After a pan it waits until the view has kept still for 300ms. Registered
// after drawingCell, whose subject it reads (drawingSubject). Module state
// resets on reload, as the page's does.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { textSelectedIn } from '../shared/textSelection.ts';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from './configProgress.ts';
import { drawingSubject } from './drawingExtractor.ts';
import { readTrees } from './drawingGraph.ts';
import { readDrawnGraph } from './drawingPage.ts';
import { clickLabel, CUSTOM_ACTIONS, customActionOf } from './editorExtractor.ts';
import { controlsDifference, lockButton, percentLabel, readView, VIEW_LABELS, viewSvg } from './viewPage.ts';
import {
  centredBox, MAX_SCALE, MIN_SCALE, NO_VIEW, viewDifference, viewTransition,
  type Box, type Point, type SeenView, type ViewEvent, type ViewWatch,
} from './viewWatch.ts';

type Rect = { left: number; top: number; right: number; bottom: number };

export type ViewModel = {
  watch: ViewWatch;
  seen: SeenView | null;
  /** The view locking must reach: the drawing's centre, or null while the drawing is not at rest. */
  home: Box | null;
  /** The drawing's subject and the view's version; null while there is no view. */
  subject: string | null;
  difference: string | null;
  /** What differs between the lock icon, the button's label and the cursor, or null. */
  controls: string | null;
  svg: Rect | null;
  lock: ClickTarget | null;
  /** Points a drag or a wheel event can start on: the svg itself or a node. */
  dragStarts: Point[];
  /** Some of the drawing's labels are selected, as a drag may leave them: the generator drops that first (B62). */
  selected: boolean;
  /** Locked, and nothing could have started a glide for 1.5s: a step, a lock, the drawing or the view moving (B46). */
  still: boolean;
  /** The view check still open, or a pan not yet at rest: the generator only waits. */
  waitFor: 'view' | null;
  /** How long the view took to match, when an open check was met in this state. */
  matchedAfter: number | null;
  /** What this state's action did, and what became of the check, for the trace. */
  did: string[];
};

/** The generator waits for the check at most this long; the property gives up sooner. */
const MAX_WAIT_MS = 6000;
/** A pan is at rest once the view has matched and kept still this long. */
const REST_MS = 300;
/** A glide runs 1.25s, also when it goes nowhere: unlocking waits a little longer (B46). */
const GLIDE_MS = 1500;
/** Drag starts keep this far from the svg's edges. */
const MARGIN = 12;
const MAX_DRAG_STARTS = 12;
const GRID = 5;
/** Whether a drag at this scale shows if a pan minds the scale: nearer 100% it moves almost as far either way. */
export const isFarZoom = (scale: number): boolean => scale >= 140 || scale <= 50;

/** After a pan: when it began, and the box last seen and since when. */
type Settling = { status: 'idle' } | { status: 'panning'; began: number; box: Box | null; since: number };
/** Where a pointer could land in the state before: the svg, and the lock button and percent label over or below it. */
type Places = { svg: Rect; covered: Rect[] };

let watch: ViewWatch = NO_VIEW;
let version = 0;
let check: Check = NO_CHECK;
let settling: Settling = { status: 'idle' };
let lastDrawn: string | null = null;
let before: Places | null = null;
let seenBefore: Box | null = null;
let homeBefore: Box | null = null;
/** When something last could have started a glide. */
let stirredAt = 0;

const rectOf = (el: Element): Rect => {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};
const inside = (rect: Rect, p: Point, slack: number): boolean =>
  p.x >= rect.left - slack && p.x <= rect.right + slack && p.y >= rect.top - slack && p.y <= rect.bottom + slack;
/** Whether a pointer at p lands on the svg, not on the button or label. */
const onSvg = (places: Places, p: Point): boolean => inside(places.svg, p, 1) && !places.covered.some((rect) => inside(rect, p, 0));

const sameBox = (a: Box | null, b: Box): boolean => a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** Moves the watch on; true when it changed. */
function apply(event: ViewEvent): boolean {
  const next = viewTransition(watch, event);
  const changed = next !== watch;
  watch = next;
  return changed;
}

/** The events the last action makes, with words for the trace. */
function actionEvents(action: Action | null, places: Places, home: Box | null): { events: ViewEvent[]; words: string[] } {
  const label = clickLabel(action);
  if (label === VIEW_LABELS.locked || label === VIEW_LABELS.unlocked) {
    if (watch.status === 'locked') {
      const box = watch.home === 'drawing' && home !== null ? home : seenBefore;
      return box ? { events: [{ type: 'unlocked', box }], words: ['unlocked'] } : { events: [], words: [] };
    }
    const afterPan = watch.status !== 'absent' && watch.home === 'shifted';
    return { events: [{ type: 'locked' }], words: afterPan ? ['locked', 'lockedAfterPan'] : ['locked'] };
  }
  const notches = notchesOf(action, places);
  if (notches !== 0) {
    if (watch.status === 'locked') return { events: [], words: ['wheelLocked'] };
    return { events: [{ type: 'zoomed', notches }], words: [notches > 0 ? 'zoomIn' : 'zoomOut'] };
  }
  if (action && typeof action === 'object' && 'MouseDrag' in action && onSvg(places, action.MouseDrag.from)) {
    const { from, to } = action.MouseDrag;
    if (watch.status === 'locked') return { events: [], words: ['dragLocked'] };
    const far = watch.status === 'unlocked' && isFarZoom(watch.scale);
    return { events: [{ type: 'panned', by: { x: to.x - from.x, y: to.y - from.y } }], words: far ? ['panned', 'pannedZoomed'] : ['panned'] };
  }
  return { events: [], words: [] };
}

/** Wheel notches over the svg the last action made: > 0 in, < 0 out. */
function notchesOf(action: Action | null, places: Places): number {
  if (!action || typeof action !== 'object') return 0;
  if ('ScrollUp' in action) return onSvg(places, action.ScrollUp.origin) ? 1 : 0;
  if ('ScrollDown' in action) return onSvg(places, action.ScrollDown.origin) ? -1 : 0;
  const custom = customActionOf(action);
  return custom?.name === CUSTOM_ACTIONS.zoomBy && typeof custom.args[0] === 'number' ? custom.args[0] : 0;
}

/** Up to 12 points of a grid over the svg, 12px in, where a pointer lands on the svg itself or a node (B45: not on an arrow or label). */
function dragStartsOf(doc: Document, svg: SVGSVGElement, rect: Rect): Point[] {
  const points: Point[] = [];
  const step = (from: number, to: number, i: number) => from + MARGIN + ((to - from - 2 * MARGIN) * i) / (GRID - 1);
  for (let row = 0; row < GRID; row += 1) {
    for (let col = 0; col < GRID; col += 1) {
      const p = { x: Math.round(step(rect.left, rect.right, col)), y: Math.round(step(rect.top, rect.bottom, row)) };
      const hit = doc.elementFromPoint(p.x, p.y);
      const g = hit?.closest('g');
      const onNode = g != null && svg.contains(g) && g.querySelector(':scope > circle') !== null;
      if (hit === svg || onNode) points.push(p);
    }
  }
  if (points.length <= MAX_DRAG_STARTS) return points;
  // Too many: every so many of them, so they still spread over the whole svg.
  return Array.from({ length: MAX_DRAG_STARTS }, (_, i) => points[Math.floor((i * points.length) / MAX_DRAG_STARTS)]);
}

function nextModel(state: State): ViewModel {
  const doc = state.document;
  const now = Date.now();
  const view = readView(doc);
  const svg = viewSvg(doc);
  const graph = readDrawnGraph(doc);
  const home = view && readTrees(graph).status === 'settled' ? centredBox(graph.nodes, view.pane) : null;
  const did: string[] = [];
  const bump = (changed: boolean) => {
    if (changed) version += 1;
  };
  const absent = watch.status === 'absent';
  bump(apply(view ? { type: 'seen' } : { type: 'gone' }));
  if (view && before) {
    const { events, words } = actionEvents(state.lastAction, before, home);
    did.push(...words);
    for (const event of events) bump(apply(event));
    if (watch.status === 'unlocked' && words.some((word) => word === 'zoomIn' || word === 'zoomOut')) {
      if (watch.scale === MAX_SCALE) did.push('zoomMax');
      if (watch.scale === MIN_SCALE) did.push('zoomMin');
    }
  }
  const drawn = drawingSubject();
  const moved = view === null || !sameBox(seenBefore, view.box) || (home === null ? homeBefore !== null : !sameBox(homeBefore, home));
  if (absent || moved || drawn !== lastDrawn || did.includes('locked')) stirredAt = now;
  if (drawn !== lastDrawn) {
    if (watch.status === 'unlocked' || watch.status === 'panning') did.push('steppedUnlocked');
    bump(apply({ type: 'stepped' }));
    lastDrawn = drawn;
  }
  const difference = view && viewDifference(watch, view, home);
  if (watch.status === 'panning' && settling.status === 'idle') settling = { status: 'panning', began: now, box: null, since: now };
  if (settling.status === 'panning' && view) {
    if (!sameBox(settling.box, view.box)) settling = { ...settling, box: view.box, since: now };
    else if (difference === null && now - settling.since >= REST_MS) apply({ type: 'rested', box: view.box });
  }
  if (watch.status !== 'panning') settling = { status: 'idle' };
  const subject = view ? `${drawn}:${version}` : null;
  const open = check;
  check = checkTransition(check, checkEvent(subject, difference !== null, now));
  const words = checkWords('view', open, check);
  did.push(...words);
  const matchedAfter = open.status === 'open' && words.includes('viewSettled') ? now - open.since : null;
  const svgRect = svg && rectOf(svg);
  const button = svg && lockButton(svg);
  const label = svg && percentLabel(svg);
  before = svgRect ? { svg: svgRect, covered: [button, label].flatMap((el) => (el ? [rectOf(el)] : [])) } : null;
  seenBefore = view?.box ?? null;
  homeBefore = home;
  const checkOpen = check.status === 'open' && now - check.since < MAX_WAIT_MS;
  const panOpen = settling.status === 'panning' && now - settling.began < MAX_WAIT_MS;
  return {
    watch,
    seen: view && { box: view.box, percent: view.percent, locked: view.locked },
    home,
    subject,
    difference,
    controls: view && controlsDifference(view),
    svg: svgRect,
    lock: button ? clickTarget(doc, state.window, button) : null,
    dragStarts: svg && svgRect ? dragStartsOf(doc, svg, svgRect) : [],
    selected: svg !== null && textSelectedIn(state.window, svg),
    still: watch.status === 'locked' && now - stirredAt >= GLIDE_MS,
    waitFor: checkOpen || panOpen ? 'view' : null,
    matchedAfter,
    did,
  };
}

/** The view model, what the page shows against it, and the check still open. Registered after drawingCell, whose subject it reads. */
export const viewCell = extract((state): ViewModel => nextModel(state));
