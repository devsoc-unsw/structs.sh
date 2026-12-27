// Pure predicates over the undirected graph drawing: up to twenty labelled
// vertices placed on a circle in ascending label order (util.ts's
// `circularPositions`) and plain, marker-free lines joining the rims of two
// vertices. Nothing here imports Bombadil, so Node loads it directly in
// graphChecks.test.mjs. Share-link and temporal outcome helpers live in
// graphShareChecks.ts.
import { isSettledPlayback, type PlaybackStateInput } from './playbackChecks.ts';

/** The graph holds at most twenty vertices (shareEncoding.ts's GRAPH_CAPACITY). */
export const GRAPH_CAPACITY = 20;

/** Half of `actualNodeDiameter` (52): edges start and end this far from a vertex centre. */
export const NODE_RADIUS = 26;
/** `actualNodeDiameter + NODE_GAP`: neighbouring vertices on the circle sit this far apart. */
export const MIN_NODE_SPACING = 102;
/** Settled shapes sit at opacity 1. */
export const SETTLED_OPACITY = 0.9;
/** How far an edge endpoint may sit from the rim point it should meet. */
export const ENDPOINT_TOLERANCE = 8;
/** How far a label's centre may sit from its vertex's centre. */
export const LABEL_OFFSET_TOLERANCE = 8;
/** How far a vertex may sit from its expected place on the circle. */
export const CIRCULAR_POSITION_TOLERANCE = 8;
/** Vertex centres closer than this overlap (vertices are 52 wide). */
export const MIN_NODE_DISTANCE = 50;

const MIN_RADIUS = 20;
const MAX_RADIUS = 32;
const MAX_EDGES = (GRAPH_CAPACITY * (GRAPH_CAPACITY - 1)) / 2;

/** A drawn vertex `<text>`: missing, not an integer, or an integer at its drawing centre. */
export type GraphVertexLabel =
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'integer'; value: number; cx: number; cy: number; opacity: number };

export type GraphVertexState = {
  cx: number;
  cy: number;
  radius: number;
  opacity: number;
  label: GraphVertexLabel;
};

export type GraphEdgeState = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  opacity: number;
  hasMarker: boolean;
};

export type GraphSnapshot =
  | { kind: 'absent' }
  | {
      kind: 'drawn';
      vertices: GraphVertexState[];
      edges: GraphEdgeState[];
      orphanLabelCount: number;
    };

/** The Operations radios: absent pre-attach/off-topic, invalid if labels drifted, or disabled flags. */
export type GraphCapacityControlSnapshot =
  | { kind: 'absent' }
  | { kind: 'invalid' }
  | { kind: 'present'; insertDisabled: boolean; otherOpsDisabled: boolean };

/**
 * A graph as labels: `vertices` ascending, and `edges` as canonical `lo-hi`
 * keys ascending numerically by `(lo, hi)`.
 */
export type GraphModel = { vertices: number[]; edges: string[] };

/** The operation a narration title names. */
export type GraphOperation =
  | { kind: 'insert'; vertex: number }
  | { kind: 'delete'; vertex: number }
  | { kind: 'addEdge'; a: number; b: number }
  | { kind: 'deleteEdge'; a: number; b: number }
  | { kind: 'other' };

const allFinite = (...values: number[]): boolean => values.every(Number.isFinite);

const isLabelValue = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

/** The undirected edge key GraphicalGraph uses: `${min}-${max}`. */
export function canonicalEdgeKey(a: number, b: number): string {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

/** The `[lo, hi]` endpoints of a canonical edge key, or null if it is not one. */
export function parseEdgeKey(key: string): [number, number] | null {
  const match = /^(\d+)-(\d+)$/.exec(key);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!isLabelValue(a) || !isLabelValue(b)) return null;
  return [Math.min(a, b), Math.max(a, b)];
}

