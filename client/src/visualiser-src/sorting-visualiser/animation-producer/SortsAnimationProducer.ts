import { Polygon, Rect, Svg, Text } from '@svgdotjs/svg.js';
import AnimationProducer from '../../common/AnimationProducer';
import GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import { boxWidth } from '../util/constants';
import { getCx, getX } from '../util/helpers';

/** Anything drawn as a box with a label in it, such as a sorting bar or a hash table bucket. */
export interface BoxedItem {
  boxTarget: Rect;
  numberTarget: Text;
}

export default class SortsAnimationProducer extends AnimationProducer {
  public highlightItem(
    item: BoxedItem,
    color: string,
    labelColor: string = color,
    strokeColor: string = color
  ) {
    this.addSequenceAnimation(item.boxTarget.animate(1).attr({ stroke: strokeColor }));
    this.addSequenceAnimation(item.boxTarget.animate(1).attr({ fill: color }));
    this.addSequenceAnimation(item.numberTarget.animate(1).attr({ fill: labelColor }));
    this.addSequenceAnimation(item.boxTarget.animate());
  }

  public highlightBoxes(array: BoxedItem[], colour: string, labelColour: string = colour) {
    array.forEach((x) => {
      this.highlightItem(x, colour, labelColour);
    });
  }

  public initialisePointer(pointer: Polygon | Svg, index: number, colour: string) {
    this.addSequenceAnimation(pointer.animate(300).x(getX(index) + +boxWidth / 2 - 5));
    this.addSequenceAnimation(pointer.animate(300).attr({ fill: colour }));
    this.addSequenceAnimation(pointer.animate(300).attr({ opacity: 1 }));
  }

  public movePointer(pointer: Polygon | Svg, index: number) {
    this.addSequenceAnimation(pointer.animate(300).x(getX(index) + +boxWidth / 2 - 5));
    this.addSequenceAnimation(pointer.animate(300).attr({ opacity: 1 }));
  }

  public highlightPointer(pointer: Polygon | Svg, colour: string) {
    this.addSequenceAnimation(pointer.animate(300).attr({ fill: colour }));
    this.finishSequence(false);
  }

  public hidePointers(...pointers: Polygon[]) {
    pointers.forEach((pointer) => {
      this.addSequenceAnimation(pointer.animate(300).attr({ opacity: 0 }));
    });
    this.finishSequence(false);
  }

  public swap(
    from: GraphicalSortsElement,
    fromIndex: number,
    to: GraphicalSortsElement,
    toIndex: number
  ) {
    const xFrom = getX(fromIndex);
    const cxFrom = getCx(fromIndex);
    const xTo = getX(toIndex);
    const cxTo = getCx(toIndex);

    this.addSequenceAnimation(from.boxTarget.animate().x(xTo));
    this.addSequenceAnimation(from.numberTarget.animate().cx(cxTo));
    this.addSequenceAnimation(to.boxTarget.animate().x(xFrom));
    this.addSequenceAnimation(to.numberTarget.animate().cx(cxFrom));
  }
}
