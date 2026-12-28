import { describe, expect, it } from 'vitest';
import { Addr } from '../../../Types/programState';
import { edgeRoute } from '../Entities/DrawableEntities/edgeRoute';
import { layOutLinkedLists } from './linkedListLayout';
import { LinkedListNode } from './linkedListHeap';

// Lists whose last node points back into the list. They have no end to lay
// them out from, so the drawing used to stay at the step before.
//
// A heap is written as each node's next, by position, in the order allocated:
// [1, 2, 0] is 0 -> 1 -> 2 and back to 0.
type Nexts = readonly (number | null)[];

const uidOf = (i: number): Addr => `0x${(0x10280 + 0x10 * i).toString(16)}`;

/** `order` is the order the heap lists the nodes in, which changes with the variables. */
function placesOf(nexts: Nexts, order = nexts.map((_, i) => i)) {
  const nodes = nexts.map((next, i): [Addr, LinkedListNode] => [
    uidOf(i),
    { uid: uidOf(i), data: i, next: next === null ? '0x0' : uidOf(next) },
  ]);
  const places = layOutLinkedLists(new Map(order.map((i) => nodes[i])));
  return nexts.map((_, i) => {
    const place = places.get(uidOf(i));
    if (!place) throw new Error(`nexts ${JSON.stringify(nexts)}: node ${i} has no place`);
    return place;
  });
}

/** Every heap of `size` nodes, each pointing at nothing or at any node. */
function heapsOf(size: number): Nexts[] {
  const choices = [null, ...Array.from({ length: size }, (_, i) => i)];
  let heaps: (number | null)[][] = [[]];
  for (let i = 0; i < size; i += 1)
    heaps = heaps.flatMap((heap) => choices.map((next) => [...heap, next]));
  return heaps;
}
const HEAPS = [1, 2, 3, 4, 5].flatMap(heapsOf);

/** The nodes that following next from themselves comes back to. */
const onCircle = (nexts: Nexts) =>
  nexts.flatMap((_, start) => {
    let at = nexts[start];
    for (let steps = 1; at !== null && at !== start && steps < nexts.length; steps += 1)
      at = nexts[at];
    return at === start ? [start] : [];
  });

/** The nodes of the circle node `start` is on. */
function circleOf(nexts: Nexts, start: number): number[] {
  const nodes = [start];
  for (let at = nexts[start]!; at !== start; at = nexts[at]!) nodes.push(at);
  return nodes;
}

/** The nodes whose arrow to their next goes back over the list. */
const goingBack = (nexts: Nexts) => {
  const places = placesOf(nexts);
  return nexts.flatMap((next, i) =>
    next !== null && edgeRoute(places[i], places[next]).kind === 'back' ? [i] : []
  );
};

/** The nodes of the list the circle is in, from the left, as drawn along the top row. */
const drawnRow = (nexts: Nexts) => {
  const places = placesOf(nexts);
  return nexts.map((_, i) => i).sort((a, b) => places[a].x - places[b].x);
};

const RADIUS = 50;
/** Three names below a node reach this far below its centre. */
const NAMES_BELOW = 245;

/** What `check` finds wrong in any heap; only the first few, as one mistake shows in many. */
const problemsIn = (check: (nexts: Nexts) => string[]) =>
  HEAPS.flatMap((nexts) =>
    check(nexts).map((problem) => `nexts ${JSON.stringify(nexts)}: ${problem}`)
  ).slice(0, 5);

