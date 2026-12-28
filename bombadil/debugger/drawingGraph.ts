// The drawing beside the Configure panel (2c.4), and what it must show for a
// heap, both written as trees: one string per end node (a node with no next
// drawn), sorted. A node is its text, then `<-` and its names if any, then in
// brackets the nodes pointing at it: `1 -> 2 -> 3` with `list` on 1 and
// `last` on 3 is `3<-last(2(1<-list))`. A circle has no end node: it is its
// nodes in order between square brackets, from whichever gives the smallest
// string, so `1 -> 2 -> 3 -> 1` with 4 on 2 is `[1 2(4) 3]` wherever the page
// starts it. The drawing is read only once it has settled into the client's
// layout. Pure, so it is unit tested in Node.
import type { Heap } from './drawingHeap.ts';
import type { PointerField } from './drawingProgram.ts';

export type DrawnGraph = {
  /** textWidth: NaN while the node is not at full size. */
  nodes: readonly { text: string; x: number; y: number; textWidth: number }[];
  /** id `0x..-0x..`; x,y the g's place; dx,dy where it ends from there; top how high a path goes from there (negative is up), null for a line. */
  edges: readonly { id: string; x: number; y: number; dx: number; dy: number; top: number | null }[];
  labels: readonly { names: readonly string[]; x: number; y: number }[];
  /** The nodes, edges and labels not fully visible: see-through or not at full size. */
  faded: readonly string[];
};

export type Drawn = { status: 'settled'; trees: readonly string[] } | { status: 'unsettled'; why: string };

/** Positions closer than this are the same. */
const NEAR = 2;
/** The client draws the node a node points at this far to its right. */
const NODE_GAP = 200;
/** An edge starts this far from its node, towards the next, and ends this far before the next. */
const EDGE_START = 64;
const EDGE_END = 80;
/** An edge going back passes this far above the node it ends at. */
const BACK_ABOVE = 130;
/** A label sits this far below its node. */
const LABEL_BELOW = 90;
/** The circle's width: wider text is cut off. */
const CIRCLE_WIDTH = 100;

const EDGE_ID = /^(0x[0-9a-f]+)-(0x[0-9a-f]+)$/i;

type Tree = { text: string; names: readonly string[]; from: readonly number[] };

/** The circle node `start` is on, from it on along `next`; null when following `next` never comes back to it. */
function circleOf(next: readonly (number | null)[], start: number): number[] | null {
  const circle = [start];
  for (let at = next[start]; at !== null && circle.length <= next.length; at = next[at]) {
    if (at === start) return circle;
    circle.push(at);
  }
  return null;
}

/** The trees and circles of nodes `0..n-1`, each pointing at `next[i]` or none, sorted. */
function treesOf(nodes: readonly Tree[], next: readonly (number | null)[]): string[] {
  const circles = nodes.map((_, i) => circleOf(next, i));
  const write = (i: number): string => {
    const { text, names, from } = nodes[i];
    const named = names.length > 0 ? `${text}<-${[...names].sort().join(',')}` : text;
    // A circle's nodes are written side by side, so not in brackets too.
    const before = from.filter((j) => circles[j] === null);
    return before.length > 0 ? `${named}(${before.map(write).sort().join(' ')})` : named;
  };
  return nodes.flatMap((_, i) => {
    if (next[i] === null) return [write(i)];
    const circle = circles[i];
    if (circle === null || Math.min(...circle) !== i) return [];
    const parts = circle.map(write);
    const turns = parts.map((_part, k) => `[${[...parts.slice(k), ...parts.slice(0, k)].join(' ')}]`);
    return [turns.sort()[0]];
  }).sort();
}

const pointingAt = (next: readonly (number | null)[], i: number): number[] =>
  next.flatMap((to, from) => (to === i ? [from] : []));

/** What the heap must be drawn as, following `field`. An unset value is 0, as malloc's memory is at first and calloc's always. */
export function expectedTrees(heap: Heap, field: PointerField): string[] {
  const index = new Map(heap.nodes.map((node, i) => [node.id, i]));
  const next = heap.nodes.map((node) => index.get(node.links[field] ?? -1) ?? null);
  const nodes = heap.nodes.map((node, i): Tree => ({
    text: String(node.value ?? 0),
    names: heap.pointers.filter((p) => p.at === node.id).map((p) => p.name),
    from: pointingAt(next, i),
  }));
  return treesOf(nodes, next);
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= NEAR;
const finite = (...values: number[]): boolean => values.every(Number.isFinite);

type Point = { x: number; y: number };

/** Whether an edge drawn at `start` with vector `d` runs from node `a` to node `b`. */
function runs(start: Point, d: Point, a: Point, b: Point): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0) return false;
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const end = { x: start.x + d.x, y: start.y + d.y };
  return near(start.x, a.x + EDGE_START * u.x) && near(start.y, a.y + EDGE_START * u.y) && near(end.x, b.x - EDGE_END * u.x) && near(end.y, b.y - EDGE_END * u.y);
}

/** Whether `edge` leaves node `a` on its right, goes over the list and comes down onto node `b`, no further right: a circle's last edge. */
function runsBack(edge: DrawnGraph['edges'][number], a: Point, b: Point): boolean {
  const { x, y, dx, dy, top } = edge;
  return top !== null && near(y + top, b.y - BACK_ABOVE) && b.x <= a.x + NEAR && near(x, a.x + EDGE_START) && near(y, a.y) && near(x + dx, b.x) && near(y + dy, b.y - EDGE_END);
}

