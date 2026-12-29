import type { Coord } from '../../../Types/geometryType';
import { MIN_SCALE, viewSize, type Size, type View } from './viewState';

/** A drawn node's centre and the names of the pointers drawn under it. */
export type DrawnNode = { x: number; y: number; names: readonly string[] };

type Bounds = { left: number; right: number; top: number; bottom: number };

/**
 * The room a node needs round its centre. The circle has radius 50 plus its
 * stroke. Names are drawn at 40px, centred under the node, the first baseline
 * 155 below it and 40 apart; a 40px letter is about 24 wide at most on
 * average, and each name but the last has a comma. Above and right leave room
 * for an arrow going back over a circular list.
 */
function roomOf({ x, y, names }: DrawnNode): Bounds {
  const longest = names.reduce((most, name) => Math.max(most, name.length), 0);
  const half = names.length === 0 ? 0 : 10 + 12 * (longest + 1);
  const below = names.length === 0 ? 60 : 170 + 40 * (names.length - 1);
  return {
    left: x - Math.max(60, half),
    right: x + Math.max(110, half),
    top: y - 140,
    bottom: y + below,
  };
}

/** What a node covers: its circle and each of its names, without the spare room round them. */
function coveredBoxes({ x, y, names }: DrawnNode): Bounds[] {
  const circle: Bounds = { left: x - 52, right: x + 52, top: y - 52, bottom: y + 52 };
  const labels = names.map((name, i): Bounds => {
    const half = 10 + 12 * (name.length + 1);
    return { left: x - half, right: x + half, top: y + 115 + 40 * i, bottom: y + 170 + 40 * i };
  });
  return [circle, ...labels];
}

/** The controls over the drawing, in px from its right edge and from its top or bottom, with a little room. */
const LOCK_BUTTON = { width: 50, height: 50 };
const PERCENT_LABEL = { width: 60, height: 40 };

type Insets = { right: number; top: number; bottom: number };

const NO_INSETS: Insets = { right: 0, top: 0, bottom: 0 };
/** Two ways to keep the whole drawing clear of both controls: left of them, or between them. */
const CLEAR_INSETS: readonly Insets[] = [
  { right: PERCENT_LABEL.width, top: 0, bottom: 0 },
  { right: 0, top: LOCK_BUTTON.height, bottom: PERCENT_LABEL.height },
];

/** The centre on one axis: the mean moved as little as needed to keep [low, high] in view, or their middle when they do not fit. */
function centreOn(mean: number, low: number, high: number, visible: number): number {
  if (high - low > visible) return (low + high) / 2;
  return Math.min(Math.max(mean, high - visible / 2), low + visible / 2);
}

/** View units per px at `scale`: the svg fits the whole viewBox, so one axis shows more than it. */
function unitsPerPx(pane: Size, scale: number): number {
  const view = viewSize(pane, scale);
  return Math.max(view.width / pane.width, view.height / pane.height);
}

/** The view that shows all of `bounds` in the part of the pane inside `insets`, as near `mean` as it can be. */
function viewInside(
  mean: Coord,
  bounds: Bounds,
  pane: Size,
  insets: Insets
): { view: View; fits: boolean } {
  const rawWidth = pane.width - insets.right;
  const rawHeight = pane.height - insets.top - insets.bottom;
  const width = Math.max(1, rawWidth);
  const height = Math.max(1, rawHeight);
  const full = unitsPerPx(pane, 100);
  const fit = Math.min(
    (width * full) / (bounds.right - bounds.left),
    (height * full) / (bounds.bottom - bounds.top)
  );
  const scale = Math.min(100, Math.max(MIN_SCALE, 100 * fit));
  const units = unitsPerPx(pane, scale);
  return {
    view: {
      center: {
        x: centreOn(mean.x, bounds.left, bounds.right, width * units) + (insets.right * units) / 2,
        y:
          centreOn(mean.y, bounds.top, bounds.bottom, height * units) +
          ((insets.bottom - insets.top) * units) / 2,
      },
      scale,
    },
    fits: rawWidth > 0 && rawHeight > 0 && 100 * fit >= MIN_SCALE - 1e-9,
  };
}

/** Whether a control lies over a node's circle or any of its names in this view. */
function isCovered(nodes: readonly DrawnNode[], pane: Size, { center, scale }: View): boolean {
  const units = unitsPerPx(pane, scale);
  const slack = 1e-6 * units;
  const right = center.x + (pane.width * units) / 2;
  const top = center.y - (pane.height * units) / 2;
  const bottom = center.y + (pane.height * units) / 2;
  return nodes.flatMap(coveredBoxes).some((box) => {
    const underLock =
      box.right > right - LOCK_BUTTON.width * units + slack &&
      box.top < top + LOCK_BUTTON.height * units - slack;
    const underLabel =
      box.right > right - PERCENT_LABEL.width * units + slack &&
      box.bottom > bottom - PERCENT_LABEL.height * units + slack;
    return underLock || underLabel;
  });
}

/**
 * The view that shows the whole drawing: at most 100%, at least 25%, as near
 * the nodes' mean as it can be. Only where a control would lie over a node or a
 * name does the drawing move clear of the controls, zoomed out as little as it can be.
 */
export function homeView(nodes: readonly DrawnNode[], pane: Size): View {
  if (nodes.length === 0) return { center: { x: 0, y: 0 }, scale: 100 };
  const mean: Coord = {
    x: nodes.reduce((sum, node) => sum + node.x, 0) / nodes.length,
    y: nodes.reduce((sum, node) => sum + node.y, 0) / nodes.length,
  };
  if (!(pane.width > 0 && pane.height > 0)) return { center: mean, scale: 100 };
  const rooms = nodes.map(roomOf);
  const bounds: Bounds = {
    left: Math.min(...rooms.map((room) => room.left)),
    right: Math.max(...rooms.map((room) => room.right)),
    top: Math.min(...rooms.map((room) => room.top)),
    bottom: Math.max(...rooms.map((room) => room.bottom)),
  };
  const { view } = viewInside(mean, bounds, pane, NO_INSETS);
  if (!isCovered(nodes, pane, view)) return view;
  // A drawing too big even for 25% inside either clear region stays as it was.
  return CLEAR_INSETS.map((insets) => viewInside(mean, bounds, pane, insets))
    .filter((candidate) => candidate.fits)
    .map((candidate) => candidate.view)
    .reduce((best, clear) => (best === view || clear.scale > best.scale ? clear : best), view);
}
