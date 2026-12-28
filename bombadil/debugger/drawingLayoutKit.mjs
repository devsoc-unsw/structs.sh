// The other half of the drawing unit tests' helpers (2c.4): kitTrees writes a
// heap as the contract's strings, independently of drawingGraph.ts; layOut
// draws a heap as the page does (the measured facts: 200 to the right, stacked
// left, labels 90 below, edges 64 and 80 from the nodes' centres).
// Trees ------------------------------------------------------------------------
/** A heap node: id, value (null when never set) and links. */
export const hn = (id, value, links) => ({ id, value, links });
/** A heap of `nodes` and `pointers` given as [name, id] pairs. */
export const heapOf = (nodes, pointers = []) => ({ nodes, pointers: pointers.map(([name, at]) => ({ name, at })) });

/** The circles of `heap` along `field`, each its ids in order from the first in heap order. */
export function circlesOf(heap, field) {
  const next = new Map(heap.nodes.map((n) => [n.id, n.links[field]]));
  const circles = [];
  for (const { id } of heap.nodes) {
    const walk = [id];
    while (next.has(next.get(walk.at(-1))) && !walk.includes(next.get(walk.at(-1)))) walk.push(next.get(walk.at(-1)));
    if (next.get(walk.at(-1)) === id && !circles.flat().includes(id)) circles.push(walk);
  }
  return circles;
}

/** The contract's strings of the trees and circles of `heap` along `field`, sorted. */
export function kitTrees(heap, field) {
  const live = new Set(heap.nodes.map((n) => n.id));
  const circles = circlesOf(heap, field);
  const round = new Set(circles.flat());
  const render = (node) => {
    const names = heap.pointers.filter((p) => p.at === node.id).map((p) => p.name).sort();
    const kids = heap.nodes.filter((n) => n.links[field] === node.id && !round.has(n.id)).map(render).sort();
    const text = String(node.value ?? 0);
    return `${text}${names.length > 0 ? `<-${names.join(',')}` : ''}${kids.length > 0 ? `(${kids.join(' ')})` : ''}`;
  };
  const ends = heap.nodes.filter((n) => !live.has(n.links[field])).map(render);
  const rounds = circles.map((ids) => {
    const texts = ids.map((id) => render(heap.nodes.find((n) => n.id === id)));
    return texts.map((_, k) => `[${texts.slice(k).concat(texts.slice(0, k)).join(' ')}]`).sort()[0];
  });
  return [...ends, ...rounds].sort();
}

// Drawn graphs -----------------------------------------------------------------
/** A made-up but fixed address per heap id, as the page's edge ids show them. */
export const addressOf = (id) => `0x${(0x10000 + 0x20 * id).toString(16)}`;
/** Measured at full size: `999` is 79 wide and `1000` is 102. */
export const widthOf = (text) => 23 * text.length + 10;
/** A drawn node. */
export const dn = (text, x, y) => ({ text, x, y, textWidth: widthOf(text) });
/** A drawn label of `names` under a node at `at`. */
export const labelUnder = (names, at) => ({ names, x: at.x, y: at.y + 90 });

/** The edge `id` from the node at `a` to the node at `b`, as drawn: g at a + 64u, line ending at b - 80u. */
export function edgeBetween(a, b, id) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const x = a.x + 64 * ux;
  const y = a.y + 64 * uy;
  return { id, x, y, dx: b.x - 80 * ux - x, dy: b.y - 80 * uy - y, top: null };
}

/** The edge `id` going back from the node at `a` over the list to the node at `b`: right of a, 130 above b, down onto b. */
export const edgeBack = (a, b, id) => ({ id, x: a.x + 64, y: a.y, dx: b.x - a.x - 64, dy: b.y - 80 - a.y, top: b.y - 130 - a.y });

/**
 * `heap` drawn along `field` as the page lays it out: a node 200 left of the
 * node it points at, nodes pointing at one node stacked 300 apart with it at
 * their mean, each end node's group in rows of its own from y 100 down; an
 * unset value shows 0; one label per node with names, 90 below it. A circle is
 * drawn from its first node in heap order, its last edge going back.
 * Nodes keep heap order. Returns the graph and each id's place.
 */
export function layOut(heap, field) {
  const live = new Set(heap.nodes.map((n) => n.id));
  const last = new Set(circlesOf(heap, field).map((ids) => ids.at(-1)));
  const into = (id) => heap.nodes.filter((n) => n.links[field] === id && !last.has(n.id));
  const depth = (node) => Math.max(0, ...into(node.id).map((kid) => 1 + depth(kid)));
  const place = new Map();
  let row = 100;
  const put = (node, x) => {
    const kids = into(node.id);
    let y = row;
    if (kids.length === 0) row += 300;
    else y = kids.map((kid) => put(kid, x - 200)).reduce((sum, ky) => sum + ky, 0) / kids.length;
    place.set(node.id, { x, y });
    return y;
  };
  for (const end of heap.nodes.filter((n) => !live.has(n.links[field]) || last.has(n.id))) put(end, 100 + 200 * depth(end));
  const graph = {
    nodes: heap.nodes.map((n) => {
      const text = String(n.value ?? 0);
      return dn(text, place.get(n.id).x, place.get(n.id).y);
    }),
    edges: heap.nodes.filter((n) => live.has(n.links[field])).map((n) =>
      (last.has(n.id) ? edgeBack : edgeBetween)(place.get(n.id), place.get(n.links[field]), `${addressOf(n.id)}-${addressOf(n.links[field])}`)),
    labels: heap.nodes.flatMap((n) => {
      const names = heap.pointers.filter((p) => p.at === n.id).map((p) => p.name);
      return names.length > 0 ? [labelUnder(names, place.get(n.id))] : [];
    }),
    faded: [],
  };
  return { graph, place };
}
