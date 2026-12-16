import { Ease, Element, Runner } from '@svgdotjs/svg.js';
import BSTInsertAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTInsertAnimationProducer';
import type GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { unionBounds } from '@/visualiser-src/common/bounds';
import {
  placeAndFadeInRunners,
  highlightItemRunners,
  slideRunners,
  swapRunners,
} from '@/visualiser-src/sorting-visualiser/animation-producer/sortsRunners';
import { HEAP_CAPACITY } from '../util/heapState';
import { type Point, barsOffset, countChangeBounds, restingBounds } from '../util/layout';
import {
  type HeapScene,
  makeBar,
  makeIndexLabel,
  makeNode,
  placeBars,
  plotSlotEdges,
  placeNodesInSlots,
  sceneGroups,
} from '../data-structure/heapScene';

export type HeapTone = 'accent' | 'compare' | 'pointer' | 'danger';

const parentSlot = (index: number): number => Math.floor((index - 1) / 2);

const edgeInto = (scene: HeapScene, index: number) => {
  const parent = scene.nodes[parentSlot(index)];
  return index % 2 === 1 ? parent.leftLineTarget : parent.rightLineTarget;
};

const assertCount = (scene: HeapScene, min: number, max: number, method: string): void => {
  const count = scene.nodes.length;
  if (count < min || count > max) {
    throw new RangeError(`${method} needs ${min} to ${max} keys, the heap has ${count}`);
  }
};

const assertIndex = (scene: HeapScene, index: number): void => {
  if (!Number.isInteger(index) || index < 0 || index >= scene.nodes.length) {
    throw new RangeError(`No key at index ${index} in a heap of ${scene.nodes.length}`);
  }
};

/**
 * Draws each change to a heap with BST's tree motion and sorting's bar motion. Every method adds
 * to the current sequence and keeps the scene's nodes, bars and index labels in array order.
 */
export default class HeapAnimationProducer extends BSTInsertAnimationProducer {
  private sequenceBounds: DrawingBounds | null = null;

  private needInView(bounds: DrawingBounds | null): void {
    this.sequenceBounds = unionBounds(this.sequenceBounds, bounds);
    this.setTargetBounds(this.sequenceBounds);
  }

  public finishSequence(isTimestamped: boolean = true): void {
    super.finishSequence(isTimestamped);
    this.sequenceBounds = null;
    this.setTargetBounds(null);
  }

  private addRunners(runners: readonly Runner[]): void {
    runners.forEach((runner) => this.addSequenceAnimation(runner));
  }

  private fade(targets: readonly Element[], opacity: number): void {
    targets.forEach((target) => this.addSequenceAnimation(target.animate().attr({ opacity })));
  }

  private slideBars(scene: HeapScene, to: Point): void {
    const parts = sceneGroups(scene);
    const from = parts.plannedBarsOffset;
    const ease = new Ease();
    const barsGroup = parts.bars;
    this.addSequenceAnimation(
      barsGroup.animate().during((position: number) => {
        placeBars(barsGroup, {
          x: ease.step(from.x, to.x, position),
          y: ease.step(from.y, to.y, position),
        });
      })
    );
    parts.plannedBarsOffset = to;
  }

  public appendKey(scene: HeapScene, key: number): void {
    assertCount(scene, 0, HEAP_CAPACITY - 1, 'appendKey');
    const parts = sceneGroups(scene);
    const index = scene.nodes.length;
    const node = makeNode(parts.edges, key);
    scene.nodes.push(node);
    placeNodesInSlots(scene.nodes);
    this.createNode(node);
    plotSlotEdges(node, index);
    if (index > 0) this.showLine(edgeInto(scene, index));

    const bar = makeBar(parts.bars, key);
    const label = makeIndexLabel(parts.bars, index);
    scene.bars.push(bar);
    scene.indexLabels.push(label);
    this.addRunners(placeAndFadeInRunners(key, index, bar));
    this.fade([label], 1);

    const from = parts.plannedBarsOffset;
    const to = barsOffset(index + 1);
    this.slideBars(scene, to);
    this.needInView(countChangeBounds(index, index + 1, index, [from, to]));
  }

  /** Lights node and bar `index` in `tone`, or puts both back to rest for `null`. */
  public highlightKey(scene: HeapScene, index: number, tone: HeapTone | null): void {
    assertIndex(scene, index);
    const node = scene.nodes[index];
    const colour = tone === null ? canvasTheme.ink : canvasTheme[tone];
    if (tone === null) this.unhighlightNode(node);
    else this.highlightNode(node, colour);
    this.addRunners(highlightItemRunners(scene.bars[index], colour));
    this.needInView(restingBounds(scene.nodes.length));
  }

  public swapKeys(scene: HeapScene, a: number, b: number): void {
    assertIndex(scene, a);
    assertIndex(scene, b);
    const { nodes, bars } = scene;
    nodes[a].swapEdges(nodes[b]);
    [nodes[a], nodes[b]] = [nodes[b], nodes[a]];
    placeNodesInSlots(nodes);
    this.updateNode(nodes[a], nodes[a].x, nodes[a].y);
    this.updateNode(nodes[b], nodes[b].x, nodes[b].y);

    this.addRunners(swapRunners(bars[a], a, bars[b], b));
    [bars[a], bars[b]] = [bars[b], bars[a]];
    this.needInView(restingBounds(nodes.length));
  }

  private handEdgesOverThenFree(leaving: GraphicalBSTNode, staying: GraphicalBSTNode): void {
    leaving.swapEdges(staying);
    this.freeNode(leaving, null, false);
  }

  public replaceRootWithLast(scene: HeapScene): void {
    assertCount(scene, 2, HEAP_CAPACITY, 'replaceRootWithLast');
    const { nodes, bars, indexLabels } = scene;
    const last = nodes.length - 1;
    const moving = nodes[last];
    this.handEdgesOverThenFree(nodes[0], moving);
    nodes[0] = moving;
    nodes.pop();
    placeNodesInSlots(nodes);
    this.updateNode(moving, moving.x, moving.y);
    this.hideLine(edgeInto(scene, last));

    this.fade([bars[0].boxTarget, bars[0].numberTarget], 0);
    this.addRunners(slideRunners(bars[last], 0));
    bars[0] = bars[last];
    bars.pop();
    const label = indexLabels.pop();
    if (label !== undefined) this.fade([label], 0);

    const parts = sceneGroups(scene);
    const from = parts.plannedBarsOffset;
    const to = barsOffset(last);
    this.slideBars(scene, to);
    this.needInView(countChangeBounds(last + 1, last, last, [from, to]));
  }

  public removeOnlyKey(scene: HeapScene): void {
    assertCount(scene, 1, 1, 'removeOnlyKey');
    this.clearScene(scene);
  }

  public clearScene(scene: HeapScene): void {
    const count = scene.nodes.length;
    scene.nodes.forEach((node) => this.freeNode(node, null, false));
    scene.bars.forEach((bar) => this.fade([bar.boxTarget, bar.numberTarget], 0));
    this.fade(scene.indexLabels, 0);
    scene.nodes.length = 0;
    scene.bars.length = 0;
    scene.indexLabels.length = 0;
    this.needInView(restingBounds(count));
  }
}
