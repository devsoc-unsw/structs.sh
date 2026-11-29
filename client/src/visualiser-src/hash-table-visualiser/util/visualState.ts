import type { HashSlot, HashStep } from '@/Services/challenges/challenges';
import { isWrapProbe } from './bannerText';

export type HighlightRole = 'probe' | 'success' | 'danger';

export type PointerState =
  | { status: 'hidden' }
  | { status: 'shown'; index: number; role: HighlightRole };

export type TargetState = { status: 'none' } | { status: 'remembered'; index: number };

export type WrapState = 'hidden' | 'shown';

export type LastProbedState = { status: 'none' } | { status: 'probed'; slot: HashSlot };

export type SlotVisualRole =
  | { kind: 'idle' }
  | { kind: 'active'; role: HighlightRole }
  | { kind: 'target' };

export type PointerTransition =
  | { kind: 'none' }
  | { kind: 'hide' }
  | { kind: 'appear'; index: number; role: HighlightRole }
  | { kind: 'recolor'; role: HighlightRole }
  | { kind: 'slide'; index: number; role: HighlightRole; colorChanged: boolean }
  | { kind: 'snap'; index: number; role: HighlightRole };

export type WrapTransition = 'unchanged' | 'show' | 'hide';

export interface TableVisualState {
  readonly start: number;
  readonly probes: number;
  readonly pointer: PointerState;
  readonly target: TargetState;
  readonly wrap: WrapState;
  readonly lastProbed: LastProbedState;
}

export interface SlotRoleChange {
  readonly index: number;
  readonly prev: SlotVisualRole;
  readonly next: SlotVisualRole;
}

export interface VisualStepTransition {
  readonly next: TableVisualState;
  readonly pointerTransition: PointerTransition;
  readonly wrapTransition: WrapTransition;
  readonly slotChanges: readonly SlotRoleChange[];
}

export const INITIAL_VISUAL_STATE: TableVisualState = {
  start: 0,
  probes: 0,
  pointer: { status: 'hidden' },
  target: { status: 'none' },
  wrap: 'hidden',
  lastProbed: { status: 'none' },
};

/** Pointer visibility, slot, and semantic role for one hash-table step. */
export const pointerForStep = (step: HashStep): PointerState => {
  switch (step.kind) {
    case 'computeHash':
    case 'notFound':
    case 'tableFull':
      return { status: 'hidden' };
    case 'probe':
      return { status: 'shown', index: step.index, role: 'probe' };
    case 'place':
    case 'found':
    case 'alreadyPresent':
      return { status: 'shown', index: step.index, role: 'success' };
    case 'markTombstone':
      return { status: 'shown', index: step.index, role: 'danger' };
    default:
      return step satisfies never;
  }
};

/** Remembered DEL reuse target while an insert probes past its first tombstone. */
export const targetForStep = (step: HashStep): TargetState =>
  step.kind === 'probe' && step.firstTombstone !== null && step.firstTombstone !== step.index
    ? { status: 'remembered', index: step.firstTombstone }
    : { status: 'none' };

/** Semantic role rendered in bucket `index` for `state`. */
export const slotRoleAt = (state: TableVisualState, index: number): SlotVisualRole => {
  if (state.pointer.status === 'shown' && state.pointer.index === index) {
    return { kind: 'active', role: state.pointer.role };
  }
  if (state.target.status === 'remembered' && state.target.index === index) {
    return { kind: 'target' };
  }
  return { kind: 'idle' };
};

/** Animation transition for the table-level probe pointer between two states. */
export const transitionPointer = (prev: PointerState, next: PointerState): PointerTransition => {
  switch (prev.status) {
    case 'hidden': {
      switch (next.status) {
        case 'hidden':
          return { kind: 'none' };
        case 'shown':
          return { kind: 'appear', index: next.index, role: next.role };
        default:
          return next satisfies never;
      }
    }
    case 'shown': {
      switch (next.status) {
        case 'hidden':
          return { kind: 'hide' };
        case 'shown': {
          if (next.index === prev.index) {
            return next.role === prev.role
              ? { kind: 'none' }
              : { kind: 'recolor', role: next.role };
          }
          if (next.index === prev.index + 1) {
            return {
              kind: 'slide',
              index: next.index,
              role: next.role,
              colorChanged: next.role !== prev.role,
            };
          }
          return { kind: 'snap', index: next.index, role: next.role };
        }
        default:
          return next satisfies never;
      }
    }
    default:
      return prev satisfies never;
  }
};

const transitionWrap = (prev: WrapState, next: WrapState): WrapTransition => {
  if (prev === next) return 'unchanged';
  return next === 'shown' ? 'show' : 'hide';
};

/** Advances `TableVisualState` across one `HashStep` and computes exact element transitions. */
export const advanceVisualState = (
  prev: TableVisualState,
  step: HashStep
): VisualStepTransition => {
  const start = step.kind === 'computeHash' ? step.index : prev.start;
  const probes = step.kind === 'probe' ? step.probeNumber : prev.probes;
  const lastProbed: LastProbedState =
    step.kind === 'probe' ? { status: 'probed', slot: step.slot } : prev.lastProbed;
  const pointer = pointerForStep(step);
  const target = targetForStep(step);
  const wrap: WrapState = isWrapProbe(step) ? 'shown' : 'hidden';
  const next: TableVisualState = { start, probes, pointer, target, wrap, lastProbed };

  const affected = new Set<number>();
  if (prev.pointer.status === 'shown') affected.add(prev.pointer.index);
  if (prev.target.status === 'remembered') affected.add(prev.target.index);
  if (next.pointer.status === 'shown') affected.add(next.pointer.index);
  if (next.target.status === 'remembered') affected.add(next.target.index);

  const slotChanges: SlotRoleChange[] = [...affected].map((index) => ({
    index,
    prev: slotRoleAt(prev, index),
    next: slotRoleAt(next, index),
  }));

  return {
    next,
    pointerTransition: transitionPointer(prev.pointer, next.pointer),
    wrapTransition: transitionWrap(prev.wrap, next.wrap),
    slotChanges,
  };
};
