// Pure simulation and UI checks for `linked-list-index-drift` (3c.1):
// independent linked-list cost simulation (lower wins: cost = ops + walked,
// goal reached when cost <= goal), OperationBuilder validation/hints/frozen
// controls, live Cost/Operations/Nodes-walked readouts, linked-list SVG
// geometry/values (reusing visualiser/linkedListChecks.ts), and ScoreCard /
// phone HUD strip consistency. No Bombadil imports; unit tested in Node.
import {
  areLinkedListMarkersValid,
  isSettledLinkedListValid,
  sameValueSequence,
  visibleValuesOf,
  type LinkedListSnapshot,
} from '../visualiser/linkedListChecks.ts';
import type { Tried } from './crumbScores.ts';
import { chipOf } from './runChecks.ts';
import { STRIP_WIDTH, type SeenStrip } from './stripChecks.ts';
import { firstDifference, type Readout } from './swapChecks.ts';
import type { DrawPhase, StageFade } from './templateDrawChecks.ts';

export type ListOp = { kind: 'insert'; value: number; index: number } | { kind: 'delete'; index: number };
export type QueueValidation = { status: 'valid'; endLength: number } | { status: 'invalid'; invalidAt: number; reason: string };
export type DriftSim = { finalList: number[]; operations: number; walked: number; cost: number; tried: Tried };
export type SeenOpItem = { text: string; invalid: boolean; hasRemove: boolean };
export type DriftGameStatus = 'ready' | 'running' | 'scoring' | 'over';
export type DraftParse = { ok: true; op: ListOp } | { ok: false; reason: string; blank: boolean };

export type SeenDriftEditor = {
  start: string[]; target: string[]; kind: 'insert' | 'delete';
  valueInput: string; indexInput: string;
  kindDisabled: boolean; valueDisabled: boolean | null; indexDisabled: boolean;
  addDisabled: boolean; clearDisabled: boolean; runDisabled: boolean; skipDisabled: boolean;
  hint: string; items: SeenOpItem[]; hasKeyboardHelp: boolean;
};

export type SeenDriftScore = {
  status: DriftGameStatus; tries: readonly Tried[]; liveCost: string;
  chips: readonly string[]; triesLeft: string; scoreLabel: string | null;
  badge: string | null; miss: string | null; messages: readonly string[];
  sharePresent: boolean; strip: SeenStrip | null; viewportWidth: number;
};

const MAX_TRIES = 3;
const MIN_I32 = -2147483648;
const MAX_I32 = 2147483647;
const MISS_REASON = 'That sequence leaves a different list from the target.';
const GOAL_BADGE = 'Goal reached ⭐';
const GOAL_NUDGE = 'Goal reached! Try a shorter sequence to go lower.';

/** `insert(5, 2)` or `delete(0)`. */
export const describeOp = (op: ListOp): string =>
  op.kind === 'insert' ? `insert(${op.value}, ${op.index})` : `delete(${op.index})`;

/** Replays `ops` from `startLength` and flags the first out-of-range delete, if any. */
export function validateQueue(startLength: number, ops: readonly ListOp[]): QueueValidation {
  let length = startLength;
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    if (op.kind === 'insert') {
      length += 1;
    } else {
      if (op.index < 0 || op.index >= length) {
        const range =
          length === 0
            ? `the list is empty at step ${i + 1}`
            : `only indices 0 to ${length - 1} exist at step ${i + 1}`;
        return {
          status: 'invalid',
          invalidAt: i,
          reason: `Step ${i + 1} (${describeOp(op)}) is out of range — ${range}.`,
        };
      }
      length -= 1;
    }
  }
  return { status: 'valid', endLength: length };
}

/** Independently simulates `ops` on `start`, computing exact cost, walked nodes, final list, and lower-wins try result. */
export function simulateDrift(
  start: readonly number[],
  target: readonly number[],
  goal: number,
  ops: readonly ListOp[],
): DriftSim {
  const list = [...start];
  let walked = 0;
  for (const op of ops) {
    if (op.kind === 'insert') {
      const at = Math.min(op.index, list.length);
      walked += at;
      list.splice(at, 0, op.value);
    } else {
      walked += op.index + 1;
      list.splice(op.index, 1);
    }
  }
  const operations = ops.length;
  const cost = operations + walked;
  const matches = list.length === target.length && list.every((v, i) => v === target[i]);
  const tried: Tried = matches
    ? { kind: 'solved', score: cost, goal: cost <= goal }
    : { kind: 'missed', reason: MISS_REASON };
  return { finalList: list, operations, walked, cost, tried };
}

