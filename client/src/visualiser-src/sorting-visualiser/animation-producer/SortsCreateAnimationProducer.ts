import GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import SortsAnimationProducer from './SortsAnimationProducer';
import { placeAndFadeInRunners } from './sortsRunners';

export default class SortsCreateAnimationProducer extends SortsAnimationProducer {
  public addBlock(value: number, length: number, newBlock: GraphicalSortsElement) {
    placeAndFadeInRunners(value, length, newBlock);
  }
}
