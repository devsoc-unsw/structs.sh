// The drawing's view for the view spec (2c.5): whether it is locked, how far
// it is zoomed and where it must be, as a pure reducer, and what differs
// between that and the page. Locked, the view sits at 100% on the drawing's
// centre (the mean place of its nodes). Unlocked, each wheel notch zooms by
// 1.045 about the view's centre, and a drag moves the view against it so the
// drawing stays under the pointer. Unit tested in Node.

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };
export type Pane = { width: number; height: number };
export type HomeSample = { status: 'moving' } | { status: 'measuring' | 'stable'; box: Box; since: number };
export const REST_MS = 300;

/** A structurally valid drawing may still be sliding into place. */
export function observeHome(state: HomeSample, box: Box | null, now: number): HomeSample {
  if (!box) return { status: 'moving' };
  if (state.status === 'moving' || !identicalBox(state.box, box)) return { status: 'measuring', box, since: now };
  return state.status === 'measuring' && now - state.since >= REST_MS ? { ...state, status: 'stable' } : state;
}

export const identicalBox = (a: Box | null, b: Box): boolean =>
  a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** What the page shows. */
export type SeenView = { box: Box; percent: number | null; locked: boolean };

export type ViewWatch =
  // No view on the page.
  | { status: 'absent' }
  | { status: 'locked' }
  // Unlocked while the new step's nodes were still moving into place.
  | { status: 'unlocking' }
  | { status: 'unlocked'; panned: boolean; box: Box; scale: number }
  // A drag was made; the view must have moved against it by `units` per px.
  | { status: 'panning'; from: Box; scale: number; by: Point; units: number };

export type ViewEvent =
  | { type: 'gone' }
  | { type: 'seen' }
  | { type: 'stepped' }
  | { type: 'resized'; pane: Pane }
  | { type: 'unlocked'; box: Box | null }
  | { type: 'locked' }
  // notches > 0 zoom in, < 0 out.
  | { type: 'zoomed'; notches: number }
  // The drag's offset in px, and the svg's size in px when it was made.
  | { type: 'panned'; by: Point; pane: Pane }
  | { type: 'rested'; box: Box };

export const NO_VIEW: ViewWatch = { status: 'absent' };
export const MIN_SCALE = 25;
export const MAX_SCALE = 400;

/** One wheel notch zooms by this much. */
const NOTCH = 1.045;
/** framer-motion starts a drag only after this many px. */
const DRAG_START = 3;
/** Two boxes closer than this on each side are the same. */
const NEAR = 1.5;
/** Chromium may round each pointer coordinate, so a pan may miss by this many px on each axis. */
const POINTER_ROUNDING = 2;

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/** The scale after `notches` wheel notches, one at a time, held to 25..400. */
export function zoomedScale(scale: number, notches: number): number {
  let next = scale;
  for (let i = 0; i < Math.abs(notches); i += 1) next = notches > 0 ? Math.min(MAX_SCALE, next * NOTCH) : Math.max(MIN_SCALE, next / NOTCH);
  return next;
}

/** The view the page locks to: centred on the mean of the nodes ((0,0) for none), twice the pane (at least 500) on each side. */
export function centredBox(nodes: readonly Point[], pane: Pane): Box {
  const count = nodes.length;
  const x = count === 0 ? 0 : nodes.reduce((sum, node) => sum + node.x, 0) / count;
  const y = count === 0 ? 0 : nodes.reduce((sum, node) => sum + node.y, 0) / count;
  const width = 2 * Math.max(pane.width, 500);
  const height = 2 * Math.max(pane.height, 500);
  return { x: x - width / 2, y: y - height / 2, width, height };
}

/** View units per svg px at `scale`: the svg fits the whole view, so the side it fills limits it. */
function unitsPerPx(pane: Pane, scale: number): number {
  const { width, height } = centredBox([], pane);
  return (Math.max(width / pane.width, height / pane.height) * 100) / scale;
}