/** Orders canonical edge keys numerically by `(lo, hi)`, not lexicographically. */
export function compareEdgeKeys(left: string, right: string): number {
  const a = parseEdgeKey(left) ?? [NaN, NaN];
  const b = parseEdgeKey(right) ?? [NaN, NaN];
  return a[0] - b[0] || a[1] - b[1];
}

/** Where `circularPositions` places each label, given labels in ascending order. */
export function expectedCircularPositions(
  sortedLabels: readonly number[],
): Map<number, { x: number; y: number }> {
  const positions = new Map<number, { x: number; y: number }>();
  const n = sortedLabels.length;
  if (n === 0) return positions;
  if (n === 1) {
    positions.set(sortedLabels[0], { x: 0, y: 0 });
    return positions;
  }
  const radius = MIN_NODE_SPACING / (2 * Math.sin(Math.PI / n));
  sortedLabels.forEach((label, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    positions.set(label, { x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
  });
  return positions;
}

type Centre = Pick<GraphVertexState, 'cx' | 'cy'>;

/** Whether `edge` is a marker-free line from `a`'s rim to `b`'s rim, in either direction. */
export function undirectedEdgeJoins(edge: GraphEdgeState, a: Centre, b: Centre): boolean {
  if (edge.hasMarker) return false;
  const { x1, y1, x2, y2 } = edge;
  if (!allFinite(x1, y1, x2, y2, a.cx, a.cy, b.cx, b.cy)) return false;
  if (Math.hypot(x2 - x1, y2 - y1) < 1) return false;
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return false;
  const [ux, uy] = [dx / distance, dy / distance];
  const pA = { x: a.cx + NODE_RADIUS * ux, y: a.cy + NODE_RADIUS * uy };
  const pB = { x: b.cx - NODE_RADIUS * ux, y: b.cy - NODE_RADIUS * uy };
  const near = (x: number, y: number, p: { x: number; y: number }): boolean =>
    Math.hypot(x - p.x, y - p.y) <= ENDPOINT_TOLERANCE;
  return (near(x1, y1, pA) && near(x2, y2, pB)) || (near(x1, y1, pB) && near(x2, y2, pA));
}

/** Never more than twenty vertices, nor more than the 190 edges twenty vertices allow. */
export function isGraphCountBounded(snapshot: GraphSnapshot): boolean {
  if (snapshot.kind === 'absent') return true;
  return snapshot.vertices.length <= GRAPH_CAPACITY && snapshot.edges.length <= MAX_EDGES;
}

/**
 * Once settled, Insert vertex is disabled exactly when the graph is full and
 * every other operation stays enabled.
 */
export function isGraphCapacityConsistent(
  snapshot: GraphSnapshot,
  controls: GraphCapacityControlSnapshot,
  playback: PlaybackStateInput,
): boolean {
  if (controls.kind === 'invalid') return false;
  if (snapshot.kind !== 'drawn' || controls.kind !== 'present' || !isSettledPlayback(playback)) {
    return true;
  }
  return (
    !controls.otherOpsDisabled &&
    controls.insertDisabled === snapshot.vertices.length >= GRAPH_CAPACITY
  );
}

/** A fully shown vertex with a fully shown, centred, non-negative integer label. */
function settledLabelOf(vertex: GraphVertexState): number | null {
  const { cx, cy, radius, opacity, label } = vertex;
  if (!allFinite(cx, cy, radius, opacity) || opacity < SETTLED_OPACITY) return null;
  if (radius < MIN_RADIUS || radius > MAX_RADIUS) return null;
  if (label.kind !== 'integer' || !isLabelValue(label.value)) return null;
  if (!allFinite(label.cx, label.cy, label.opacity) || label.opacity < SETTLED_OPACITY) {
    return null;
  }
  if (Math.hypot(label.cx - cx, label.cy - cy) > LABEL_OFFSET_TOLERANCE) return null;
  return label.value;
}

/** The single unordered pair of distinct vertices `edge` joins, or null if none or several. */
function matchEdge(
  edge: GraphEdgeState,
  vertices: readonly { label: number; cx: number; cy: number }[],
): string | null {
  let match: string | null = null;
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      if (!undirectedEdgeJoins(edge, vertices[i], vertices[j])) continue;
      if (match !== null) return null;
      match = canonicalEdgeKey(vertices[i].label, vertices[j].label);
    }
  }
  return match;
}