/** Why the edges going back, given by the nodes they start at, are not the last edge of one circle each; else null. */
function wrongBack(nodes: DrawnGraph['nodes'], next: readonly (number | null)[], back: ReadonlySet<number>): string | null {
  for (const from of back) {
    const circle = circleOf(next, from);
    if (circle === null) return `the edge from node ${nodes[from].text} goes back, but closes no circle`;
    if (circle.filter((i) => back.has(i)).length > 1) return `the circle of node ${nodes[from].text} has two edges going back`;
  }
  return null;
}

/** Each edge's nodes and the next node of each node, or why the drawing is not settled. */
function linksOf(graph: DrawnGraph): { next: (number | null)[] } | { why: string } {
  const { nodes } = graph;
  const next: (number | null)[] = nodes.map(() => null);
  const nodeOf = new Map<string, number>();
  const addressOf = new Map<number, string>();
  const back = new Set<number>();
  const bind = (address: string, i: number): string | null => {
    if ((nodeOf.get(address) ?? i) !== i) return `address ${address} stands for two nodes`;
    if ((addressOf.get(i) ?? address) !== address) return `node ${nodes[i].text} has two addresses`;
    nodeOf.set(address, i);
    addressOf.set(i, address);
    return null;
  };
  for (const edge of graph.edges) {
    const ids = EDGE_ID.exec(edge.id);
    if (!ids) return { why: `edge ${edge.id} has no addresses` };
    const d = { x: edge.dx, y: edge.dy };
    const pairs = nodes.flatMap((a, i) => nodes.flatMap((b, j) => ((i !== j && edge.top === null && runs(edge, d, a, b)) || runsBack(edge, a, b) ? [[i, j]] : [])));
    if (pairs.length !== 1) return { why: `edge ${edge.id} does not run from one node to another` };
    const [from, to] = pairs[0];
    if (runsBack(edge, nodes[from], nodes[to])) back.add(from);
    else if (!near(nodes[to].x - nodes[from].x, NODE_GAP)) return { why: `edge ${edge.id} ends at a node not ${NODE_GAP} right of its start` };
    if (next[from] !== null) return { why: `node ${nodes[from].text} has two edges going out` };
    next[from] = to;
    const wrong = bind(ids[1], from) ?? bind(ids[2], to);
    if (wrong) return { why: wrong };
  }
  const why = wrongBack(nodes, next, back);
  return why === null ? { next } : { why };
}

/** The drawing as trees once it has settled. */
export function readTrees(graph: DrawnGraph): Drawn {
  const { nodes, edges, labels, faded } = graph;
  const numbers = [...nodes.flatMap((n) => [n.x, n.y]), ...edges.flatMap((e) => [e.x, e.y, e.dx, e.dy, e.top ?? 0]), ...labels.flatMap((l) => [l.x, l.y])];
  if (!finite(...numbers)) return { status: 'unsettled', why: 'a coordinate is not finite' };
  if (faded.length > 0) return { status: 'unsettled', why: `${faded[0]} is not fully visible` };
  const same = nodes.findIndex((a, i) => nodes.some((b, j) => j > i && near(a.x, b.x) && near(a.y, b.y)));
  if (same >= 0) return { status: 'unsettled', why: `node ${nodes[same].text} lies on another node` };
  const links = linksOf(graph);
  if ('why' in links) return { status: 'unsettled', why: links.why };
  const names: string[][] = nodes.map(() => []);
  const labelled = new Set<number>();
  for (const label of labels) {
    const i = nodes.findIndex((n) => near(n.x, label.x) && near(n.y + LABEL_BELOW, label.y));
    if (i < 0) return { status: 'unsettled', why: `label ${label.names.join(',')} is not below a node` };
    if (labelled.has(i)) return { status: 'unsettled', why: `node ${nodes[i].text} has two labels` };
    labelled.add(i);
    names[i] = [...label.names];
  }
  const trees = nodes.map((node, i): Tree => ({
    text: node.text,
    names: names[i],
    from: pointingAt(links.next, i),
  }));
  return { status: 'settled', trees: treesOf(trees, links.next) };
}

const show = (value: unknown): string => JSON.stringify(value);

/** Null when the drawing has settled into the expected trees; else what was expected and what is drawn, or why it is not settled. */
export function treesDifference(expected: readonly string[], graph: DrawnGraph): string | null {
  const drawn = readTrees(graph);
  if (drawn.status === 'unsettled') return `expected ${show(expected)}, the drawing is unsettled: ${drawn.why}`;
  const sorted = [...expected].sort();
  return show(sorted) === show(drawn.trees) ? null : `expected ${show(sorted)}, drawn ${show(drawn.trees)}`;
}

/** Pairs of nodes drawn less than a circle's width apart. */
export function overlaps(graph: DrawnGraph): string[] {
  const { nodes } = graph;
  return nodes.flatMap((a, i) =>
    nodes.slice(i + 1).flatMap((b) => {
      const apart = Math.hypot(a.x - b.x, a.y - b.y);
      return apart < CIRCLE_WIDTH ? [`${a.text} and ${b.text} are ${Math.round(apart)} apart`] : [];
    }),
  );
}

/** Texts wider than the circle, whose ends are cut off. */
export function cutValues(graph: DrawnGraph): string[] {
  return graph.nodes.filter((node) => node.textWidth > CIRCLE_WIDTH).map((node) => node.text);
}
