import { Line, Marker } from '@svgdotjs/svg.js';
import type { NodeDrawing } from '../../common/GenericGraphicalTreeNode';
import { lineDiffY } from '../../common/settings';
import { getPointerStartEndCoordinates } from '../../common/helpers';
import AnimationProducer, { DrawingBounds } from '../../common/AnimationProducer';
import GraphicalBSTNode from '../data-structure/GraphicalBSTNode';
import { canvasTheme } from '../../common/canvasTheme';

const DEFAULT_STUB_X = 32;

export default class BSTAnimationProducer extends AnimationProducer {
  private targetBounds: DrawingBounds | null = null;

  /** Records the tree bounds upcoming steps need visible so the stage can zoom out before drawing. */
  public setTargetBounds(bounds: DrawingBounds | null): void {
    this.targetBounds = bounds;
  }

  protected get stepBounds(): DrawingBounds | null {
    return this.targetBounds;
  }

  public highlightNode(node: NodeDrawing, colour: string = canvasTheme.accent): void {
    this.addSequenceAnimation(node.nodeTarget.animate(500).attr({ fill: colour, stroke: colour }));

    this.addSequenceAnimation(
      node.textTarget.animate(500).attr({
        fill: canvasTheme.onAccent,
      })
    );
  }

  public halfHighlightNode(node: GraphicalBSTNode): void {
    this.addSequenceAnimation(
      node.nodeTarget.animate(500).attr({
        stroke: canvasTheme.accent,
      })
    );

    this.addSequenceAnimation(
      node.textTarget.animate(500).attr({
        fill: canvasTheme.accent,
      })
    );
  }

  public halfHighlightNodeRed(node: GraphicalBSTNode): void {
    this.addSequenceAnimation(
      node.nodeTarget.animate(500).attr({
        stroke: canvasTheme.danger,
      })
    );

    this.addSequenceAnimation(
      node.textTarget.animate(500).attr({
        fill: canvasTheme.danger,
      })
    );
  }

  public highlightLine(
    lineTarget: Line,
    arrowTarget?: Marker,
    create = false,
    colour: string = canvasTheme.accent
  ): void {
    if (lineTarget == null) return;
    const shown = create ? { opacity: 1 } : {};
    this.addSequenceAnimation(lineTarget.animate(500).attr({ stroke: colour, ...shown }));
    if (arrowTarget) {
      this.addSequenceAnimation(arrowTarget.animate(500).attr({ fill: colour, ...shown }));
    }
  }

  public createNode(node: NodeDrawing, highlight = false): void {
    node.nodeTarget.cx(node.x).cy(node.y);
    node.textTarget.cx(node.x).cy(node.y);
    const colour = highlight ? { fill: canvasTheme.accent, stroke: canvasTheme.accent } : {};
    const text = highlight ? { fill: canvasTheme.onAccent } : {};
    this.addSequenceAnimation(node.nodeTarget.animate(400).attr({ opacity: 1, ...colour }));
    this.addSequenceAnimation(node.textTarget.animate(400).attr({ opacity: 1, ...text }));
  }

  public updateBST(root: GraphicalBSTNode): void {
    this.updateNodesRecursive(root);
    this.updateLinesRecursive(root);
  }

  public updateNodesRecursive(node: GraphicalBSTNode | null): void {
    if (node === null) {
      return;
    }

    this.updateNode(node, node.x, node.y);
    this.updateNodesRecursive(node.left);
    this.updateNodesRecursive(node.right);
  }

  public updateNode(node: NodeDrawing, newX: number, newY: number): void {
    this.addSequenceAnimation(node.nodeTarget.animate(400).cx(newX).cy(newY));

    this.addSequenceAnimation(node.textTarget.animate(400).cx(newX).cy(newY));
  }

  public updateLinesRecursive(node: GraphicalBSTNode | null): void {
    if (node === null) {
      return;
    }

    this.updateNodeLines(node);
    this.updateLinesRecursive(node.left);
    this.updateLinesRecursive(node.right);
  }

  public updateNodeLines(node: GraphicalBSTNode): void {
    const [lx, ly] = BSTAnimationProducer.childCoords(node, 'left');
    const [rx, ry] = BSTAnimationProducer.childCoords(node, 'right');

    this.updateLine(node.leftLineTarget, node, { x: lx, y: ly });
    this.updateLine(node.rightLineTarget, node, { x: rx, y: ry });
  }

  public updateLine(
    line: Line,
    from: Pick<NodeDrawing, 'x' | 'y'>,
    to: Pick<NodeDrawing, 'x' | 'y'>,
    withArrow = true
  ): void {
    const points = getPointerStartEndCoordinates(from.x, from.y, to.x, to.y, withArrow);
    this.addSequenceAnimation(line.animate(400).plot(points));
  }

  /** Target endpoint for a node's left or right edge: its child's position, or a short stub when absent. */
  public static childCoords(node: GraphicalBSTNode, side: 'left' | 'right'): [number, number] {
    const child = node[side];
    if (child !== null) return [child.x, child.y];
    return [node.x + (side === 'left' ? -DEFAULT_STUB_X : DEFAULT_STUB_X), node.y + lineDiffY];
  }

  public unhighlightBST(root: GraphicalBSTNode): void {
    this.unhighlightLinesRecursive(root);
    this.unhighlightNodesRecursive(root);
  }

