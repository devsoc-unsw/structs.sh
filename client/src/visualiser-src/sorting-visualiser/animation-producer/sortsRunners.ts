import { Element, Runner } from '@svgdotjs/svg.js';
import GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import { textCy } from '../util/constants';
import { getCx, getX, getY } from '../util/helpers';
import type { BoxedItem } from './SortsAnimationProducer';

export const placeBlock = (value: number, index: number, block: GraphicalSortsElement): void => {
  block.boxTarget.x(getX(index)).y(getY(value));
  block.numberTarget.cx(getCx(index)).cy(textCy);
};

export const placeAndFadeInRunners = (
  value: number,
  index: number,
  block: GraphicalSortsElement
): Runner[] => {
  placeBlock(value, index, block);
  return [
    block.boxTarget.animate().attr({ opacity: 1 }),
    block.numberTarget.animate().attr({ opacity: 1 }),
  ];
};

export const holdRunner = (element: Element): Runner => element.animate();

export const slideRunners = (item: GraphicalSortsElement, index: number): Runner[] => [
  item.boxTarget.animate().x(getX(index)),
  item.numberTarget.animate().cx(getCx(index)),
];

export const swapRunners = (
  from: GraphicalSortsElement,
  fromIndex: number,
  to: GraphicalSortsElement,
  toIndex: number
): Runner[] => [...slideRunners(from, toIndex), ...slideRunners(to, fromIndex)];

export const highlightItemRunners = (
  item: BoxedItem,
  color: string,
  labelColor: string = color,
  strokeColor: string = color
): Runner[] => [
  item.boxTarget.animate(1).attr({ stroke: strokeColor }),
  item.boxTarget.animate(1).attr({ fill: color }),
  item.numberTarget.animate(1).attr({ fill: labelColor }),
  holdRunner(item.boxTarget),
];
