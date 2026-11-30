// @vitest-environment jsdom
import { SVG, type Polygon, type Svg } from '@svgdotjs/svg.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { freshElements } from '@/test/sortingParity';
import { stubSvgLayout } from '@/test/svgLayout';
import { canvasThemes } from '@/visualiser/canvasThemes';
import GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import { boxWidth, textCy } from '../util/constants';
import { getX } from '../util/helpers';
import SortsAnimationProducer from './SortsAnimationProducer';

/**
 * docs/hash-table.md step R, "Small changes to shared code": the pointer methods live on
 * SortsAnimationProducer itself, and highlightItem paints any { boxTarget, numberTarget } item,
 * with an optional stroke colour. Played through VisualiserController and read from the canvas.
 */

stubSvgLayout();

beforeEach(() => {
  freshElements([]);
});

/** Distinct test colours, borrowed from the canvas themes so none is hard-coded. */
const { light, dark } = canvasThemes;
const [RED, GREEN, BLUE, GREY, FIRST, SECOND, WHITE, BLACK] = [
  light.danger,
  light.accent,
  light.pointer,
  light.compare,
  dark.compare,
  dark.pointer,
  light.nodeFill,
  light.ink,
].map((colour) => String(colour).toLowerCase());

const paint = (el: { attr: (name: string) => unknown }, name: 'fill' | 'stroke') =>
  String(el.attr(name) ?? '').toLowerCase();

const play = (producer: SortsAnimationProducer) => {
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  return controller;
};

/** A plain bucket-like item: a rect and a text, not a GraphicalSortsElement. */
const plainItem = () => {
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  return {
    boxTarget: canvas.rect(50, 50).attr({ fill: WHITE, stroke: BLACK }),
    numberTarget: canvas.text('7').attr({ fill: BLACK }),
  };
};

const pointerAt = (pointer: Polygon) => {
  const numbers = String(pointer.attr('points') ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1);
  return {
    x: Math.round(Math.min(...xs) * 100) / 100,
    y: Math.round(Math.min(...ys) * 100) / 100,
    opacity: Number(pointer.attr('opacity') ?? 1),
    fill: paint(pointer, 'fill'),
  };
};

const under = (index: number) => getX(index) + boxWidth / 2 - 5;

describe('SortsAnimationProducer shared parts', () => {
  it('highlightItem paints any { boxTarget, numberTarget } item, with an optional stroke colour', () => {
    const producer = new SortsAnimationProducer();
    const withStroke = plainItem();
    const withoutStroke = plainItem();
    producer.highlightItem(withStroke, RED, GREEN, BLUE);
    producer.finishSequence();
    producer.highlightItem(withoutStroke, RED, GREEN);
    producer.finishSequence();
    const controller = play(producer);
    controller.finish();
    expect(
      {
        fill: paint(withStroke.boxTarget, 'fill'),
        stroke: paint(withStroke.boxTarget, 'stroke'),
        text: paint(withStroke.numberTarget, 'fill'),
      },
      `highlightItem({ boxTarget: rect, numberTarget: text }, '${RED}', '${GREEN}', '${BLUE}') then finish(): box fill, box stroke (the 4th argument), text fill`
    ).toEqual({ fill: RED, stroke: BLUE, text: GREEN });
    expect(
      {
        fill: paint(withoutStroke.boxTarget, 'fill'),
        stroke: paint(withoutStroke.boxTarget, 'stroke'),
        text: paint(withoutStroke.numberTarget, 'fill'),
      },
      `highlightItem(item, '${RED}', '${GREEN}') with no stroke argument: the stroke follows the colour, as sorting has always done`
    ).toEqual({ fill: RED, stroke: RED, text: GREEN });
  });

  it('offers initialisePointer, movePointer, highlightPointer and hidePointers for sorting’s pointer', () => {
    const producer = new SortsAnimationProducer();
    const pointer = GraphicalSortsElement.pointer(0, GREY);
    const other = GraphicalSortsElement.pointer(1, GREY);
    const methods = ['initialisePointer', 'movePointer', 'highlightPointer', 'hidePointers'];
    expect(
      methods.filter(
        (method) => typeof (producer as unknown as Record<string, unknown>)[method] !== 'function'
      ),
      `new SortsAnimationProducer(): pointer methods missing (should move up from SortsQuickAnimationProducer)`
    ).toEqual([]);
    const after = (label: string, call: (step: SortsAnimationProducer) => void) => {
      const step = new SortsAnimationProducer();
      call(step);
      step.finishSequence();
      play(step).finish();
      return { label, pointer: pointerAt(pointer) };
    };
    const seen = [
      after(`initialisePointer(p, 3, '${FIRST}')`, (s) => s.initialisePointer(pointer, 3, FIRST)),
      after('movePointer(p, 7)', (s) => s.movePointer(pointer, 7)),
      after(`highlightPointer(p, '${SECOND}')`, (s) => s.highlightPointer(pointer, SECOND)),
      after('hidePointers(p, q)', (s) => s.hidePointers(pointer, other)),
    ];
    const want = [
      { x: under(3), y: textCy + 15, opacity: 1, fill: FIRST },
      { x: under(7), y: textCy + 15, opacity: 1, fill: FIRST },
      { x: under(7), y: textCy + 15, opacity: 1, fill: SECOND },
      { x: under(7), y: textCy + 15, opacity: 0, fill: SECOND },
    ];
    seen.forEach(({ pointer: got }, i) => {
      expect(
        got,
        `GraphicalSortsElement.pointer(0) then ${seen
          .slice(0, i + 1)
          .map((s) => s.label)
          .join(
            ', '
          )}, each played to the end: pointer x (getX(i) + 20), y (textCy + 15), opacity, fill`
      ).toEqual(want[i]);
    });
  });
});
