// What the running spec's generator (runActions.ts) is doing, as a pure
// reducer, and how it steers a try toward an outcome. The plan asks for a
// crumb, plays its three tries one turn at a time, and on the game's end
// clicks a frozen slot and Run before it asks for the next. A turn swaps
// (toward the outcome wanted), may do a few odd clicks, runs, and ends the
// run by Skip, by itself, or by leaving. It registers no extractor.
import { CRUMBS_12 } from '../../e2e/support/crumbs-fixtures.ts';
import { BUBBLE_21, INSERTION_22 } from '../../e2e/support/crumbs-sorting-fixtures.ts';
import { AVL_23, FORCED_24, UPSET_25 } from '../../e2e/support/crumbs-tree-fixtures.ts';
import { triedOf, type Tried } from './crumbScores.ts';
import { arrayCrumbOf, lockedSlots } from './swapWatch.ts';

export type Outcome = 'goal' | 'below' | 'missed';
export const outcomeOf = (tried: Tried): Outcome => (tried.kind === 'missed' ? 'missed' : tried.goal ? 'goal' : 'below');

/**
 * How a run ends: Skip at once (before it begins), Skip or leave the page
 * after `steps` more step captions once it began, or by itself (at 5×).
 */
export type Ending = { kind: 'skipAtOnce' } | { kind: 'skipAfter' | 'leave'; steps: number } | { kind: 'natural' };

export type Turn =
  /** Before Run: swaps still to make toward `want` (the partner of a picked slot once chosen), and odd clicks still to do. */
  | {
    status: 'swapping'; swapsLeft: number; want: Outcome | null; partner: number | null;
    lockedClick: boolean; deadSkip: boolean; runPicked: boolean; frozen: 'slot' | 'run' | null; ending: Ending;
  }
  /** After Run, until the try ends. `progress` is the last progress seen once the run began. */
  | { status: 'running'; frozen: 'slot' | 'run' | null; ending: Ending; progress: string | null };

/** How a game is left: once over, after some tries, or in the middle of try `during` (0-based). */
export type Exit = { kind: 'over' } | { kind: 'after'; tries: number } | { kind: 'midRun'; during: number };
export type Asking = 'reload' | 'leave' | 'either';

export type Plan =
  /** The next reply is chosen: start over (forget saved tries), then ask by `how`, and play the next crumb shown after `from`. */
  | { status: 'asking'; reply: string; from: string | null; startedOver: boolean; how: Asking }
  /** The crumb of `arrival`; no turn between tries. */
  | { status: 'playing'; arrival: string; exit: Exit; turn: Turn | null }
  /** Three tries used: click a frozen slot and Run, then ask for the next. */
  | { status: 'closing'; arrival: string; slotClicked: boolean; runClicked: boolean };

export type PlanEvent =
  | { type: 'chose'; reply: string; how: Asking }
  | { type: 'startedOver' }
  /** A new game is shown. */
  | { type: 'shown'; arrival: string; exit: Exit }
  | { type: 'planned'; turn: Extract<Turn, { status: 'swapping' }> }
  | { type: 'aimed'; partner: number }
  | { type: 'swapped' }
  | { type: 'clickedOdd'; what: 'locked' | 'deadSkip' | 'frozen' | 'overSlot' | 'overRun' }
  | { type: 'ran' }
  /** The run moved on: its progress, once it began. */
  | { type: 'moved'; progress: string }
  | { type: 'ended' }
  | { type: 'over' };

/** The turn after a step caption: a run waiting for steps counts this one, but for the first seen. */
function moved(turn: Extract<Turn, { status: 'running' }>, progress: string): Turn {
  if (turn.progress === progress) return turn;
  const { ending } = turn;
  const counts = turn.progress !== null && (ending.kind === 'skipAfter' || ending.kind === 'leave');
  return { ...turn, progress, ending: counts ? { kind: ending.kind, steps: Math.max(0, ending.steps - 1) } : ending };
}

/** An odd click done: its flag is cleared. */
function oddDone(plan: Plan, what: Extract<PlanEvent, { type: 'clickedOdd' }>['what']): Plan {
  switch (plan.status) {
    case 'asking':
      return plan;
    case 'closing':
      return what === 'overSlot' ? { ...plan, slotClicked: true } : what === 'overRun' ? { ...plan, runClicked: true } : plan;
    case 'playing': {
      const { turn } = plan;
      if (turn === null) return plan;
      if (what === 'frozen') return { ...plan, turn: { ...turn, frozen: null } };
      if (turn.status !== 'swapping') return plan;
      return { ...plan, turn: what === 'locked' ? { ...turn, lockedClick: false } : what === 'deadSkip' ? { ...turn, deadSkip: false } : turn };
    }
    default:
      return plan satisfies never;
  }
}