/**
 * Rebuilds the graph a settled drawing shows, or null if the drawing is not
 * one: fully shown, uniquely labelled, non-overlapping vertices on their
 * expected circle positions, and fully shown, marker-free edges each joining
 * exactly one distinct pair of vertices, with no pair joined twice.
 */
export function reconstructSettledGraph(snapshot: GraphSnapshot): GraphModel | null {
  if (snapshot.kind !== 'drawn' || snapshot.vertices.length > GRAPH_CAPACITY) return null;
  if (!Number.isInteger(snapshot.orphanLabelCount) || snapshot.orphanLabelCount !== 0) return null;
  const placed: { label: number; cx: number; cy: number }[] = [];
  for (const vertex of snapshot.vertices) {
    const label = settledLabelOf(vertex);
    if (label === null) return null;
    placed.push({ label, cx: vertex.cx, cy: vertex.cy });
  }
  const sortedLabels = placed.map(({ label }) => label).sort((a, b) => a - b);
  if (new Set(sortedLabels).size !== sortedLabels.length) return null;

  const overlaps = placed.some((a, i) =>
    placed.slice(i + 1).some((b) => !(Math.hypot(a.cx - b.cx, a.cy - b.cy) >= MIN_NODE_DISTANCE)),
  );
  if (overlaps) return null;

  const expected = expectedCircularPositions(sortedLabels);
  const misplaced = placed.some(({ label, cx, cy }) => {
    const target = expected.get(label);
    return !target || !(Math.hypot(cx - target.x, cy - target.y) <= CIRCULAR_POSITION_TOLERANCE);
  });
  if (misplaced) return null;

  const edges = new Set<string>();
  for (const edge of snapshot.edges) {
    const { x1, y1, x2, y2, opacity } = edge;
    if (!allFinite(x1, y1, x2, y2, opacity) || opacity < SETTLED_OPACITY || edge.hasMarker) {
      return null;
    }
    const key = matchEdge(edge, placed);
    if (key === null || edges.has(key)) return null;
    edges.add(key);
  }
  return { vertices: sortedLabels, edges: [...edges].sort(compareEdgeKeys) };
}

/** Once playback settles, a drawn graph is one `reconstructSettledGraph` can read. */
export function isSettledGraphValid(snapshot: GraphSnapshot, playback: PlaybackStateInput): boolean {
  if (snapshot.kind !== 'drawn' || !isSettledPlayback(playback)) return true;
  return reconstructSettledGraph(snapshot) !== null;
}

const parseLabel = (text: string): number | null => {
  const value = Number(text);
  return isLabelValue(value) ? value : null;
};

/** Reads a narration title such as "Insert vertex 3" or "Add edge 1, 4". */
export function parseGraphOperationTitle(title: string): GraphOperation {
  const text = title.trim().replace(/\s+/g, ' ');
  const single = /^(insert|delete) vertex (\d+)$/i.exec(text);
  if (single) {
    const vertex = parseLabel(single[2]);
    if (vertex === null) return { kind: 'other' };
    return single[1].toLowerCase() === 'insert'
      ? { kind: 'insert', vertex }
      : { kind: 'delete', vertex };
  }
  const pair = /^(add|delete) edge (\d+) ?, ?(\d+)$/i.exec(text);
  if (pair) {
    const a = parseLabel(pair[2]);
    const b = parseLabel(pair[3]);
    if (a === null || b === null) return { kind: 'other' };
    return pair[1].toLowerCase() === 'add'
      ? { kind: 'addEdge', a, b }
      : { kind: 'deleteEdge', a, b };
  }
  return { kind: 'other' };
}