const intIn = (raw: string, min: number, max: number): number | null => {
  if (!/^-?\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
};

/** Parses and validates the current OperationBuilder draft against `length`. */
export function draftOpOf(kind: 'insert' | 'delete', valueInput: string, indexInput: string, length: number): DraftParse {
  const blank = indexInput.trim() === '' || (kind === 'insert' && valueInput.trim() === '');
  const index = intIn(indexInput, 0, MAX_I32);
  if (kind === 'delete') {
    if (length === 0) return { ok: false, reason: 'The list is empty, so there is nothing to delete.', blank };
    if (index === null || index >= length) return { ok: false, reason: `Delete takes an index from 0 to ${length - 1}.`, blank };
    return { ok: true, op: { kind: 'delete', index } };
  }
  const value = intIn(valueInput, MIN_I32, MAX_I32);
  if (value === null) return { ok: false, reason: 'Insert takes a whole-number value.', blank };
  if (index === null) return { ok: false, reason: 'Insert takes an index of 0 or more.', blank };
  return { ok: true, op: { kind: 'insert', value, index } };
}

/** Validates OperationBuilder lists, independent expected queue, hints, disabled flags, and frozen controls. */
export function driftEditorDifference(
  start: readonly number[],
  target: readonly number[],
  expectedOps: readonly ListOp[],
  seen: SeenDriftEditor,
  status: DriftGameStatus,
): string | null {
  const frozen = status !== 'ready';
  const queue = validateQueue(start.length, expectedOps);
  const endLength = queue.status === 'valid' ? queue.endLength : 0;
  const draft = draftOpOf(seen.kind, seen.valueInput, seen.indexInput, endLength);
  const expectedHint = queue.status === 'invalid' ? queue.reason : !draft.ok && !draft.blank ? draft.reason : '';
  const expectedItems: SeenOpItem[] = expectedOps.map((op, i) => ({
    text: describeOp(op),
    invalid: queue.status === 'invalid' && queue.invalidAt === i,
    hasRemove: !frozen,
  }));
  return firstDifference([
    ['Start list', seen.start, start.map(String)],
    ['Target list', seen.target, target.map(String)],
    ['operation items', seen.items, expectedItems],
    ['hint', seen.hint, expectedHint],
    ['Operation select disabled', seen.kindDisabled, frozen],
    ['Value input disabled', seen.valueDisabled, seen.kind === 'insert' ? frozen : null],
    ['Index input disabled', seen.indexDisabled, frozen],
    ['Add operation disabled', seen.addDisabled, frozen || queue.status === 'invalid' || !draft.ok],
    ['Clear operations disabled', seen.clearDisabled, frozen || expectedOps.length === 0],
    ['Run disabled', seen.runDisabled, frozen || expectedOps.length === 0 || queue.status === 'invalid'],
    ['Skip disabled', seen.skipDisabled, status !== 'running'],
    ['Keyboard controls help', seen.hasKeyboardHelp, false],
  ]);
}

/** Validates Cost === Operations + Nodes walked and phase bounds. */
export function driftReadoutsDifference(
  readouts: readonly Readout[],
  phase: DrawPhase,
  sim: DriftSim | null,
): string | null {
  const wantLabels = ['Cost', 'Operations', 'Nodes walked'];
  if (readouts.length !== 3) return `expected 3 readouts, found ${readouts.length}`;
  const nums: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    if (readouts[i].label !== wantLabels[i]) {
      return `readout ${i} is ${JSON.stringify(readouts[i].label)}, expected ${JSON.stringify(wantLabels[i])}`;
    }
    if (!/^\d+$/.test(readouts[i].value)) {
      return `readout ${wantLabels[i]} is ${JSON.stringify(readouts[i].value)}, not a non-negative integer`;
    }
    nums.push(Number(readouts[i].value));
  }
  const [cost, ops, walked] = nums;
  if (cost !== ops + walked) return `Cost (${cost}) !== Operations (${ops}) + Nodes walked (${walked})`;
  if (ops === 0 && walked > 0) return `Nodes walked is ${walked} while Operations is 0`;
  if (phase === 'before') {
    return cost === 0 && ops === 0 && walked === 0 ? null : `expected [0,0,0] before run, got ${JSON.stringify(nums)}`;
  }
  if (sim === null) return null;
  if (phase === 'complete') {
    return cost === sim.cost && ops === sim.operations && walked === sim.walked
      ? null
      : `complete readouts ${JSON.stringify(nums)} !== expected [${sim.cost},${sim.operations},${sim.walked}]`;
  }
  if (ops > sim.operations || walked > sim.walked || cost > sim.cost) {
    return `mid-run readouts ${JSON.stringify(nums)} exceeded final [${sim.cost},${sim.operations},${sim.walked}]`;
  }
  return null;
}

