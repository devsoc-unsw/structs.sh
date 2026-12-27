// Guided Bombadil actions for the view spec (2c.5): the drawing spec's own
// moves (drawingActions.ts), and now and then a move of the view. A view move
// is made only while a session with a few steps is open, nothing is on its
// way and the view has been compared (viewExtractor.ts, waitFor). Locked, it
// mostly unlocks, once the view is still (B46), and sometimes scrolls,
// zooms or drags, which must do nothing. Unlocked, it mostly zooms (one
// wheel event, or zoomBy of 3, 12 or 40 notches) and pans by dragging from
// the background or a node, never from an arrow or label (B45), and locks
// about one move in six, so steps are also shown while unlocked. Until a
// lock after a pan has come in the run, an unlocked view gets only view
// moves (B43). Kinds of moves not yet made in the run are favoured
// (`untried`). While the view is not yet compared it only waits. Labels a
// drag left selected are dropped before the next view move (B62).
import { actions, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator, Tree } from '@antithesishq/bombadil';
import { toClick } from './debuggerActions.ts';
import { configTargets } from './configTargets.ts';
import { sessionCell } from './debuggerExtractor.ts';
import { drawingActions } from './drawingActions.ts';
import { drawingCell } from './drawingExtractor.ts';
import { dropSelection } from '../shared/textSelection.ts';
import { isCompilerLoading } from './stepActions.ts';
import { zoomBy } from './viewCustom.ts';
import { isFarZoom, viewCell } from './viewExtractor.ts';
import type { Point } from './viewWatch.ts';

/** How often a view move is made when one may be. */
const VIEW_MOVE_CHANCE = 0.45;
/** Drags end this far inside the svg, at least this far from where they start. */
const MARGIN = 12;
const MIN_DRAG = 15;
const DRAG_ENDS = 3;

/** How often each word of the trace (viewExtractor.ts, did) came up in this run. Action closures survive reloads, unlike extractor state. */
const seen = new Map<string, number>();
const countSeen = (did: readonly string[]): void => did.forEach((word) => seen.set(word, (seen.get(word) ?? 0) + 1));
/** A weight for what these words name: high until it was done, still raised until it was done twice. */
const untried = (weight: number, ...words: string[]): number => {
  const least = Math.min(...words.map((word) => seen.get(word) ?? 0));
  return least === 0 ? weight * 4 : least === 1 ? weight * 2 : weight;
};

const toggle = actions(() => {
  const { lock } = viewCell.current;
  return lock ? [toClick(lock)] : [];
});

/** One wheel event up or down at a place a drag could start. */
const scrolls = actions(() =>
  viewCell.current.dragStarts.flatMap((origin): ActionTemplate[] => [{ ScrollUp: { origin, distance: 100 } }, { ScrollDown: { origin, distance: 100 } }]),
);

const zooms = (...notches: number[]) => actions(() => notches.map((n) => zoomBy(n)));
const smallZooms = zooms(3, -3);
const middleZooms = zooms(12, -12);

/** A random point inside the svg, at least MIN_DRAG from `from`; null if a few tries found none. */
function dragEnd(from: Point): Point | null {
  const svg = viewCell.current.svg;
  if (!svg) return null;
  for (let tries = 0; tries < 5; tries += 1) {
    const x = Math.round(svg.left + MARGIN + Math.random() * (svg.right - svg.left - 2 * MARGIN));
    const y = Math.round(svg.top + MARGIN + Math.random() * (svg.bottom - svg.top - 2 * MARGIN));
    if (Math.hypot(x - from.x, y - from.y) >= MIN_DRAG) return { x, y };
  }
  return null;
}

/** Drags from a place on the background or a node to a few points inside the svg. */
const drags = actions(() =>
  viewCell.current.dragStarts.flatMap((from) =>
    Array.from({ length: DRAG_ENDS }, () => dragEnd(from)).flatMap((to): ActionTemplate[] =>
      to ? [{ MouseDrag: { from, to, steps: 8, delayMillis: 50 } }] : [],
    ),
  ),
);

/**
 * Unlocking waits until the view is still (B46): a glide runs 1.25s after
 * each step while locked, also when it goes nowhere, and wins over a zoom or
 * pan made meanwhile. Once chosen, the generator only waits for that, at
 * most 4s. Action closures survive reloads, so a reload ends the wait.
 */
