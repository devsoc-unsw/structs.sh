// Pure curated action plans for `linked-list-index-drift` (3c.1) on DRIFT_26
// (start [8, 3, 6, 1], target [3, 6, 5, 1], goal 6). Exercises invalid
// boundary deletes, mid-queue out-of-range invalidation after removal, empty-
// list delete hints, single-op removal, Clear operations, and all three try
// outcomes (unsolved cost 1, costly 14, cheap 5 <= goal 6) in both orders to
// verify lower-wins Lowest scoring. No Bombadil imports; unit tested in Node.
import type { ListOp } from './driftChecks.ts';

export const DRIFT_START: readonly number[] = [8, 3, 6, 1];
export const DRIFT_TARGET: readonly number[] = [3, 6, 5, 1];
export const DRIFT_GOAL = 6;

export type DriftAct =
  | { type: 'draft'; kind: 'insert' | 'delete'; value: string; index: string }
  | { type: 'addOp'; op: ListOp; byEnter?: boolean }
  | { type: 'remove'; index: number }
  | { type: 'clear' }
  | { type: 'speed' }
  | { type: 'run' }
  | { type: 'hold'; ms: number }
  | { type: 'skip' }
  | { type: 'next' };

const UNSOLVED: readonly ListOp[] = [{ kind: 'insert', value: 5, index: 0 }];
const CHEAP: readonly ListOp[] = [
  { kind: 'delete', index: 0 },
  { kind: 'insert', value: 5, index: 2 },
];
const COSTLY: readonly ListOp[] = [
  { kind: 'delete', index: 3 },
  { kind: 'delete', index: 0 },
  { kind: 'insert', value: 5, index: 2 },
  { kind: 'insert', value: 1, index: 3 },
];

const addSeq = (ops: readonly ListOp[], enterOnLast = false): DriftAct[] =>
  ops.map((op, i) => ({ type: 'addOp', op, byEnter: enterOnLast && i === ops.length - 1 }));

/** Curated acts for `gameIndex` (alternating order of tries), `tryIndex` (0..2), and game phase. */
export function driftGameActs(
  gameIndex: number,
  tryIndex: number,
  phase: 'before' | 'running' | 'over',
): DriftAct[] {
  if (phase === 'over') return [{ type: 'next' }];
  // Let try 0 finish naturally at 5× (so stalled playback fails runMovesOn/runCompletes); skip tries 1 and 2 after 700ms.
  if (phase === 'running') return tryIndex === 0 ? [] : [{ type: 'hold', ms: 700 }, { type: 'skip' }];

  const even = gameIndex % 2 === 0;
  if (even) {
    if (tryIndex === 0) {
      return [
        // Boundary invalid delete on length-4 list -> hint & Add disabled.
        { type: 'draft', kind: 'delete', value: '', index: '4' },
        // Valid end-insert (length 5) + delete(4), then remove insert -> mid-queue invalidation!
        { type: 'addOp', op: { kind: 'insert', value: 9, index: 4 } },
        { type: 'addOp', op: { kind: 'delete', index: 4 } },
        { type: 'remove', index: 0 },
        // Valid insert draft while queue is invalid -> queue hint wins and Add stays disabled.
        { type: 'draft', kind: 'insert', value: '7', index: '1' },
        { type: 'clear' },
        ...addSeq(UNSOLVED, true),
        { type: 'speed' },
        { type: 'run' },
      ];
    }
    if (tryIndex === 1) {
      return [{ type: 'clear' }, ...addSeq(COSTLY), { type: 'speed' }, { type: 'run' }];
    }
    return [
      { type: 'clear' },
      ...addSeq(CHEAP),
      // Extra add + single-op remove to test non-invalidating removal.
      { type: 'addOp', op: { kind: 'insert', value: 99, index: 0 } },
      { type: 'remove', index: 2 },
      { type: 'speed' },
      { type: 'run' },
    ];
  }

  // Odd games: empty-list delete edge case, then cheap (5 ⭐) FIRST to verify goal nudge & Lowest stays 5.
  if (tryIndex === 0) {
    return [
      { type: 'addOp', op: { kind: 'delete', index: 0 } },
      { type: 'addOp', op: { kind: 'delete', index: 0 } },
      { type: 'addOp', op: { kind: 'delete', index: 0 } },
      { type: 'addOp', op: { kind: 'delete', index: 0 } },
      // Empty list delete hint.
      { type: 'draft', kind: 'delete', value: '', index: '0' },
      { type: 'clear' },
      ...addSeq(CHEAP, true),
      { type: 'speed' },
      { type: 'run' },
    ];
  }
  if (tryIndex === 1) {
    return [{ type: 'clear' }, ...addSeq(UNSOLVED), { type: 'speed' }, { type: 'run' }];
  }
  return [{ type: 'clear' }, ...addSeq(COSTLY), { type: 'speed' }, { type: 'run' }];
}
