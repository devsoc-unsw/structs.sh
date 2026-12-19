import BSTAnimationProducer from '../../binary-search-tree-visualiser/animation-producer/BSTAnimationProducer';
import type { DrawingBounds } from '../../common/AnimationProducer';
import { unionBounds } from '../../common/bounds';
import { actualNodeDiameter } from '../../common/constants';
import type { NodeDrawing } from '../../common/GenericGraphicalTreeNode';

export default class GraphAnimationProducer extends BSTAnimationProducer {
  public constructor(code: string) {
    super();
    this.renderCode(code);
  }

  public applyLayout(nodes: Iterable<NodeDrawing>, added?: NodeDrawing): void {
    const radius = actualNodeDiameter / 2;
    let bounds: DrawingBounds | null = null;
    Array.from(nodes).forEach((node) => {
      const { x, y } = node;
      bounds = unionBounds(bounds, {
        x: x - radius,
        y: y - radius,
        width: actualNodeDiameter,
        height: actualNodeDiameter,
      });
      if (node === added) this.createNode(node);
      else this.updateNode(node, x, y);
    });
    this.setTargetBounds(bounds);
  }
}