type Unlocking = { status: 'free' } | { status: 'waiting'; since: number };
const FREE: Unlocking = { status: 'free' };
const MAX_UNLOCK_WAIT_MS = 4000;
let unlocking: Unlocking = FREE;

/**
 * View moves while locked: mostly unlocking (once still). Wheel events and
 * drags must do nothing, so they are made only while the view's place is
 * known: not after a pan and a lock, until the next step (B43). Each of the
 * two comes once in the run before it first unlocks.
 */
function lockedMove(canToggle: boolean, canStart: boolean, still: boolean, shifted: boolean): Tree<ActionTemplate> | ActionTemplate[] {
  const owed = !shifted && canStart && ['wheelLocked', 'dragLocked'].some((word) => !seen.has(word));
  const unlock = canToggle && !owed ? untried(6, 'unlocked') : 0;
  const others: [number, ActionGenerator<ActionTemplate>][] = [
    [canStart && !shifted ? untried(2, 'wheelLocked') : 0, scrolls],
    [shifted ? 0 : untried(2, 'wheelLocked'), smallZooms],
    [canStart && !shifted ? untried(3, 'dragLocked') : 0, drags],
  ];
  const total = others.reduce((sum, [weight]) => sum + weight, unlock);
  if (total === 0) return ['Wait'];
  if (Math.random() * total >= unlock) return weighted(others).generate();
  if (still) return toggle.generate();
  unlocking = { status: 'waiting', since: Date.now() };
  return ['Wait'];
}

/**
 * B43 shows only when the view is unlocked, panned and locked with no step
 * in between. Until that has come once in the run, an unlocked view gets
 * only view moves, and locks only after a pan.
 */
const chasingB43 = (): boolean => (seen.get('lockedAfterPan') ?? 0) === 0;

/**
 * View moves while unlocked: zooms and pans, and locking about one move in
 * six. The run's first pan is made zoomed well in or out: only there does it
 * show whether a pan minds the scale.
 */
function unlockedMoves(canToggle: boolean, canStart: boolean, shifted: boolean, farZoom: boolean): ActionGenerator<ActionTemplate> {
  const lock = shifted ? untried(3, 'lockedAfterPan') : chasingB43() ? 0 : untried(2, 'locked');
  return weighted([
    [canToggle ? lock : 0, toggle],
    [canStart ? untried(3, 'zoomIn', 'zoomOut') : 0, scrolls],
    [1, smallZooms],
    [1, middleZooms],
    [untried(2, 'zoomMax'), zooms(40)],
    [untried(2, 'zoomMin'), zooms(-40)],
    [canStart && (farZoom || seen.has('pannedZoomed')) ? untried(4, 'panned', shifted ? 'panned' : 'lockedAfterPan') : 0, drags],
  ]);
}

/** Whether the page is ready for a view move: a session with a few steps, nothing on its way, no select open, the view compared. */
function viewMoveDue(): boolean {
  const drawing = drawingCell.current;
  const { compile } = sessionCell.current;
  if (drawing.waitFor !== null || compile.status !== 'started' || drawing.latest < 1 || isCompilerLoading()) return false;
  const { status } = viewCell.current.watch;
  if (configTargets.current.openField !== null || status === 'absent') return false;
  return (status === 'unlocked' && chasingB43()) || Math.random() < VIEW_MOVE_CHANCE;
}

/** The view spec's action generator. */
export const viewActions: ActionGenerator<ActionTemplate> = actions(() => {
  // The drawing spec's generator keeps its own counts, so it runs every time.
  const tree = drawingActions.generate();
  const view = viewCell.current;
  countSeen(view.did);
  if (view.waitFor !== null) return ['Wait'];
  if (unlocking.status === 'waiting') {
    const waiting = view.watch.status === 'locked' && view.lock !== null && Date.now() - unlocking.since < MAX_UNLOCK_WAIT_MS;
    if (waiting && !view.still) return ['Wait'];
    unlocking = FREE;
    if (waiting) return toggle.generate();
  }
  if (!viewMoveDue()) return tree;
  if (view.selected) return [dropSelection()];
  const canToggle = view.lock !== null;
  const canStart = view.dragStarts.length > 0;
  const shifted = view.watch.status !== 'absent' && view.watch.home === 'shifted';
  if (view.watch.status === 'locked') return lockedMove(canToggle, canStart, view.still, shifted);
  const farZoom = view.watch.status === 'unlocked' && isFarZoom(view.watch.scale);
  return unlockedMoves(canToggle, canStart, shifted, farZoom).generate();
});
