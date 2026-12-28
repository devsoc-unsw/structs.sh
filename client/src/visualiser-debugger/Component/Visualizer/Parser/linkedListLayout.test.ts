import { describe, expect, it } from 'vitest';
import { Addr } from '../../../Types/programState';
import { layOutLinkedLists } from './linkedListLayout';
import { LinkedListNode } from './linkedListHeap';

// Where nodes are drawn when several point at the same one. The user saw
// circles on top of each other: two lists sharing a tail touched the list
// below, and with a third node on the same next that one lay exactly on it.
//
// A heap is written as each node's next, by position: [2, 2, null] is nodes 0
// and 1 pointing at node 2, which ends the list.
type Nexts = readonly (number | null)[];

const uidOf = (i: number): Addr => `0x${(0x10280 + 0x10 * i).toString(16)}`;

/** The place of each node of `nexts`, failing if one has none. */
function placesOf(nexts: Nexts) {
  const nodes = nexts.map((next, i): [Addr, LinkedListNode] => [
    uidOf(i),
    { uid: uidOf(i), data: i, next: next === null ? '0x0' : uidOf(next) },
  ]);
  const places = layOutLinkedLists(new Map(nodes));
  return nexts.map((_, i) => {
    const place = places.get(uidOf(i));
    if (!place) throw new Error(`nexts ${JSON.stringify(nexts)}: node ${i} has no place`);
    return place;
  });
}

/** Whether following next from every node ends. */
const ends = (nexts: Nexts) =>
  nexts.every((next) => {
    let at = next;
    for (let steps = 0; at !== null && steps < nexts.length; steps += 1) at = nexts[at];
    return at === null;
  });

/** Every heap of `size` nodes whose lists all end. */
function heapsOf(size: number): Nexts[] {
  const choices = [null, ...Array.from({ length: size }, (_, i) => i)];
  let heaps: (number | null)[][] = [[]];
  for (let i = 0; i < size; i += 1)
    heaps = heaps.flatMap((heap) => choices.map((next) => [...heap, next]));
  return heaps.filter(ends);
}

/**
 * Room below a node's centre for the names under it and the top half of the
 * next node (50): one name reaches to about 165, two to 205, three to 245.
 */
const ROOM_BELOW = 295;
/** From one column to the next. */
const COLUMN = 200;

/** Pairs of nodes too close to tell apart, or to read the names between them. */
const crowded = (nexts: Nexts) => {
  const places = placesOf(nexts);
  return places.flatMap((a, i) =>
    places
      .slice(i + 1)
      .flatMap((b, j) =>
        Math.abs(a.x - b.x) < COLUMN && Math.abs(a.y - b.y) < ROOM_BELOW
          ? [`node ${i} at (${a.x}, ${a.y}) and node ${i + 1 + j} at (${b.x}, ${b.y})`]
          : []
      )
  );
};

describe('layOutLinkedLists', () => {
  it.each([
    ['two lists sharing a tail, and a list of two below', [2, 2, null, 4, null]],
    ['three nodes sharing a next, and a list of two below', [3, 3, 3, null, 5, null]],
    ['six nodes sharing a next', [6, 6, 6, 6, 6, 6, null]],
    ['two nodes on each of two nodes on one', [4, 4, 5, 5, 6, 6, null, 8, null]],
  ] as [string, Nexts][])('keeps nodes apart: %s', (what, nexts) => {
    expect(crowded(nexts), `${what} (nexts ${JSON.stringify(nexts)}): nodes too close`).toEqual([]);
  });

  it('keeps nodes apart in every heap of up to 5 nodes', () => {
    const heaps = [1, 2, 3, 4, 5].flatMap(heapsOf);
    // (n + 1)^(n - 1) for each size n: the check that heapsOf misses none.
    expect(heaps.length, 'heaps of 1 to 5 nodes whose lists all end').toBe(1 + 3 + 16 + 125 + 1296);
    const bad = heaps.filter((nexts) => crowded(nexts).length > 0);
    expect(bad.length, `heaps with nodes too close, such as ${JSON.stringify(bad[0])}`).toBe(0);
  });

  it('draws a node 200 left of its next, which is level with the middle of the nodes pointing at it', () => {
    heapsOf(4).forEach((nexts) => {
      const places = placesOf(nexts);
      nexts.forEach((next, i) => {
        const from = places.filter((_, j) => nexts[j] === i);
        const where = `nexts ${JSON.stringify(nexts)}, node ${i}`;
        if (next !== null)
          expect(places[next].x - places[i].x, `${where}: x to its next`).toBe(200);
        if (from.length > 0) {
          const middle = from.reduce((sum, { y }) => sum + y, 0) / from.length;
          expect(places[i].y, `${where}: y, the mean of the nodes pointing at it`).toBeCloseTo(
            middle
          );
        }
      });
    });
  });

  it('puts a node at the mean of the nodes pointing at it, not midway between the outer two', () => {
    // Rows from the top: 2, then 0 and 1, which lead to 3, then 4 and 5.
    const places = placesOf([3, 3, 6, 6, 6, 6, null]);
    const rows = [0, 1, 2, 3, 4, 5, 6].map((i) => places[i].y);
    const mean = (rows[2] + rows[3] + rows[4] + rows[5]) / 4;
    const midway = (Math.min(...rows.slice(2, 6)) + Math.max(...rows.slice(2, 6))) / 2;
    expect(mean, `rows ${rows}: test setup, the mean and the midpoint should differ`).not.toBe(
      midway
    );
    expect(rows[6], `rows ${rows}: y of node 6, which 2, 3, 4 and 5 point at`).toBeCloseTo(mean);
  });

  it('draws separate lists 300 below each other, however long, as before', () => {
    const rows = placesOf([1, 2, null, null, 5, null]).map(({ y }) => y);
    expect(rows, '0 -> 1 -> 2, then 3, then 4 -> 5: y of each node').toEqual([
      50, 50, 50, 350, 650, 650,
    ]);
  });
});