/** Change the dimensions without moving the centre. */
function resized(box: Box, width: number, height: number): Box {
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

export function viewTransition(state: ViewWatch, event: ViewEvent): ViewWatch {
  switch (event.type) {
    case 'gone':
      return state.status === 'absent' ? state : NO_VIEW;
    case 'seen':
      return state.status === 'absent' ? { status: 'locked' } : state;
    case 'stepped':
      return state.status === 'unlocked' && state.panned ? { ...state, panned: false } : state;
    case 'resized': {
      if (state.status !== 'unlocked' && state.status !== 'panning') return state;
      const home = centredBox([], event.pane);
      const width = home.width * 100 / state.scale;
      const height = home.height * 100 / state.scale;
      return state.status === 'panning'
        ? { ...state, from: resized(state.from, width, height) }
        : { ...state, box: resized(state.box, width, height) };
    }
    case 'unlocked':
      if (state.status !== 'locked' && state.status !== 'unlocking') return state;
      if (!event.box) return state.status === 'unlocking' ? state : { status: 'unlocking' };
      return { status: 'unlocked', panned: false, box: event.box, scale: 100 };
    case 'locked':
      return state.status === 'absent' || state.status === 'locked' ? state : { status: 'locked' };
    case 'zoomed': {
      if (state.status !== 'unlocked') return state;
      const scale = zoomedScale(state.scale, event.notches);
      const factor = state.scale / scale;
      return scale === state.scale ? state : { ...state, box: resized(state.box, state.box.width * factor, state.box.height * factor), scale };
    }
    case 'panned':
      if (state.status !== 'unlocked' || Math.hypot(event.by.x, event.by.y) < DRAG_START) return state;
      // The client measures no px in an empty svg, so it does not pan.
      if (event.pane.width <= 0 || event.pane.height <= 0) return state;
      return { status: 'panning', from: state.box, scale: state.scale, by: event.by, units: unitsPerPx(event.pane, state.scale) };
    case 'rested':
      return state.status === 'panning' ? { status: 'unlocked', panned: true, box: event.box, scale: state.scale } : state;
    default:
      return assertNever(event);
  }
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= NEAR;
const sameSize = (a: Box, b: Box): boolean => near(a.width, b.width) && near(a.height, b.height);
const sameBox = (a: Box, b: Box): boolean => sameSize(a, b) && near(a.x, b.x) && near(a.y, b.y);
const round = (n: number): number => Math.round(n * 10) / 10;
const write = (box: Box): string => `${round(box.x)} ${round(box.y)} ${round(box.width)} ${round(box.height)}`;

function lockedDifference(seen: SeenView, homeBox: Box | null): string | null {
  if (!seen.locked) return 'expected locked, seen unlocked';
  if (seen.percent !== 100) return `expected 100% while locked, seen ${seen.percent}%`;
  if (homeBox === null) return 'expected the view on the drawing, which is not at rest';
  return sameBox(homeBox, seen.box) ? null : `expected the view ${write(homeBox)}, seen ${write(seen.box)}`;
}

function unlockedDifference(scale: number, seen: SeenView): string | null {
  if (seen.locked) return 'expected unlocked, seen locked';
  return seen.percent === Math.round(scale) ? null : `expected ${Math.round(scale)}%, seen ${seen.percent}%`;
}

/** Null when the page shows what the watch says; else what was expected and seen. `home` is the view locking must reach, or null while the drawing is not at rest. */
export function viewDifference(watch: ViewWatch, seen: SeenView, home: Box | null): string | null {
  switch (watch.status) {
    case 'absent':
      return null;
    case 'locked':
      return lockedDifference(seen, home);
    case 'unlocking':
      return 'waiting for the drawing to settle to check the unlocked centre';
    case 'unlocked': {
      const unlocked = unlockedDifference(watch.scale, seen);
      if (unlocked !== null) return unlocked;
      return sameBox(watch.box, seen.box) ? null : `expected the view ${write(watch.box)}, seen ${write(seen.box)}`;
    }
    case 'panning': {
      const unlocked = unlockedDifference(watch.scale, seen);
      if (unlocked !== null) return unlocked;
      const { from, by, units } = watch;
      if (!sameSize(from, seen.box)) return `expected a view of size ${write(from)} while panning, seen ${write(seen.box)}`;
      const moved = { x: seen.box.x - from.x, y: seen.box.y - from.y };
      if (moved.x === 0 && moved.y === 0) return `expected the view to move against a drag of ${round(by.x)},${round(by.y)}px, it did not move`;
      const slack = Math.max(NEAR, POINTER_ROUNDING * units);
      const miss = Math.max(Math.abs(moved.x + by.x * units), Math.abs(moved.y + by.y * units));
      return miss <= slack
        ? null
        : `expected the view moved by ${round(-by.x * units)},${round(-by.y * units)} against a drag of ${round(by.x)},${round(by.y)}px from ${write(from)}, seen ${write(seen.box)}`;
    }
    default:
      return assertNever(watch);
  }
}
