import { Addr } from '../../../Types/programState';
import { openCircles } from './linkedListCircles';
import { LinkedListNode } from './linkedListHeap';
import { UnionFind } from './util/unionFind';

export type Position = { x: number; y: number };

const LINKED_LIST_GAP = 200;
/** Room for a node and up to three names under it. */
const ROW_GAP = 300;
const FIRST_ROW = 50;
/** More room above a circular list, for the arrow back to its first node. */
const ARROW_BACK_GAP = 100;

/**
 * The list's last node, and the nodes pointing at each node. One on a circle
 * comes first, so the circle runs along the top and nothing is above it.
 */
function buildRootedTree(
  linkedList: LinkedListNode[],
  onCircle: Set<Addr>
): [LinkedListNode, Map<Addr, LinkedListNode[]>] {
  const root = linkedList.findLast((node) => node.next === '0x0');
  if (!root) throw new Error('This list has no node with a NULL next, so it has no end');

  const prevNodeMap: Map<Addr, LinkedListNode[]> = new Map();
  linkedList.forEach((node) => {
    if (node.next === '0x0') return;
    if (!prevNodeMap.has(node.next)) {
      prevNodeMap.set(node.next, []);
    }
    if (onCircle.has(node.uid)) prevNodeMap.get(node.next)!.unshift(node);
    else prevNodeMap.get(node.next)!.push(node);
  });

  return [root, prevNodeMap];
}

/**
 * Places a node and all that lead to it, and returns the y of their last row.
 * Each node nothing points at gets a row of its own, from `firstRow` down; any
 * other is level with the middle of the nodes pointing at it. So no two nodes
 * in a column are less than a row apart.
 */
function assignPositions(
  currNode: LinkedListNode,
  prevNodeMap: Map<Addr, LinkedListNode[]>,
  positions: Map<Addr, Position>,
  x: number,
  firstRow: number
): number {
  const prevNodes = prevNodeMap.get(currNode.uid);
  if (!prevNodes) {
    positions.set(currNode.uid, { x, y: firstRow });
    return firstRow;
  }

  let lastRow = firstRow - ROW_GAP;
  let sumOfYs = 0;
  prevNodes.forEach((prevNode) => {
    lastRow = assignPositions(
      prevNode,
      prevNodeMap,
      positions,
      x - LINKED_LIST_GAP,
      lastRow + ROW_GAP
    );
    sumOfYs += positions.get(prevNode.uid)!.y;
  });

  positions.set(currNode.uid, { x, y: sumOfYs / prevNodes.length });
  return lastRow;
}

function findMaxDepth(linkedList: LinkedListNode[]): number {
  const nodesWithNextByUid: Map<Addr, LinkedListNode> = new Map();
  linkedList.forEach((node) => {
    if (node.next !== '0x0') nodesWithNextByUid.set(node.uid, node);
  });

  function dfs(node: LinkedListNode, visited: Set<Addr>): number {
    if (visited.has(node.uid)) return 0;

    visited.add(node.uid);

    const nextNode = nodesWithNextByUid.get(node.next);
    if (!nextNode) return 1;

    return 1 + dfs(nextNode, visited);
  }

  let maximumDepth = 0;
  linkedList.forEach((node) => {
    maximumDepth = Math.max(maximumDepth, dfs(node, new Set()));
  });
  return maximumDepth + 1;
}

function groupLinkedLists(
  linkedList: LinkedListNode[],
  nodesByUid: Map<Addr, LinkedListNode>
): LinkedListNode[][] {
  const unionNodes = new Set<string>();
  linkedList.forEach((node) => {
    unionNodes.add(node.uid);
    if (node.next !== '0x0') {
      unionNodes.add(node.next);
    }
  });
  const unionFind = new UnionFind(unionNodes);

  linkedList.forEach((node) => {
    if (node.next !== '0x0') {
      unionFind.union(node.uid, node.next);
    }
  });

  const groups: LinkedListNode[][] = [];
  unionFind.getGroups().forEach((group) => {
    const linkedListGroupNodes: LinkedListNode[] = [];
    group.forEach((uid) => {
      const node = nodesByUid.get(uid as Addr);
      if (node) linkedListGroupNodes.push(node);
    });
    groups.push(linkedListGroupNodes);
  });
  return groups;
}

/**
 * The nodes with every next that is no drawn node set to NULL. It may point at
 * a freed node, or be what malloc left there; either way the list ends here.
 */
function endListsAtUndrawnNodes(nodesByUid: Map<Addr, LinkedListNode>): Map<Addr, LinkedListNode> {
  const ended: Map<Addr, LinkedListNode> = new Map();
  nodesByUid.forEach((node, uid) => {
    ended.set(uid, nodesByUid.has(node.next) ? node : { ...node, next: '0x0' });
  });
  return ended;
}

/** Where each node is drawn, each group in rows of its own. */
export function layOutLinkedLists(nodesByUid: Map<Addr, LinkedListNode>): Map<Addr, Position> {
  const positions: Map<Addr, Position> = new Map();
  const { opened, onCircle } = openCircles(endListsAtUndrawnNodes(nodesByUid));
  let firstRow = FIRST_ROW;

  groupLinkedLists([...opened.values()], opened).forEach((linkedListGroupNodes) => {
    if (linkedListGroupNodes.length === 0) {
      return;
    }

    const [rootedTree, prevNodeMap] = buildRootedTree(linkedListGroupNodes, onCircle);
    const x = findMaxDepth(linkedListGroupNodes) * LINKED_LIST_GAP;
    if (firstRow > FIRST_ROW && onCircle.has(rootedTree.uid)) firstRow += ARROW_BACK_GAP;
    firstRow = assignPositions(rootedTree, prevNodeMap, positions, x, firstRow) + ROW_GAP;
  });

  return positions;
}