export function planTransition(plan: Plan, event: PlanEvent): Plan {
  const turn = plan.status === 'playing' ? plan.turn : null;
  switch (event.type) {
    case 'chose':
      return { status: 'asking', reply: event.reply, from: plan.status === 'asking' ? plan.from : plan.arrival, startedOver: false, how: event.how };
    case 'startedOver':
      return plan.status === 'asking' ? { ...plan, startedOver: true } : plan;
    case 'shown':
      return plan.status === 'asking' && plan.from !== event.arrival ? { status: 'playing', arrival: event.arrival, exit: event.exit, turn: null } : plan;
    case 'planned':
      return plan.status === 'playing' && turn === null ? { ...plan, turn: event.turn } : plan;
    case 'aimed':
      return plan.status === 'playing' && turn?.status === 'swapping' ? { ...plan, turn: { ...turn, partner: event.partner } } : plan;
    case 'swapped':
      return plan.status === 'playing' && turn?.status === 'swapping'
        ? { ...plan, turn: { ...turn, swapsLeft: Math.max(0, turn.swapsLeft - 1), partner: null } } : plan;
    case 'clickedOdd':
      return oddDone(plan, event.what);
    case 'ran':
      return plan.status === 'playing' && turn?.status === 'swapping'
        ? { ...plan, turn: { status: 'running', frozen: turn.frozen, ending: turn.ending, progress: null } } : plan;
    case 'moved':
      return plan.status === 'playing' && turn?.status === 'running' ? { ...plan, turn: moved(turn, event.progress) } : plan;
    case 'ended':
      return plan.status === 'playing' && turn?.status === 'running' ? { ...plan, turn: null } : plan;
    case 'over':
      return plan.status === 'playing' ? { status: 'closing', arrival: plan.arrival, slotClicked: false, runClicked: false } : plan;
    default:
      return event satisfies never;
  }
}

/** Each template's arrangement that solves its crumb at the goal, from the e2e fixtures; locked slots are where they start. */
const SOLVED: Record<string, readonly number[]> = {
  'quicksort-most-comparisons': CRUMBS_12.goal.values,
  'bubble-exact-passes': BUBBLE_21.solved.values,
  'insertion-beats-merge': INSERTION_22.solved.values,
  'avl-most-rotations': AVL_23.doubles.values,
  'bst-forced-order': FORCED_24.solved.values,
  'upset-bst-beats-avl': UPSET_25.solved.values,
};

/** The outcomes a reply's crumb can have: quicksort and AVL always solve. */
export function outcomesOf(reply: string): Outcome[] {
  const { template } = arrayCrumbOf(reply);
  return template === 'quicksort-most-comparisons' || template === 'avl-most-rotations' ? ['goal', 'below'] : ['goal', 'below', 'missed'];
}

type Pair = [number, number];
const swapped = (values: readonly number[], [a, b]: Pair): number[] => values.map((v, i) => (i === a ? values[b] : i === b ? values[a] : v));

/**
 * The swap to make next, with `swapsLeft` swaps to go, so the try comes to
 * `want`: with one or two left, one that gets there if any does; else, unless
 * a miss is wanted, one that moves a number to where the fixture's solved
 * arrangement has it; else any. Null when there are not two free slots.
 */
export function steer(reply: string, values: readonly number[], want: Outcome | null, swapsLeft: number, pick: <T>(list: readonly T[]) => T | null): Pair | null {
  const locked = lockedSlots(reply);
  const free = values.map((_, i) => i).filter((i) => !locked.includes(i));
  const pairs = free.flatMap((a, k) => free.slice(k + 1).map((b): Pair => [a, b]));
  const reaches = (after: readonly number[]) => want !== null && outcomeOf(triedOf(reply, after)) === want;
  if (want !== null && swapsLeft === 1) {
    const found = pick(pairs.filter((pair) => reaches(swapped(values, pair))));
    if (found !== null) return found;
  }
  if (want !== null && swapsLeft === 2) {
    const found = pick(pairs.filter((pair) => { const after = swapped(values, pair); return pairs.some((next) => reaches(swapped(after, next))); }));
    if (found !== null) return found;
  }
  if (want !== null && want !== 'missed') {
    const solved = SOLVED[arrayCrumbOf(reply).template];
    const slot = free.find((i) => values[i] !== solved[i]);
    const from = slot === undefined ? -1 : values.indexOf(solved[slot]);
    if (slot !== undefined && free.includes(from)) return [slot, from];
  }
  return pick(pairs);
}
