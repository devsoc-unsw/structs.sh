import { Addr } from '../../../Types/programState';
import { LinkedListNode } from './linkedListHeap';

/** The nodes of each circle, each followed by its next. Every next is a node or NULL. */
function findCircles(nodesByUid: Map<Addr, LinkedListNode>): LinkedListNode[][] {
  const circles: LinkedListNode[][] = [];
  const seen = new Set<Addr>();
  nodesByUid.forEach((start) => {
    const path: LinkedListNode[] = [];
    let node: LinkedListNode | undefined = start;
    while (node && !seen.has(node.uid)) {
      seen.add(node.uid);
      path.push(node);
      node = nodesByUid.get(node.next);
    }
    const back = node ? path.indexOf(node) : -1;
    if (back >= 0) circles.push(path.slice(back));
  });
  return circles;
}

/**
 * The node a circle is drawn to end at. A list usually grows at one end, so its
 * nodes' addresses run one way and turn round at the link that closes it. That
 * link also stays the same while variables walk along the list, so the drawing
 * stays put.
 */
function lastOf(circle: LinkedListNode[]): LinkedListNode {
  const goesUp = (node: LinkedListNode) => Number(node.next) > Number(node.uid);
  const up = circle.filter(goesUp);
  const down = circle.filter((node) => !goesUp(node));
  const turns = up.length > 0 && up.length < down.length ? up : down;
  // The heap's order changes with the variables, so of several turns take the lowest address.
  return turns.reduce((a, b) => (Number(b.uid) < Number(a.uid) ? b : a));
}

/**
 * The nodes with the last node of each circle ending its list, so that the list
 * can be laid out like any other, and the uids of the nodes on a circle.
 */
export function openCircles(nodesByUid: Map<Addr, LinkedListNode>): {
  opened: Map<Addr, LinkedListNode>;
  onCircle: Set<Addr>;
} {
  const opened = new Map(nodesByUid);
  const onCircle = new Set<Addr>();
  findCircles(nodesByUid).forEach((circle) => {
    circle.forEach((node) => onCircle.add(node.uid));
    const last = lastOf(circle);
    opened.set(last.uid, { ...last, next: '0x0' });
  });
  return { opened, onCircle };
}
