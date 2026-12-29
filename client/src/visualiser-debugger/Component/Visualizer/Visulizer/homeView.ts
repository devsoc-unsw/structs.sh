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

/** The centre on one axis: the mean moved as little as needed to keep [low, high] in view, or their middle when they do not fit. */
function centreOn(mean: number, low: number, high: number, visible: number): number {
  if (high - low > visible) return (low + high) / 2;
  return Math.min(Math.max(mean, high - visible / 2), low + visible / 2);
}

/** What the pane shows at `scale`: the svg fits the whole viewBox, so one axis shows more than it. */
function visibleAt(pane: Size, scale: number): Size {
  const view = viewSize(pane, scale);
  const units = Math.max(view.width / pane.width, view.height / pane.height);
  return { width: pane.width * units, height: pane.height * units };
}

/** The view that shows the whole drawing: at most 100%, at least 25%, as near the nodes' mean as it can be. */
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
  const full = visibleAt(pane, 100);
  const fit = Math.min(
    full.width / (bounds.right - bounds.left),
    full.height / (bounds.bottom - bounds.top)
  );
  const scale = Math.min(100, Math.max(MIN_SCALE, 100 * fit));
  const visible = visibleAt(pane, scale);
  return {
    center: {
      x: centreOn(mean.x, bounds.left, bounds.right, visible.width),
      y: centreOn(mean.y, bounds.top, bounds.bottom, visible.height),
    },
    scale,
  };
}
