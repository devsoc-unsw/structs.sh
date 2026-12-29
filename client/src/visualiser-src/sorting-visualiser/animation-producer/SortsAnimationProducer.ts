import { Polygon, Rect, Svg, Text } from '@svgdotjs/svg.js';
import AnimationProducer, { type DrawingBounds } from '../../common/AnimationProducer';
import GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import { boxWidth } from '../util/constants';
import { getX } from '../util/helpers';
import { highlightItemRunners, swapRunners } from './sortsRunners';

/** Anything drawn as a box with a label in it, such as a sorting bar or a hash table bucket. */
export interface BoxedItem {
  boxTarget: Rect;
  numberTarget: Text;
}

export default class SortsAnimationProducer extends AnimationProducer {
  private targetBounds: DrawingBounds | null = null;

  /** Records the drawing bounds upcoming steps need visible so the stage can zoom out first. */
  public setTargetBounds(bounds: DrawingBounds | null): void {
    this.targetBounds = bounds;
  }

  protected get stepBounds(): DrawingBounds | null {
    return this.targetBounds;
  }

  public highlightItem(
    item: BoxedItem,
    color: string,
    labelColor: string = color,
    strokeColor: string = color
  ) {
    highlightItemRunners(item, color, labelColor, strokeColor).forEach((runner) =>
      this.addSequenceAnimation(runner)
    );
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
    swapRunners(from, fromIndex, to, toIndex).forEach((runner) =>
      this.addSequenceAnimation(runner)
    );
  }
}