  public unhighlightLinesRecursive(node: GraphicalBSTNode | null): void {
    if (node === null) {
      return;
    }

    this.unhighlightLine(node.leftLineTarget, node.leftArrowTarget);
    this.unhighlightLine(node.rightLineTarget, node.rightArrowTarget);
    this.unhighlightLinesRecursive(node.left);
    this.unhighlightLinesRecursive(node.right);
  }

  public unhighlightLine(lineTarget: Line, arrowTarget?: Marker): void {
    this.highlightLine(lineTarget, arrowTarget, false, canvasTheme.ink);
  }

  public unhighlightNodesRecursive(node: GraphicalBSTNode | null): void {
    if (node === null) {
      return;
    }

    this.unhighlightNode(node);
    this.unhighlightNodesRecursive(node.left);
    this.unhighlightNodesRecursive(node.right);
  }

  public updateAndUnhighlightBST(
    root: GraphicalBSTNode,
    unhighlightRoot: GraphicalBSTNode = root
  ): void {
    this.updateNodesRecursive(root);
    this.updateLinesRecursive(root);
    this.unhighlightLinesRecursive(unhighlightRoot);
    this.unhighlightNodesRecursive(unhighlightRoot);
  }

  public unhighlightNode(node: NodeDrawing): void {
    this.addSequenceAnimation(
      node.nodeTarget.animate(500).attr({
        fill: canvasTheme.nodeFill,
        stroke: canvasTheme.ink,
      })
    );

    this.addSequenceAnimation(
      node.textTarget.animate(500).attr({
        fill: canvasTheme.ink,
      })
    );
  }

  public movePointerToNewRootRightChild(
    oldRoot: GraphicalBSTNode,
    newRoot: GraphicalBSTNode
  ): void {
    this.addSequenceAnimation(
      oldRoot.leftLineTarget
        .animate(400)
        .plot(
          getPointerStartEndCoordinates(oldRoot.x, oldRoot.y, newRoot.right!.x, newRoot.right!.y)
        )
    );
  }

  public movePointerToNewRootLeftChild(oldRoot: GraphicalBSTNode, newRoot: GraphicalBSTNode): void {
    this.addSequenceAnimation(
      oldRoot.rightLineTarget
        .animate(400)
        .plot(getPointerStartEndCoordinates(oldRoot.x, oldRoot.y, newRoot.left!.x, newRoot.left!.y))
    );
  }

  public moveRightPointerToOldRoot(oldRoot: GraphicalBSTNode, newRoot: GraphicalBSTNode): void {
    this.addSequenceAnimation(
      newRoot.rightLineTarget
        .animate(400)
        .plot(getPointerStartEndCoordinates(newRoot.x, newRoot.y, oldRoot.x, oldRoot.y))
    );
  }

  public moveLeftPointerToOldRoot(oldRoot: GraphicalBSTNode, newRoot: GraphicalBSTNode): void {
    this.addSequenceAnimation(
      newRoot.leftLineTarget
        .animate(400)
        .plot(getPointerStartEndCoordinates(newRoot.x, newRoot.y, oldRoot.x, oldRoot.y))
    );
  }

  /** Fades `node` and its own edges out and, when asked, the edge from `parent` to it. */
  public freeNode(
    node: NodeDrawing | GraphicalBSTNode,
    parent: GraphicalBSTNode | null = null,
    shouldHideParentPointer = false
  ): void {
    if (parent !== null && shouldHideParentPointer) {
      const parentLine = node === parent.left ? parent.leftLineTarget : parent.rightLineTarget;
      this.addSequenceAnimation(parentLine.animate().attr({ opacity: 0 }));
    }
    const targets: (NodeDrawing['nodeTarget'] | NodeDrawing['textTarget'] | Line | Marker)[] = [
      node.nodeTarget,
      node.textTarget,
    ];
    if ('leftLineTarget' in node) {
      targets.push(
        node.leftLineTarget,
        node.leftArrowTarget,
        node.rightLineTarget,
        node.rightArrowTarget
      );
    }
    targets.forEach((target) => this.addSequenceAnimation(target.animate().attr({ opacity: 0 })));
  }

  public hideLine(line: Line): void {
    this.addSequenceAnimation(
      line.animate(400).attr({
        opacity: 0,
      })
    );
  }

  public showLine(line: Line): void {
    this.addSequenceAnimation(
      line.animate(400).attr({
        opacity: 1,
      })
    );
  }

  public assignNewRootRightPointerToOldRoot(
    oldRoot: GraphicalBSTNode,
    newRoot: GraphicalBSTNode
  ): void {
    this.addSequenceAnimation(
      newRoot.rightLineTarget
        .animate(1)
        .plot(getPointerStartEndCoordinates(newRoot.x, newRoot.y, oldRoot.x, oldRoot.y))
    );
    this.finishSequence(false);
    this.showLine(newRoot.rightLineTarget);
  }

  public assignNewRootLeftPointerToOldRoot(
    oldRoot: GraphicalBSTNode,
    newRoot: GraphicalBSTNode
  ): void {
    this.addSequenceAnimation(
      newRoot.leftLineTarget
        .animate(1)
        .plot(getPointerStartEndCoordinates(newRoot.x, newRoot.y, oldRoot.x, oldRoot.y))
    );
    this.finishSequence(false);
    this.showLine(newRoot.leftLineTarget);
  }
}
