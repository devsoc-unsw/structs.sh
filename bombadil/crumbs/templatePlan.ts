// Pure target-arrangement plans, swap pathfinding, click/keyboard swap
// balancing, and segment planning for all six array and tree Crumbs templates
// (3b). Exercises both solved/goal and missed/unsolved tries on every template,
// using both click-swaps and keyboard-swaps, plus mid-run/rewind/scrub dual
// sync checks. Registers no extractor; unit tested in templatePlan.test.mjs.
import type { Segment } from './playPlan.ts';
import { lockedSlots } from './swapWatch.ts';

export type TemplateReply = 'quicksort' | 'bubble' | 'insertion' | 'avl' | 'forced-order' | 'upset';

export const TEMPLATE_REPLIES: readonly TemplateReply[] = [
  'quicksort',
  'bubble',
  'insertion',
  'avl',
  'forced-order',
  'upset',
];

export type SwapMethod = 'click' | 'key';

export type TemplateAct =
  | { type: 'swap'; from: number; to: number; method: SwapMethod }
  | { type: 'speed' }
  | { type: 'run' }
  | { type: 'hold'; ms: number }
  | { type: 'pause' }
  | { type: 'rewind' }
  | { type: 'scrubMid' }
  | { type: 'finish' }
  | { type: 'next' };

/**
 * Three curated target arrangements per template (try 0, 1, 2), each a valid
 * permutation preserving locked slots: mixes missed, tie, below-goal, goal,
 * and high-scoring missed tries so ScoreCard Highest and template rules are
 * exercised thoroughly.
 */
const TARGETS: Readonly<Record<TemplateReply, readonly [readonly number[], readonly number[], readonly number[]]>> = {
  // start (30, below goal), goal (34 ⭐), best (36 ⭐)
  quicksort: [
    [8, 1, 6, 3, 2, 7, 4, 5],
    [8, 1, 5, 3, 2, 7, 4, 6],
    [8, 1, 6, 3, 2, 5, 4, 7],
  ],
  // start (5 passes/14 swaps -> miss), solved (4 passes/11 ⭐), mostPasses (7 passes/18 swaps -> miss, Highest must stay 11)
  bubble: [
    [6, 2, 8, 1, 5, 3, 7, 4],
    [4, 2, 8, 1, 5, 3, 7, 6],
    [8, 2, 6, 4, 5, 3, 7, 1],
  ],
  // start (20 vs 17 -> miss), tie (16 vs 16 -> miss), solved (15 vs 16 -> 11 ⭐)
  insertion: [
    [5, 3, 8, 1, 7, 2, 6, 4],
    [5, 3, 1, 6, 7, 2, 8, 4],
    [5, 3, 2, 6, 7, 1, 4, 8],
  ],
  // start (5 rotations, below goal), doubles (7 ⭐), alt (4 rotations, Highest stays 7)
  avl: [
    [5, 1, 3, 8, 6, 7, 2, 4],
    [5, 1, 2, 8, 6, 7, 3, 4],
    [5, 1, 3, 8, 2, 7, 6, 4],
  ],
  // start (wrong tree -> miss), solved (builds exact TargetTree, run 6 ⭐), longRun (wrong tree, run 7 -> miss, Highest stays 6)
  'forced-order': [
    [3, 6, 9, 1, 2, 5, 4, 7, 8, 10],
    [6, 3, 9, 5, 1, 2, 4, 7, 8, 10],
    [6, 9, 3, 1, 2, 4, 5, 7, 8, 10],
  ],
  // start (BST 42 vs AVL 38 -> miss, margin -4), solved (BST 37 vs AVL 41 -> +4 ⭐), tie (BST 40 vs AVL 40 -> miss, margin 0)
  upset: [
    [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9],
    [3, 2, 8, 13, 14, 1, 10, 9, 6, 12, 11, 7, 4, 5],
    [3, 2, 13, 14, 8, 1, 10, 9, 6, 12, 11, 7, 4, 5],
  ],
};

/** The planned arrangement for `reply` on try `tryIndex` (0, 1, 2). */
export function targetArrangementFor(reply: TemplateReply, tryIndex: number): readonly number[] {
  const list = TARGETS[reply];
  return list[Math.min(list.length - 1, Math.max(0, tryIndex))];
}

/** Next `[from, to]` free-slot swap moving `current` toward `target`, or null if equal or blocked by locked slots. */
export function nextSwapToward(
  current: readonly number[],
  target: readonly number[],
  locked: readonly number[],
): [number, number] | null {
  if (current.length !== target.length) return null;
  for (let i = 0; i < current.length; i += 1) {
    if (current[i] === target[i]) continue;
    if (locked.includes(i)) return null;
    const j = current.findIndex((val, idx) => idx > i && !locked.includes(idx) && val === target[i]);
    return j < 0 ? null : [i, j];
  }
  return null;
}

/** Chooses click or keyboard swapping: owed method first, else alternates by try index. */
export function swapMethodFor(tryIndex: number, times: (word: string) => number): SwapMethod {
  if (times('swap:key') === 0) return 'key';
  if (times('swap:click') === 0) return 'click';
  return tryIndex % 2 === 0 ? 'click' : 'key';
}

function swapsToward(reply: string, values: readonly number[], tryIndex: number, times: (w: string) => number): TemplateAct[] {
  if (!TEMPLATE_REPLIES.includes(reply as TemplateReply)) return [];
  const target = targetArrangementFor(reply as TemplateReply, tryIndex);
  const locked = lockedSlots(reply);
  const cur = [...values];
  const method = swapMethodFor(tryIndex, times);
  const acts: TemplateAct[] = [];
  while (acts.length < cur.length) {
    const pair = nextSwapToward(cur, target, locked);
    if (pair === null) break;
    const [from, to] = pair;
    acts.push({ type: 'swap', from, to, method });
    [cur[from], cur[to]] = [cur[to], cur[from]];
  }
  return acts;
}

export type TemplatePlanAt = {
  reply: string;
  values: readonly number[];
  dual: boolean;
  over: boolean;
  times: (word: string) => number;
};

/** Plans the acts of the current segment for the 3b templates spec. */
export function templateSegmentActs(segment: Segment, at: TemplatePlanAt): TemplateAct[] {
  switch (segment.kind) {
    case 'before':
      return [...swapsToward(at.reply, at.values, segment.k, at.times), { type: 'speed' }, { type: 'run' }];
    case 'try': {
      const checkDual = at.dual && (at.times('dual:rewind') === 0 || at.times('dual:mid') === 0 || segment.k === 0);
      if (checkDual) {
        return [{ type: 'hold', ms: 600 }, { type: 'pause' }, { type: 'rewind' }, { type: 'scrubMid' }, { type: 'finish' }];
      }
      return [{ type: 'hold', ms: 700 }, { type: 'finish' }];
    }
    case 'replay': {
      if (at.over) return [{ type: 'next' }];
      return [...swapsToward(at.reply, at.values, segment.k + 1, at.times), { type: 'speed' }, { type: 'run' }];
    }
    default:
      return segment.kind satisfies never;
  }
}
