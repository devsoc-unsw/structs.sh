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
// resets on reload, as the page's does. Locked and at rest, it also lists
// the parts of the drawing outside the svg (B50).
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { textSelectedIn } from '../shared/textSelection.ts';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from './configProgress.ts';
import { drawingSubject } from './drawingExtractor.ts';
import { readTrees, type DrawnGraph } from './drawingGraph.ts';
import { readDrawnGraph } from './drawingPage.ts';
import { clickLabel, CUSTOM_ACTIONS, customActionOf } from './editorExtractor.ts';
import { homeOf, observeHome, REST_MS, type Home, type HomeSample, type NamedNode } from './viewHome.ts';
import { controlsDifference, lockButton, percentLabel, readView, unseenParts, VIEW_LABELS, viewSvg, type ReadView } from './viewPage.ts';
import {
  identicalBox, MAX_SCALE, MIN_SCALE, NO_VIEW, viewDifference, viewTransition,
  type Box, type Point, type SeenView, type ViewEvent, type ViewWatch,
} from './viewWatch.ts';

type Rect = { left: number; top: number; right: number; bottom: number };

export type ViewModel = {
  watch: ViewWatch;
  seen: SeenView | null;
  /** The view locking must reach: the whole drawing, or null while the drawing is not at rest. */
  home: Home | null;
  /** The drawing's subject and the view's version; null while there is no view. */
  subject: string | null;
  difference: string | null;
  /** Parts of the drawing outside the svg while locked, at rest, matching and above 25%; else empty. */
  cutOff: string[];
  /** What differs between the lock icon, the button's label and the cursor, or null. */
  controls: string | null;
  viewport: { width: number; height: number };
  svg: Rect | null;
  lock: ClickTarget | null;
  /** Uncovered points on the drawing where a drag or wheel event can start. */
  dragStarts: Point[];
  /** Whether a drag has selected text in the drawing. */
  selected: boolean;
  /** The view check still open, or a pan not yet at rest: the generator only waits. */
  waitFor: 'view' | null;
  /** How long the view took to match, when an open check was met in this state. */
  matchedAfter: number | null;
  /** What this state's action did, and what became of the check, for the trace. */
  did: string[];
};

/** The generator waits for the check at most this long; the property gives up sooner. */
const MAX_WAIT_MS = 6000;
/** Drag starts keep this far from the svg's edges. */
const MARGIN = 12;
const MAX_DRAG_STARTS = 12;
const GRID = 5;
/** A pointer's label is drawn this far below its node. */
const LABEL_BELOW = 90;
/** Places closer than this are the same, as in drawingGraph.ts, so a settled drawing's names are never left out. */
const NEAR = 2;
/** Whether a drag at this scale shows if a pan minds the scale: nearer 100% it moves almost as far either way. */
export const isFarZoom = (scale: number): boolean => scale >= 140 || scale <= 50;

/** After a pan: when it began, and the box last seen and since when. */
type Settling = { status: 'idle' } | { status: 'panning'; began: number; box: Box | null; since: number };
/** The state before: the pane's size, and where a pointer could land: the svg, and the lock button and percent label over or below it. */
type Places = { pane: ReadView['pane']; svg: Rect; covered: Rect[] };

let watch: ViewWatch = NO_VIEW;
let homeSample: HomeSample = { status: 'moving' };
let version = 0;
let check: Check = NO_CHECK;
let settling: Settling = { status: 'idle' };
let lastDrawn: string | null = null;
let before: Places | null = null;

const rectOf = (el: Element): Rect => {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};
const inside = (rect: Rect, p: Point, slack: number): boolean =>
  p.x >= rect.left - slack && p.x <= rect.right + slack && p.y >= rect.top - slack && p.y <= rect.bottom + slack;
/** Whether a pointer at p lands on the svg, not on the button or label. */
const onSvg = (places: Places, p: Point): boolean => inside(places.svg, p, 1) && !places.covered.some((rect) => inside(rect, p, 0));

/** Each node's place and the names of the labels drawn under it. */
function namedNodes(graph: DrawnGraph): NamedNode[] {
  const under = (node: Point, label: Point): boolean => Math.abs(label.x - node.x) <= NEAR && Math.abs(label.y - node.y - LABEL_BELOW) <= NEAR;
  return graph.nodes.map(({ x, y }) => ({
    x,
    y,
    names: graph.labels.filter((label) => under({ x, y }, label)).flatMap((label) => label.names),
  }));
}

/** Moves the watch on; true when it changed. */
function apply(event: ViewEvent): boolean {
  const next = viewTransition(watch, event);
  const changed = next !== watch;
  watch = next;
  return changed;
}

