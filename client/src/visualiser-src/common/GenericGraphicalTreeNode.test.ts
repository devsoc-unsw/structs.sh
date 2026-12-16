// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import { resetCanvases } from '@/test/hashTableVisualiser';
import { setUpParityEnvironment } from '@/test/sortingParity';
import type GenericGraphicalTreeNode from './GenericGraphicalTreeNode';

setUpParityEnvironment();
beforeEach(resetCanvases);

const EDGE_PARTS = [
  'leftLineTarget',
  'rightLineTarget',
  'leftArrowTarget',
  'rightArrowTarget',
] as const;
const parts = (node: GenericGraphicalTreeNode) =>
  Object.fromEntries(EDGE_PARTS.map((part) => [part, node[part]]));

describe('swapEdges', () => {
  it('trades the two nodes’ edge lines and arrowheads', () => {
    const a = GraphicalBSTNode.from(10);
    const b = GraphicalBSTNode.from(20);
    const [aParts, bParts] = [parts(a), parts(b)];
    a.swapEdges(b);
    EDGE_PARTS.forEach((part) => {
      expect(
        a[part] === bParts[part],
        `from(10).swapEdges(from(20)): node 10's ${part} should be node 20's old ${part}`
      ).toBe(true);
      expect(
        b[part] === aParts[part],
        `from(10).swapEdges(from(20)): node 20's ${part} should be node 10's old ${part}`
      ).toBe(true);
    });
  });

  it('keeps each node’s circle, label, value, position and links', () => {
    const a = GraphicalBSTNode.from(10);
    const b = GraphicalBSTNode.from(20);
    const child = GraphicalBSTNode.from(5);
    a.left = child;
    [a.x, a.y, b.x, b.y] = [100, 50, 200, 125];
    const keep = (n: GenericGraphicalTreeNode) => ({
      nodeTarget: n.nodeTarget,
      textTarget: n.textTarget,
      value: n.value,
      x: n.x,
      y: n.y,
      left: n.left,
      right: n.right,
    });
    const [aBefore, bBefore] = [keep(a), keep(b)];
    a.swapEdges(b);
    expect(
      keep(a),
      'node 10 after swapEdges: circle, label, value, x/y and links unchanged'
    ).toEqual(aBefore);
    expect(
      keep(b),
      'node 20 after swapEdges: circle, label, value, x/y and links unchanged'
    ).toEqual(bBefore);
  });

  it('each line still ends in the arrowhead its node now holds', () => {
    const a = GraphicalBSTNode.from(10);
    const b = GraphicalBSTNode.from(20);
    a.swapEdges(b);
    [
      { node: a, name: 'node 10' },
      { node: b, name: 'node 20' },
    ].forEach(({ node, name }) => {
      (['left', 'right'] as const).forEach((side) => {
        const line = node[`${side}LineTarget`].node;
        const arrow = node[`${side}ArrowTarget`].node;
        expect(
          line.getAttribute('marker-end')?.includes(`#${arrow.id}`),
          `${name} after swapEdges: ${side} line marker-end ${line.getAttribute('marker-end')} should point at its ${side}ArrowTarget #${arrow.id}`
        ).toBe(true);
      });
    });
  });
});