const SETTLED_PLAYBACK = {
  kind: 'present' as const,
  status: 'complete' as const,
  readout: { kind: 'steps' as const, step: 1, total: 1 },
  allTransportButtonsDisabled: false,
  anyTransportButtonDisabled: false,
  hasSlider: true,
  sliderValue: 100,
  sliderDisabled: false,
  speed: 1,
};

/** Validates linked-list SVG markers, fade deadline, and settled chain values. */
export function driftDrawingDifference(
  list: LinkedListSnapshot,
  fade: StageFade,
  phase: DrawPhase,
  expectedValues: readonly number[],
): string | null {
  if (list.kind !== 'drawn') return `linked list canvas is ${list.kind}`;
  if (fade === 'stuck') return 'linked list drawing fade stayed active past its limit';
  if (!areLinkedListMarkersValid(list)) return 'linked list head/curr/prev markers are invalid';
  if (phase === 'running' || fade === 'fading') return null;
  if (!isSettledLinkedListValid(list, SETTLED_PLAYBACK)) return 'settled linked list geometry or arrows are invalid';
  const got = visibleValuesOf(list);
  return sameValueSequence(got, expectedValues)
    ? null
    : `linked list shows ${JSON.stringify(got)}, expected ${JSON.stringify(expectedValues)}`;
}

function lowestSolved(tries: readonly Tried[]): Extract<Tried, { kind: 'solved' }> | null {
  let best: Extract<Tried, { kind: 'solved' }> | null = null;
  for (const t of tries) if (t.kind === 'solved' && (best === null || t.score < best.score)) best = t;
  return best;
}

/** Validates lower-wins ScoreCard totals, badges, nudges, end messages, and phone score strip. */
export function driftScoreDifference(goal: number, s: SeenDriftScore): string | null {
  const active = s.status === 'running' || s.status === 'scoring';
  const live = active ? [s.liveCost] : [];
  const filled = [...s.tries.map(chipOf), ...live];
  const wantChips = [...filled, ...Array.from({ length: Math.max(0, MAX_TRIES - filled.length) }, () => '–')];
  const last = s.tries.at(-1);
  const best = lowestSolved(s.tries);
  const over = s.status === 'over';
  const goalReached = over ? best?.goal === true : last?.kind === 'solved' && last.goal;
  const wantScore = over
    ? best === null ? null : `Lowest ${best.score}`
    : last?.kind === 'solved' ? `Score ${last.score}` : null;
  const wantMiss = !active && last?.kind === 'missed' ? last.reason : null;
  const wantEndMsg =
    best === null
      ? 'Out of tries.'
      : `${best.goal ? 'You reached the goal!' : 'Out of tries.'} Your lowest score was ${best.score}.`;
  const wantMessages = over ? ['', wantEndMsg] : [s.status === 'ready' && goalReached ? GOAL_NUDGE : ''];

  const cardDiff = firstDifference([
    ['try chips', s.chips, wantChips],
    ['Tries left', s.triesLeft, String(over ? 0 : MAX_TRIES - s.tries.length)],
    ['Score', s.scoreLabel, wantScore],
    ['Goal reached badge', s.badge, goalReached ? GOAL_BADGE : null],
    ['Try result', s.miss, wantMiss],
    ['messages', s.messages, wantMessages],
    ['Share present', s.sharePresent, over],
  ]);
  if (cardDiff !== null) return cardDiff;

  if (s.viewportWidth > STRIP_WIDTH) {
    return s.strip === null ? null : `phone strip shown at ${s.viewportWidth}px`;
  }
  if (s.strip === null) return `phone strip missing at ${s.viewportWidth}px`;
  const wantMark = goalReached ? '⭐' : !active && last?.kind === 'missed' ? '✗' : '';
  return firstDifference([
    ['strip value', s.strip.value, s.liveCost],
    ['strip goal', s.strip.goal, `/ ${goal}`],
    ['strip mark', s.strip.mark, wantMark],
    ['strip comparison', s.strip.comparison, null],
    ['strip left', s.strip.left, `${over ? 0 : MAX_TRIES - s.tries.length} left`],
  ]);
}
