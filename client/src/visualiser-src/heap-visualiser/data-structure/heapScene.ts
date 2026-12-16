import { G, Line, SVG, Svg, Text } from '@svgdotjs/svg.js';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { getPointerStartEndCoordinates } from '@/visualiser-src/common/helpers';
import BSTAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTAnimationProducer';
import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import { placeBlock } from '@/visualiser-src/sorting-visualiser/animation-producer/sortsRunners';
import { textAttributes } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getCx } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { HEAP_CAPACITY } from '../util/heapState';
import { type Point, barsOffset, INDEX_LABEL_Y, treeSlot } from '../util/layout';

/** The drawn heap: one tree node, bar and index label per key, in array order. */
export interface HeapScene {
  nodes: GraphicalBSTNode[];
  bars: GraphicalSortsElement[];
  indexLabels: Text[];
}

interface SceneGroups {
  edges: G;
  bars: G;
  plannedBarsOffset: Point;
}

const groups = new WeakMap<HeapScene, SceneGroups>();

const LAST_PARENT_SLOT = (HEAP_CAPACITY - 1 - 1) / 2;

export const sceneGroups = (scene: HeapScene): SceneGroups => {
  const found = groups.get(scene);
  if (found === undefined) throw new Error('This heap scene was not made by drawHeap');
  return found;
};

export const placeBars = (barsGroup: G, at: Point): void => {
  barsGroup.attr('transform', `translate(${at.x}, ${at.y})`);
};

const plot = (line: Line, from: Point, to: Point): void => {
  const [[x1, y1], [x2, y2]] = getPointerStartEndCoordinates(from.x, from.y, to.x, to.y);
  line.plot(x1, y1, x2, y2);
};

export const plotSlotEdges = (node: GraphicalBSTNode, index: number): void => {
  if (index > LAST_PARENT_SLOT) return;
  const from = treeSlot(index);
  plot(node.leftLineTarget, from, treeSlot(2 * index + 1));
  plot(node.rightLineTarget, from, treeSlot(2 * index + 2));
};

const plotLeafEdgeStubs = (node: GraphicalBSTNode): void => {
  const from = { x: node.x, y: node.y };
  const [lx, ly] = BSTAnimationProducer.childCoords(node, 'left');
  const [rx, ry] = BSTAnimationProducer.childCoords(node, 'right');
  plot(node.leftLineTarget, from, { x: lx, y: ly });
  plot(node.rightLineTarget, from, { x: rx, y: ry });
};

export const placeNodesInSlots = (nodes: readonly GraphicalBSTNode[]): void => {
  nodes.forEach((node, i) => {
    const { x, y } = treeSlot(i);
    node.x = x;
    node.y = y;
    node.left = nodes[2 * i + 1] ?? null;
    node.right = nodes[2 * i + 2] ?? null;
  });
};

export const makeNode = (edges: G, key: number): GraphicalBSTNode => {
  const node = GraphicalBSTNode.from(key);
  edges.add(node.leftLineTarget);
  edges.add(node.rightLineTarget);
  return node;
};

export const makeBar = (barsGroup: G, key: number): GraphicalSortsElement => {
  const bar = GraphicalSortsElement.from(key);
  barsGroup.add(bar.boxTarget);
  barsGroup.add(bar.numberTarget);
  return bar;
};

export const makeIndexLabel = (barsGroup: G, index: number): Text =>
  barsGroup
    .text(String(index))
    .attr(textAttributes)
    .attr({ x: getCx(index), y: INDEX_LABEL_Y });

/** Clears the canvas and draws a heap of `items` (at most 15 keys) at rest, with no animation. */
export const drawHeap = (items: readonly number[]): HeapScene => {
  if (items.length > HEAP_CAPACITY) {
    throw new RangeError(`A heap holds at most ${HEAP_CAPACITY} keys, got ${items.length}`);
  }
  for (let i = 0; i < items.length; i++) {
    if (!(i in items)) throw new RangeError(`items has a hole at index ${i}`);
  }
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  canvas.clear();
  const edges = canvas.group().attr('data-heap-edges', '');
  const nodes = items.map((key) => makeNode(edges, key));
  const barsGroup = canvas.group().attr('data-heap-bars', '');
  const bars = items.map((key) => makeBar(barsGroup, key));
  const indexLabels = items.map((_, i) => makeIndexLabel(barsGroup, i));

  placeNodesInSlots(nodes);
  nodes.forEach((node, i) => {
    node.nodeTarget.cx(node.x).cy(node.y).attr({ opacity: 1 });
    node.textTarget.cx(node.x).cy(node.y).attr({ opacity: 1 });
    if (i > LAST_PARENT_SLOT) plotLeafEdgeStubs(node);
    else plotSlotEdges(node, i);
    node.leftLineTarget.attr({ opacity: node.left === null ? 0 : 1 });
    node.rightLineTarget.attr({ opacity: node.right === null ? 0 : 1 });
  });
  bars.forEach((bar, i) => {
    placeBlock(items[i], i, bar);
    bar.boxTarget.attr({ opacity: 1 });
    bar.numberTarget.attr({ opacity: 1 });
  });
  indexLabels.forEach((label) => label.attr({ opacity: 1 }));

  const restingOffset = barsOffset(Math.max(items.length, 1));
  placeBars(barsGroup, restingOffset);
  const scene: HeapScene = { nodes, bars, indexLabels };
  groups.set(scene, { edges, bars: barsGroup, plannedBarsOffset: restingOffset });
  return scene;
};
