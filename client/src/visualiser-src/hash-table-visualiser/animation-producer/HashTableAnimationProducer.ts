import { Runner, type Element } from '@svgdotjs/svg.js';
import type { HashOp, HashSlot, HashStep } from '@/Services/challenges/challenges';
import AnimationProducer, { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import {
  HashTableView,
  TOMBSTONE_TEXT_OPACITY,
  addValueText,
} from '../data-structure/HashTableCanvas';
import { stepBanner } from '../util/bannerText';
import { FADE_MS, SLIDE_MS, pointerPoints, slotBounds, tableBounds } from '../util/layout';
import { lineForStep, snippetFor } from '../util/stepLines';
import {
  INITIAL_VISUAL_STATE,
  advanceVisualState,
  type HighlightRole,
  type PointerTransition,
  type SlotVisualRole,
  type TableVisualState,
  type WrapTransition,
} from '../util/visualState';

type SlotMutation = { status: 'none' } | { status: 'replaced'; index: number };

const colorForRole = (role: HighlightRole): string => {
  switch (role) {
    case 'probe':
      return canvasTheme.compare;
    case 'success':
      return canvasTheme.accent;
    case 'danger':
      return canvasTheme.danger;
    default:
      return role satisfies never;
  }
};

/** Plays one operation's `HashStep` log over a drawn table, one timestamped step per entry. */
export default class HashTableAnimationProducer extends AnimationProducer {
  private visual: TableVisualState = INITIAL_VISUAL_STATE;

  private focusBox: DrawingBounds = tableBounds();

  private currentStatus: string | null = null;

  public constructor(
    private readonly view: HashTableView,
    private readonly op: HashOp
  ) {
    super();
    this.renderCode(snippetFor(op.kind));
  }

  protected get counter(): number {
    return this.visual.probes;
  }

  protected get stepBounds(): DrawingBounds {
    return tableBounds();
  }

  protected get stepFocus(): DrawingBounds | null {
    return this.focusBox;
  }

  protected get stepStatus(): string | null {
    return this.currentStatus;
  }

  /** Adds one timestamped sequence per step in `steps`. */
  public playSteps(steps: readonly HashStep[]): void {
    steps.forEach((step) => this.playStep(step));
  }

  private playStep(step: HashStep): void {
    const prevLastProbed =
      this.visual.lastProbed.status === 'probed' ? this.visual.lastProbed.slot : null;
    const { next, pointerTransition, wrapTransition, slotChanges } = advanceVisualState(
      this.visual,
      step
    );
    this.visual = next;

    this.currentStatus = stepBanner(this.op.key, next.start, next.probes, step);
    this.highlightCode(lineForStep(this.op.kind, step, prevLastProbed));
    this.addSequenceAnimation(new Runner(FADE_MS));
    this.applyWrapTransition(wrapTransition);
    const mutation = this.changeSlot(step);
    slotChanges.forEach(({ index, prev, next: nextRole }) =>
      this.applySlotRole(
        index,
        prev,
        nextRole,
        mutation.status === 'replaced' && mutation.index === index
      )
    );
    this.applyPointerTransition(pointerTransition);
    this.focusBox =
      next.pointer.status === 'shown' ? slotBounds(next.pointer.index) : tableBounds();
    this.finishSequence(true);
  }

  private fade(element: Element, opacity: number): void {
    this.addSequenceAnimation(element.animate(FADE_MS).attr({ opacity }));
  }

  private hideImmediate(element: Element): void {
    this.addSequenceAnimation(element.animate(1).attr({ opacity: 0 }));
  }

  private applyWrapTransition(transition: WrapTransition): void {
    switch (transition) {
      case 'unchanged':
        return;
      case 'show':
        this.fade(this.view.wrap, 1);
        return;
      case 'hide':
        this.fade(this.view.wrap, 0);
        return;
      default:
        transition satisfies never;
    }
  }

  private applySlotRole(
    index: number,
    prev: SlotVisualRole,
    next: SlotVisualRole,
    replacedHere: boolean
  ): void {
    const slot = this.view.slots[index];
    switch (next.kind) {
      case 'active': {
        const color = colorForRole(next.role);
        if (prev.kind === 'target') this.hideImmediate(slot.targetHighlight);
        if (prev.kind !== 'active' || prev.role !== next.role) {
          this.addSequenceAnimation(slot.highlight.animate(1).attr({ fill: color, opacity: 1 }));
          this.addSequenceAnimation(
            slot.indexLabel.animate(1).attr({ fill: color, 'font-weight': 700 })
          );
        }
        if (!replacedHere && prev.kind === 'idle') {
          this.addSequenceAnimation(
            slot.value.animate(1).attr({ fill: canvasTheme.onAccent, 'fill-opacity': 1 })
          );
        }
        return;
      }
      case 'target': {
        if (prev.kind === 'target') return;
        if (prev.kind === 'active') this.hideImmediate(slot.highlight);
        this.addSequenceAnimation(slot.targetHighlight.animate(1).attr({ opacity: 1 }));
        this.addSequenceAnimation(
          slot.indexLabel.animate(1).attr({ fill: canvasTheme.pointer, 'font-weight': 700 })
        );
        if (prev.kind === 'idle') {
          this.addSequenceAnimation(
            slot.value.animate(1).attr({ fill: canvasTheme.onAccent, 'fill-opacity': 1 })
          );
        }
        return;
      }
      case 'idle': {
        if (prev.kind === 'idle') return;
        if (prev.kind === 'active') this.hideImmediate(slot.highlight);
        if (prev.kind === 'target') this.hideImmediate(slot.targetHighlight);
        this.addSequenceAnimation(
          slot.indexLabel.animate(1).attr({ fill: canvasTheme.ink, 'font-weight': 400 })
        );
        this.addSequenceAnimation(
          slot.value.animate(1).attr({
            fill: canvasTheme.ink,
            'fill-opacity': slot.slotKind === 'tombstone' ? TOMBSTONE_TEXT_OPACITY : 1,
          })
        );
        return;
      }
      default:
        next satisfies never;
    }
  }

  private applyPointerTransition(transition: PointerTransition): void {
    const { pointer } = this.view;
    switch (transition.kind) {
      case 'none':
        return;
      case 'hide':
        this.hideImmediate(pointer);
        return;
      case 'appear':
      case 'snap':
        this.addSequenceAnimation(pointer.animate(1).plot(pointerPoints(transition.index)));
        this.addSequenceAnimation(
          pointer.animate(1).attr({ fill: colorForRole(transition.role), opacity: 1 })
        );
        return;
      case 'recolor':
        this.addSequenceAnimation(pointer.animate(1).attr({ fill: colorForRole(transition.role) }));
        return;
      case 'slide':
        this.addSequenceAnimation(pointer.animate(SLIDE_MS).plot(pointerPoints(transition.index)));
        if (transition.colorChanged) {
          this.addSequenceAnimation(
            pointer.animate(1).attr({ fill: colorForRole(transition.role) })
          );
        }
        return;
      default:
        transition satisfies never;
    }
  }

  private replaceValue(index: number, slot: HashSlot): void {
    const view = this.view.slots[index];
    view.slotKind = slot.kind;
    const next = addValueText(view.group, index, slot, true);
    this.hideImmediate(view.value);
    this.fade(next, 1);
    view.value = next;
  }

  private changeSlot(step: HashStep): SlotMutation {
    if (step.kind === 'place') {
      this.replaceValue(step.index, { kind: 'occupied', key: step.key });
      if (step.replacedTombstone) this.setTombstoneBorder(step.index, false);
      return { status: 'replaced', index: step.index };
    }
    if (step.kind === 'markTombstone') {
      this.replaceValue(step.index, { kind: 'tombstone' });
      this.setTombstoneBorder(step.index, true);
      return { status: 'replaced', index: step.index };
    }
    return { status: 'none' };
  }

  private setTombstoneBorder(index: number, tombstone: boolean): void {
    const view = this.view.slots[index];
    this.fade(view.dashedBorder, tombstone ? 1 : 0);
    this.fade(view.solidBorder, tombstone ? 0 : 1);
  }
}
