// The view the locked drawing must show (B50), and when it is at rest. Its
// own copy of the client's numbers (homeView.ts), so a change to them there
// shows up here. Locked, the whole drawing is in view at 100% or less, no
// less than 25%, as near the mean place of its nodes as it can be, moving
// clear of the right-hand controls only when a control would lie over a node
// or a name. Unit tested in Node.
import { identicalBox, MIN_SCALE, viewSize, type Box, type Pane, type Point } from './viewWatch.ts';

/** The viewBox the locked view shows, and its scale in percent. */
export type Home = { box: Box; scale: number };
/** A node's place and the names drawn under it. */
export type NamedNode = { x: number; y: number; names: readonly string[] };
export type HomeSample = { status: 'moving' } | { status: 'measuring' | 'stable'; home: Home; since: number };
export const REST_MS = 300;

type Bounds = { left: number; right: number; top: number; bottom: number };
type Insets = { right: number; top: number; bottom: number };

const LOCK_BUTTON = { width: 50, height: 50 };
const PERCENT_LABEL = { width: 60, height: 40 };
const NO_INSETS: Insets = { right: 0, top: 0, bottom: 0 };
const CLEAR_INSETS: readonly Insets[] = [
  { right: PERCENT_LABEL.width, top: 0, bottom: 0 },
  { right: 0, top: LOCK_BUTTON.height, bottom: PERCENT_LABEL.height },
];

/** View units per px at `scale`: the svg fits the whole viewBox, so one axis shows more than it. */
function unitsPerPx(pane: Pane, scale: number): number {
  const size = viewSize(pane, scale);
  return Math.max(size.width / pane.width, size.height / pane.height);
}

/**
 * The room a node needs round its centre: the circle (radius 50 and its
 * stroke), names at 40px centred under it (the first baseline 155 below, 40
 * apart, a letter at most about 24 wide, a comma after each but the last), and
 * room above and right for an arrow back over a circular list.
 */
function roomOf({ x, y, names }: NamedNode): Bounds {
  const longest = names.reduce((most, name) => Math.max(most, name.length), 0);
  const half = names.length === 0 ? 0 : 10 + 12 * (longest + 1);
  const below = names.length === 0 ? 60 : 170 + 40 * (names.length - 1);
  return { left: x - Math.max(60, half), right: x + Math.max(110, half), top: y - 140, bottom: y + below };
}

/** What a node covers: its circle and each of its names, without the spare room round them. */
function coveredBoxes({ x, y, names }: NamedNode): Bounds[] {
  const circle: Bounds = { left: x - 52, right: x + 52, top: y - 52, bottom: y + 52 };
  const labels = names.map((name, i): Bounds => {
    const half = 10 + 12 * (name.length + 1);
    return { left: x - half, right: x + half, top: y + 115 + 40 * i, bottom: y + 170 + 40 * i };
  });
  return [circle, ...labels];
}

/** The centre on one axis: the mean moved as little as needed to keep [low, high] in view, or their middle when they do not fit. */
function centreOn(mean: number, low: number, high: number, visible: number): number {
  if (high - low > visible) return (low + high) / 2;
  return Math.min(Math.max(mean, high - visible / 2), low + visible / 2);
}

function homeAt(centre: Point, pane: Pane, scale: number): Home {
  const { width, height } = viewSize(pane, scale);
  return { box: { x: centre.x - width / 2, y: centre.y - height / 2, width, height }, scale };
}

function viewInside(
  mean: Point,
  bounds: Bounds,
  pane: Pane,
  insets: Insets,
): { centre: Point; scale: number; fits: boolean } {
  const rawWidth = pane.width - insets.right;
  const rawHeight = pane.height - insets.top - insets.bottom;
  const width = Math.max(1, rawWidth);
  const height = Math.max(1, rawHeight);
  const full = unitsPerPx(pane, 100);
  const fit = Math.min((width * full) / (bounds.right - bounds.left), (height * full) / (bounds.bottom - bounds.top));
  const scale = Math.min(100, Math.max(MIN_SCALE, 100 * fit));
  const units = unitsPerPx(pane, scale);
  return {
    centre: {
      x: centreOn(mean.x, bounds.left, bounds.right, width * units) + (insets.right * units) / 2,
      y: centreOn(mean.y, bounds.top, bounds.bottom, height * units) + ((insets.bottom - insets.top) * units) / 2,
    },
    scale,
    fits: rawWidth > 0 && rawHeight > 0 && 100 * fit >= MIN_SCALE - 1e-9,
  };
}

function isCovered(nodes: readonly NamedNode[], pane: Pane, { centre, scale }: { centre: Point; scale: number }): boolean {
  const units = unitsPerPx(pane, scale);
  const slack = 1e-6 * units;
  const right = centre.x + (pane.width * units) / 2;
  const top = centre.y - (pane.height * units) / 2;
  const bottom = centre.y + (pane.height * units) / 2;
  return nodes.flatMap(coveredBoxes).some((box) => {
    const underLock = box.right > right - LOCK_BUTTON.width * units + slack && box.top < top + LOCK_BUTTON.height * units - slack;
    const underLabel = box.right > right - PERCENT_LABEL.width * units + slack && box.bottom > bottom - PERCENT_LABEL.height * units + slack;
    return underLock || underLabel;
  });
}

/** The view the client must lock to. No nodes: (0,0) at 100%; a pane with no area: the nodes' mean at 100%. */
export function homeOf(nodes: readonly NamedNode[], pane: Pane): Home {
  if (nodes.length === 0) return homeAt({ x: 0, y: 0 }, pane, 100);
  const mean = {
    x: nodes.reduce((sum, node) => sum + node.x, 0) / nodes.length,
    y: nodes.reduce((sum, node) => sum + node.y, 0) / nodes.length,
  };
  if (!(pane.width > 0 && pane.height > 0)) return homeAt(mean, pane, 100);
  const rooms = nodes.map(roomOf);
  const bounds: Bounds = {
    left: Math.min(...rooms.map((room) => room.left)),
    right: Math.max(...rooms.map((room) => room.right)),
    top: Math.min(...rooms.map((room) => room.top)),
    bottom: Math.max(...rooms.map((room) => room.bottom)),
  };
  const view = viewInside(mean, bounds, pane, NO_INSETS);
  if (!isCovered(nodes, pane, view)) return homeAt(view.centre, pane, view.scale);
  const chosen = CLEAR_INSETS.map((insets) => viewInside(mean, bounds, pane, insets))
    .filter((candidate) => candidate.fits)
    .reduce((best, clear) => (best === view || clear.scale > best.scale ? clear : best), view);
  return homeAt(chosen.centre, pane, chosen.scale);
}

const sameHome = (a: Home, b: Home): boolean => a.scale === b.scale && identicalBox(a.box, b.box);

/** A structurally valid drawing may still be sliding into place: the home is stable once it has not changed for REST_MS. */
export function observeHome(state: HomeSample, home: Home | null, now: number): HomeSample {
  if (!home) return { status: 'moving' };
  if (state.status === 'moving' || !sameHome(state.home, home)) return { status: 'measuring', home, since: now };
  return state.status === 'measuring' && now - state.since >= REST_MS ? { ...state, status: 'stable' } : state;
}