describe('laying out circular lists', () => {
  it.each([
    ['built at the back: 0 -> 1 -> 2 -> 3 -> 0', [1, 2, 3, 0], [0, 1, 2, 3]],
    ['built at the front: 3 -> 2 -> 1 -> 0 -> 3', [3, 0, 1, 2], [3, 2, 1, 0]],
    ['two nodes: 0 -> 1 -> 0', [1, 0], [0, 1]],
    ['a node pointing at itself', [0], [0]],
    ['a tail leading to its middle: 0 -> 1 -> 2 -> 3 -> 1', [1, 2, 3, 1], [0, 1, 2, 3]],
    ['the same built at the front: 3 -> 2 -> 1 -> 0 -> 2', [2, 0, 1, 2], [3, 2, 1, 0]],
  ] as [string, Nexts, number[]][])('starts where the list was started: %s', (_, nexts, row) => {
    expect(drawnRow(nexts), `nexts ${JSON.stringify(nexts)}: nodes from the left`).toEqual(row);
    expect(goingBack(nexts), 'only the last node’s arrow goes back').toEqual([row[row.length - 1]]);
  });

  it('closing a list leaves its nodes where they were', () => {
    expect(placesOf([1, 2, 0]), '0 -> 1 -> 2 -> 0, against 0 -> 1 -> 2').toEqual(
      placesOf([1, 2, null])
    );
    expect(placesOf([2, 0, 1]), '2 -> 1 -> 0 -> 2, against 2 -> 1 -> 0').toEqual(
      placesOf([null, 0, 1])
    );
  });

  it('a circle starts at the same node whatever order the heap lists its nodes in', () => {
    // Two links go to a lower address, 2 -> 1 and 3 -> 0, so either could be the last.
    const nexts = [2, 3, 1, 0];
    const places = placesOf(nexts);
    [1, 2, 3].forEach((from) => {
      const order = [0, 1, 2, 3].map((i) => (i + from) % 4);
      expect(placesOf(nexts, order), `0 -> 2 -> 1 -> 3 -> 0, heap in order ${order}`).toEqual(
        places
      );
    });
  });

  it('in every heap of up to 5 nodes, one arrow of each circle goes back and all others go 200 right', () => {
    // (n + 1)^n for each size n.
    expect(HEAPS.length, 'heaps of 1 to 5 nodes').toBe(2 + 9 + 64 + 625 + 7776);
    const problems = problemsIn((nexts) => {
      const places = placesOf(nexts);
      const circle = onCircle(nexts);
      const back = goingBack(nexts);
      const circles = new Set(circle.map((i) => Math.min(...circleOf(nexts, i))));
      // Without the arrows that go back no circle may be left.
      const cut = nexts.map((next, i) => (back.includes(i) ? null : next));
      return [
        ...back.filter((i) => !circle.includes(i)).map((i) => `${i} is on no circle but goes back`),
        ...cut.flatMap((next, i) =>
          next !== null && places[next].x - places[i].x !== 200
            ? [`${i} is not 200 left of ${next}`]
            : []
        ),
        ...onCircle(cut).map((i) => `no arrow goes back on the circle of ${i}`),
        ...(back.length === circles.size
          ? []
          : [`${back.length} go back, ${circles.size} circles`]),
      ];
    });
    expect(problems, 'arrows drawn the wrong way').toEqual([]);
  });

  it('in every heap of up to 5 nodes, nodes keep apart and no arrow going back crosses a node or its names', () => {
    const problems = problemsIn((nexts) => {
      const places = placesOf(nexts);
      const crowded = places.flatMap((a, i) =>
        places.flatMap((b, j) =>
          j > i && Math.abs(a.x - b.x) < 200 && Math.abs(a.y - b.y) < NAMES_BELOW + RADIUS
            ? [`${i} and ${j} are too close`]
            : []
        )
      );
      const crossed = goingBack(nexts).flatMap((i) => {
        const { points } = edgeRoute(places[i], places[nexts[i]!]);
        return points
          .slice(1)
          .flatMap((end, k) =>
            places.flatMap((node, n) =>
              Math.max(points[k].x, end.x) > node.x - RADIUS &&
              Math.min(points[k].x, end.x) < node.x + RADIUS &&
              Math.max(points[k].y, end.y) > node.y - RADIUS &&
              Math.min(points[k].y, end.y) < node.y + NAMES_BELOW
                ? [`the arrow back from ${i} crosses ${n}`]
                : []
            )
          );
      });
      return [...crowded, ...crossed];
    });
    expect(problems, 'nodes too close, or crossed by an arrow going back').toEqual([]);
  });
});
