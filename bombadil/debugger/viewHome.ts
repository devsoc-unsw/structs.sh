// The view the locked drawing must show (B50), and when it is at rest. Its
// own copy of the client's numbers (homeView.ts), so a change to them there
// shows up here. Locked, the whole drawing is in view at 100% or less, no
// less than 25%, as near the mean place of its nodes as it can be. Unit
// tested in Node.
import { identicalBox, MIN_SCALE, viewSize, type Box, type Pane, type Point } from './viewWatch.ts';

/** The viewBox the locked view shows, and its scale in percent. */
export type Home = { box: Box; scale: number };
/** A node's place and the names drawn under it. */
export type NamedNode = { x: number; y: number; names: readonly string[] };
export type HomeSample = { status: 'moving' } | { status: 'measuring' | 'stable'; home: Home; since: number };
export const REST_MS = 300;

type Bounds = { left: number; right: number; top: number; bottom: number };

/** What the pane shows at `scale`: the svg fits the whole viewBox, so one axis shows more than it. */
function visibleAt(pane: Pane, scale: number): Pane {
  const size = viewSize(pane, scale);
  const units = Math.max(size.width / pane.width, size.height / pane.height);
  return { width: pane.width * units, height: pane.height * units };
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

/** The centre on one axis: the mean moved as little as needed to keep [low, high] in view, or their middle when they do not fit. */
function centreOn(mean: number, low: number, high: number, visible: number): number {
  if (high - low > visible) return (low + high) / 2;
  return Math.min(Math.max(mean, high - visible / 2), low + visible / 2);
}

function homeAt(centre: Point, pane: Pane, scale: number): Home {
  const { width, height } = viewSize(pane, scale);
  return { box: { x: centre.x - width / 2, y: centre.y - height / 2, width, height }, scale };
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
  const left = Math.min(...rooms.map((room) => room.left));
  const right = Math.max(...rooms.map((room) => room.right));
  const top = Math.min(...rooms.map((room) => room.top));
  const bottom = Math.max(...rooms.map((room) => room.bottom));
  const full = visibleAt(pane, 100);
  const scale = Math.min(100, Math.max(MIN_SCALE, 100 * Math.min(full.width / (right - left), full.height / (bottom - top))));
  const visible = visibleAt(pane, scale);
  return homeAt({ x: centreOn(mean.x, left, right, visible.width), y: centreOn(mean.y, top, bottom, visible.height) }, pane, scale);
}

const sameHome = (a: Home, b: Home): boolean => a.scale === b.scale && identicalBox(a.box, b.box);

/** A structurally valid drawing may still be sliding into place: the home is stable once it has not changed for REST_MS. */
export function observeHome(state: HomeSample, home: Home | null, now: number): HomeSample {
  if (!home) return { status: 'moving' };
  if (state.status === 'moving' || !sameHome(state.home, home)) return { status: 'measuring', home, since: now };
  return state.status === 'measuring' && now - state.since >= REST_MS ? { ...state, status: 'stable' } : state;
}
