// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import AVLAnimationProducer from '@/visualiser-src/avl-tree-visualiser/animation-producer/AVLAnimationProducer';
import type GenericGraphicalTreeNode from '@/visualiser-src/common/GenericGraphicalTreeNode';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { resetCanvases } from '@/test/hashTableVisualiser';
import { setUpParityEnvironment } from '@/test/sortingParity';
import GraphicalBSTNode from '../data-structure/GraphicalBSTNode';
import BSTAnimationProducer from './BSTAnimationProducer';
import BSTDeleteAnimationProducer from './BSTDeleteAnimationProducer';
import BSTInsertAnimationProducer from './BSTInsertAnimationProducer';

setUpParityEnvironment();
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});
afterEach(() => setCanvasTheme());

const opacity = (el: { node: Element }) => {
  const value = el.node.getAttribute('opacity');
  return value === null ? 1 : Number(value);
};

const shownNode = (key: number) => {
  const node = GraphicalBSTNode.from(key);
  [node.nodeTarget, node.textTarget, node.leftLineTarget, node.rightLineTarget].forEach((el) =>
    el.attr({ opacity: 1 })
  );
  [node.leftArrowTarget, node.rightArrowTarget].forEach((el) => el.attr({ opacity: 1 }));
  return node;
};

const PARTS = [
  'nodeTarget',
  'textTarget',
  'leftLineTarget',
  'leftArrowTarget',
  'rightLineTarget',
  'rightArrowTarget',
] as const;
const opacities = (node: GenericGraphicalTreeNode) =>
  Object.fromEntries(PARTS.map((part) => [part, opacity(node[part])]));

const playToEnd = (producer: BSTAnimationProducer) => {
  producer.finishSequence();
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  controller.seekTime(controller.duration);
};

const PRODUCERS = [
  { name: 'BSTAnimationProducer', make: () => new BSTAnimationProducer() },
  { name: 'BSTInsertAnimationProducer', make: () => new BSTInsertAnimationProducer() },
  { name: 'BSTDeleteAnimationProducer', make: () => new BSTDeleteAnimationProducer() },
  { name: 'AVLAnimationProducer', make: () => new AVLAnimationProducer() },
];
const HIDDEN = Object.fromEntries(PARTS.map((part) => [part, 0]));
const SHOWN = Object.fromEntries(PARTS.map((part) => [part, 1]));

describe('freeNode', () => {
  it.each(PRODUCERS)(
    '$name: freeNode(node, null, false) fades the node and its edges over 400 ms',
    ({ name, make }) => {
      const producer = make();
      const node = shownNode(7);
      producer.freeNode(node, null, false);
      const durations = producer.currentSequence.map((r) => r.duration());
      expect(
        durations,
        `new ${name}().freeNode(from(7), null, false): six runners (circle, label, two edges, two arrowheads) at svg.js's default 400 ms`
      ).toEqual(Array(6).fill(400));
      playToEnd(producer);
      expect(opacities(node), `${name}.freeNode(from(7), null, false), played: opacities`).toEqual(
        HIDDEN
      );
    }
  );

  it.each(
    PRODUCERS.flatMap((p) =>
      (['left', 'right'] as const).flatMap((side) =>
        [true, false].map((hide) => ({ ...p, side, hide }))
      )
    )
  )(
    '$name: freeNode of the $side child, shouldHideParentPointer $hide',
    ({ name, make, side, hide }) => {
      const producer = make();
      const parent = shownNode(50);
      const node = shownNode(side === 'left' ? 30 : 70);
      parent[side] = node;
      producer.freeNode(node, parent, hide);
      playToEnd(producer);
      const call = `new ${name}().freeNode(${side} child, parent 50, ${hide}), played`;
      expect(opacities(node), `${call}: the freed node's opacities`).toEqual(HIDDEN);
      const want = { ...SHOWN, ...(hide ? { [`${side}LineTarget`]: 0 } : {}) };
      expect(
        opacities(parent),
        `${call}: parent's opacities (only its ${side} edge hides, and only when asked)`
      ).toEqual(want);
    }
  );
});

describe('highlightNode', () => {
  it.each(['accent', 'compare', 'pointer', 'danger'] as const)(
    'highlightNode(node, canvasTheme.%s) fills and strokes the circle in it over 500 ms',
    (tone) => {
      const producer = new BSTAnimationProducer();
      const node = shownNode(7);
      producer.highlightNode(node, canvasTheme[tone]);
      const durations = producer.currentSequence.map((r) => r.duration());
      expect(
        durations,
        `highlightNode(from(7), canvasTheme.${tone}): circle and label runners at 500 ms`
      ).toEqual([500, 500]);
      playToEnd(producer);
      const look = {
        fill: node.nodeTarget.node.getAttribute('fill')?.toLowerCase(),
        stroke: node.nodeTarget.node.getAttribute('stroke')?.toLowerCase(),
        label: node.textTarget.node.getAttribute('fill')?.toLowerCase(),
      };
      expect(
        look,
        `light theme: highlightNode(from(7), canvasTheme.${tone}), played: circle fill and stroke ${tone}, label onAccent`
      ).toEqual({
        fill: canvasTheme[tone].toLowerCase(),
        stroke: canvasTheme[tone].toLowerCase(),
        label: canvasTheme.onAccent.toLowerCase(),
      });
    }
  );

  it('highlightNode(node) with no colour still uses the theme accent', () => {
    setCanvasTheme(canvasThemes.dark);
    const producer = new BSTAnimationProducer();
    const node = shownNode(7);
    producer.highlightNode(node);
    playToEnd(producer);
    expect(
      {
        fill: node.nodeTarget.node.getAttribute('fill')?.toLowerCase(),
        stroke: node.nodeTarget.node.getAttribute('stroke')?.toLowerCase(),
      },
      'dark theme: highlightNode(from(7)), played: circle fill and stroke the dark accent'
    ).toEqual({ fill: canvasTheme.accent.toLowerCase(), stroke: canvasTheme.accent.toLowerCase() });
  });
});