/** The events the last action makes, with words for the trace. */
function actionEvents(action: Action | null, places: Places, home: Home | null): { events: ViewEvent[]; words: string[] } {
  const label = clickLabel(action);
  if (label === VIEW_LABELS.locked || label === VIEW_LABELS.unlocked) {
    if (watch.status === 'locked') {
      return { events: [{ type: 'unlocked', home }], words: ['unlocked'] };
    }
    const afterPan = watch.status === 'panning' || (watch.status === 'unlocked' && watch.panned);
    return { events: [{ type: 'locked' }], words: afterPan ? ['locked', 'lockedAfterPan'] : ['locked'] };
  }
  if (customActionOf(action)?.name === CUSTOM_ACTIONS.scrollSideways) {
    return { events: [], words: ['wheelSideways'] };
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
    const event: ViewEvent = { type: 'panned', by: { x: to.x - from.x, y: to.y - from.y }, pane: places.pane };
    return { events: [event], words: far ? ['panned', 'pannedZoomed'] : ['panned'] };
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

/** Up to 12 points of a grid over the svg, 12px in, excluding overlays. */
function dragStartsOf(doc: Document, svg: SVGSVGElement, rect: Rect): Point[] {
  const points: Point[] = [];
  const step = (from: number, to: number, i: number) => from + MARGIN + ((to - from - 2 * MARGIN) * i) / (GRID - 1);
  for (let row = 0; row < GRID; row += 1) {
    for (let col = 0; col < GRID; col += 1) {
      const p = { x: Math.round(step(rect.left, rect.right, col)), y: Math.round(step(rect.top, rect.bottom, row)) };
      if (svg.contains(doc.elementFromPoint(p.x, p.y))) points.push(p);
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
  const home = view && readTrees(graph).status === 'settled' ? homeOf(namedNodes(graph), view.pane) : null;
  const drawn = drawingSubject();
  homeSample = observeHome(drawn === lastDrawn ? homeSample : { status: 'moving' }, home, now);
  const stableHome = homeSample.status === 'stable' ? homeSample.home : null;
  const did: string[] = [];
  const bump = (changed: boolean) => {
    if (changed) version += 1;
  };
  bump(apply(view ? { type: 'seen' } : { type: 'gone' }));
  // During a glide the last frame may still show the previous step's centre.
  // Use the settled nodes for the target, never the observed viewBox.
  if (watch.status === 'unlocking' && stableHome) apply({ type: 'unlocked', home: stableHome });
  if (view && before) {
    const { pane } = before;
    if (view.pane.width !== pane.width || view.pane.height !== pane.height) {
      bump(apply({ type: 'resized', pane: view.pane }));
      did.push(watch.status === 'locked' ? 'resizeLocked' : 'resizeUnlocked');
    }
    const { events, words } = actionEvents(state.lastAction, before, stableHome);
    did.push(...words);
    for (const event of events) bump(apply(event));
    if (watch.status === 'unlocked' && words.some((word) => word === 'zoomIn' || word === 'zoomOut')) {
      if (watch.scale === MAX_SCALE) did.push('zoomMax');
      if (watch.scale === MIN_SCALE) did.push('zoomMin');
    }
  }
  if (drawn !== lastDrawn) {
    if (watch.status === 'unlocked' || watch.status === 'panning') did.push('steppedUnlocked');
    bump(apply({ type: 'stepped' }));
    lastDrawn = drawn;
  }
  const difference = view && viewDifference(watch, view, home);
  if (watch.status === 'panning' && settling.status === 'idle') settling = { status: 'panning', began: now, box: null, since: now };
  if (settling.status === 'panning' && view) {
    if (!identicalBox(settling.box, view.box)) settling = { ...settling, box: view.box, since: now };
    else if (difference === null && now - settling.since >= REST_MS) apply({ type: 'rested', box: view.box });
  }
  if (watch.status !== 'panning') settling = { status: 'idle' };
  const subject = view ? `${drawn}:${version}` : null;
  const open = check;
  check = checkTransition(check, checkEvent(subject, difference !== null, now));
  const words = checkWords('view', open, check);
  did.push(...words);
  const matchedAfter = open.status === 'open' && words.includes('viewSettled') ? now - open.since : null;
  // Below 25% a drawing may be too big to fit, which the client allows.
  const atHome = watch.status === 'locked' && difference === null && stableHome !== null && stableHome.scale > MIN_SCALE;
  const cutOff = svg && atHome ? unseenParts(svg) : [];
  const svgRect = svg && rectOf(svg);
  const button = svg && lockButton(svg);
  const label = svg && percentLabel(svg);
  before = view && svgRect ? { pane: view.pane, svg: svgRect, covered: [button, label].flatMap((el) => (el ? [rectOf(el)] : [])) } : null;
  const checkOpen = check.status === 'open' && now - check.since < MAX_WAIT_MS;
  const panOpen = settling.status === 'panning' && now - settling.began < MAX_WAIT_MS;
  return {
    watch,
    seen: view && { box: view.box, percent: view.percent, locked: view.locked },
    home,
    subject,
    difference,
    cutOff,
    controls: view && controlsDifference(view),
    viewport: { width: state.window.innerWidth, height: state.window.innerHeight },
    svg: svgRect,
    lock: button ? clickTarget(doc, state.window, button) : null,
    dragStarts: svg && svgRect ? dragStartsOf(doc, svg, svgRect) : [],
    selected: svg !== null && textSelectedIn(state.window, svg),
    waitFor: checkOpen || panOpen ? 'view' : null,
    matchedAfter,
    did,
  };
}

/** The view model, what the page shows against it, and the check still open. Registered after drawingCell, whose subject it reads. */
export const viewCell = extract((state): ViewModel => nextModel(state));
