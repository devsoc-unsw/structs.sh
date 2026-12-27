// Pure live-readout, stage-header, monotonicity, and dual-stage synchronization
// checks for all six array and tree Crumbs templates (3b). Nothing here imports
// Bombadil; unit tested in templateReadoutChecks.test.mjs.
import { readoutsAfter } from './crumbScores.ts';
import { readoutsBefore, type Readout } from './swapChecks.ts';
import { arrayCrumbOf } from './swapWatch.ts';
import type { DrawPhase, SeenStageDrawing } from './templateDrawChecks.ts';

export type SeenStageHeader = { region: string; count: string | null };

export type LiveReadoutWatch =
  | { status: 'idle' }
  | { status: 'tracking'; runKey: string; values: number[] };

export type LiveReadoutEvent =
  | { type: 'reset' }
  | { type: 'sample'; runKey: string; playingForward: boolean; values: number[] };

export type DualPlaybackSample = { status: 'idle' | 'paused' | 'playing' | 'complete' | 'landing'; slider: number | null };

export const NO_LIVE_READOUTS: LiveReadoutWatch = { status: 'idle' };

const FIXED_LABELS = new Set(['Out-of-order pairs', 'Increasing run', 'Target passes']);
const INT_RE = /^-?\d+$/;
const NON_NEG_RE = /^\d+$/;

const parseIntStrict = (raw: string | null): number | null =>
  raw !== null && INT_RE.test(raw) ? Number(raw) : null;

const byLabel = (readouts: readonly Readout[], label: string): Readout | undefined =>
  readouts.find((r) => r.label === label);

/** Checks live readouts, template-specific rules (Margin === AVL - BST, bubble passes/swaps), and dual-stage headers. */
export function templateReadoutsDifference(
  reply: string,
  values: readonly number[],
  readouts: readonly Readout[],
  stageHeaders: readonly SeenStageHeader[],
  phase: DrawPhase,
): string | null {
  const crumb = arrayCrumbOf(reply);
  const before = readoutsBefore(reply, values);
  const finals = readoutsAfter(reply, values);
  if (readouts.length !== finals.length) {
    return `expected ${finals.length} readouts, found ${readouts.length}`;
  }

  for (let i = 0; i < finals.length; i += 1) {
    const got = readouts[i];
    const wantLabel = finals[i].label;
    if (got.label !== wantLabel) return `readout ${i} label is ${JSON.stringify(got.label)}, expected ${JSON.stringify(wantLabel)}`;
    const num = parseIntStrict(got.value);
    if (num === null || !Number.isSafeInteger(num)) {
      return `readout ${wantLabel} is ${JSON.stringify(got.value)}, not a finite integer`;
    }
    if (FIXED_LABELS.has(wantLabel)) {
      if (got.value !== finals[i].value) return `${wantLabel} is ${got.value}, expected ${finals[i].value}`;
      continue;
    }
    if (phase === 'before' && got.value !== before[i].value) {
      return `${wantLabel} before run is ${got.value}, expected ${before[i].value}`;
    }
    if (phase === 'complete' && got.value !== finals[i].value) {
      return `${wantLabel} at completion is ${got.value}, expected ${finals[i].value}`;
    }
    if (wantLabel !== 'Margin') {
      if (!NON_NEG_RE.test(got.value)) return `${wantLabel} is negative (${got.value})`;
      const finalNum = Number(finals[i].value);
      if (num > finalNum) return `${wantLabel} is ${num}, past final ${finalNum}`;
    }
  }

  if (crumb.template === 'bubble-exact-passes') {
    const swaps = parseIntStrict(byLabel(readouts, 'Swaps')?.value ?? null)!;
    const passes = parseIntStrict(byLabel(readouts, 'Passes')?.value ?? null)!;
    if (passes > Math.max(0, values.length - 1)) return `Passes is ${passes}, past n - 1 (${values.length - 1})`;
    if (swaps > 0 && passes < 1) return `Swaps is ${swaps} while Passes is ${passes}`;
  }

  if (crumb.template === 'upset-bst-beats-avl') {
    const margin = parseIntStrict(byLabel(readouts, 'Margin')?.value ?? null)!;
    const bst = parseIntStrict(byLabel(readouts, 'BST nodes passed')?.value ?? null)!;
    const avl = parseIntStrict(byLabel(readouts, 'AVL nodes passed')?.value ?? null)!;
    if (margin !== avl - bst) {
      return `Margin is ${margin}, but AVL (${avl}) - BST (${bst}) = ${avl - bst}`;
    }
  }

  const expectedRegions: [string, string][] =
    crumb.template === 'insertion-beats-merge'
      ? [['Insertion sort', 'Insertion comparisons'], ['Merge sort', 'Merge comparisons']]
      : crumb.template === 'upset-bst-beats-avl'
        ? [['BST', 'BST nodes passed'], ['AVL tree', 'AVL nodes passed']]
        : [];

  if (stageHeaders.length !== expectedRegions.length) {
    return `expected ${expectedRegions.length} stage headers, found ${stageHeaders.length}`;
  }
  for (let i = 0; i < expectedRegions.length; i += 1) {
    const [region, readoutLabel] = expectedRegions[i];
    const hdr = stageHeaders[i];
    if (hdr.region !== region) return `stage header ${i} is ${JSON.stringify(hdr.region)}, expected ${JSON.stringify(region)}`;
    const expectedVal = byLabel(readouts, readoutLabel)?.value ?? null;
    if (hdr.count === null || !NON_NEG_RE.test(hdr.count) || hdr.count !== expectedVal) {
      return `stage header ${region} count is ${JSON.stringify(hdr.count)}, expected ${JSON.stringify(expectedVal)}`;
    }
  }
  return null;
}

/** Tracks live non-Margin counters while playing forward to catch unexpected decreases. */
export function monotonicReadoutTransition(
  state: LiveReadoutWatch,
  event: LiveReadoutEvent,
): { state: LiveReadoutWatch; regressed: string | null } {
  switch (event.type) {
    case 'reset':
      return { state: NO_LIVE_READOUTS, regressed: null };
    case 'sample': {
      if (!event.playingForward) return { state: NO_LIVE_READOUTS, regressed: null };
      if (state.status !== 'tracking' || state.runKey !== event.runKey || state.values.length !== event.values.length) {
        return { state: { status: 'tracking', runKey: event.runKey, values: [...event.values] }, regressed: null };
      }
      for (let i = 0; i < event.values.length; i += 1) {
        if (event.values[i] < state.values[i]) {
          return {
            state: NO_LIVE_READOUTS,
            regressed: `live counter ${i} dropped from ${state.values[i]} to ${event.values[i]} while playing forward`,
          };
        }
      }
      return { state: { status: 'tracking', runKey: event.runKey, values: [...event.values] }, regressed: null };
    }
    default:
      return event satisfies never;
  }
}

const orderedBarValues = (stage: SeenStageDrawing): number[] | null => {
  if (stage.kind !== 'sort' || stage.snapshot.kind !== 'drawn') return null;
  const items: { cx: number; value: number }[] = [];
  for (const bar of stage.snapshot.bars) {
    if (bar.label.kind !== 'integer' || !Number.isFinite(bar.cx)) return null;
    items.push({ cx: bar.cx, value: bar.label.value });
  }
  return items.sort((a, b) => a.cx - b.cx).map((b) => b.value);
};

const sameNums = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** Checks that both stages of dual-stage templates advance and rewind together (counters and drawings). */
export function dualSyncDifference(
  reply: string,
  values: readonly number[],
  drawings: readonly SeenStageDrawing[],
  readouts: readonly Readout[],
  playback: DualPlaybackSample,
): string | null {
  const crumb = arrayCrumbOf(reply);
  const isInsertion = crumb.template === 'insertion-beats-merge';
  const isUpset = crumb.template === 'upset-bst-beats-avl';
  if (!isInsertion && !isUpset) return null;
  if (drawings.length !== 2) return `expected 2 drawings for ${crumb.template}, found ${drawings.length}`;
  if (playback.status === 'idle' || playback.status === 'landing' || playback.slider === null) return null;

  const [leftLabel, rightLabel] = isInsertion
    ? ['Insertion comparisons', 'Merge comparisons']
    : ['BST nodes passed', 'AVL nodes passed'];
  const leftVal = parseIntStrict(byLabel(readouts, leftLabel)?.value ?? null);
  const rightVal = parseIntStrict(byLabel(readouts, rightLabel)?.value ?? null);
  if (leftVal === null || rightVal === null) return 'dual-stage readouts are missing or non-integer';

  if (playback.status === 'paused' && playback.slider === 0) {
    if (leftVal !== 0 || rightVal !== 0) {
      return `rewound to 0%, but dual readouts are ${leftLabel}=${leftVal}, ${rightLabel}=${rightVal}`;
    }
    if (isInsertion) {
      for (const stage of drawings) {
        const got = orderedBarValues(stage);
        if (got === null || !sameNums(got, values)) {
          return `rewound to 0%, but ${stage.id} shows ${JSON.stringify(got)} instead of ${JSON.stringify(values)}`;
        }
      }
    }
    if (isUpset) {
      const [bstNodes, avlNodes] = drawings.map((d) => (d.kind === 'tree' && d.snapshot.kind === 'drawn' ? d.snapshot.nodes.length : 0));
      if (bstNodes > 1 || avlNodes > 1) {
        return `rewound to 0%, but dual trees still hold ${bstNodes} and ${avlNodes} nodes`;
      }
    }
    return null;
  }

  if ((playback.status === 'playing' || playback.status === 'paused') && playback.slider >= 30 && playback.slider < 100) {
    if (leftVal === 0 || rightVal === 0) {
      return `at ${playback.slider.toFixed(0)}%, dual stages out of sync: ${leftLabel}=${leftVal}, ${rightLabel}=${rightVal}`;
    }
    if (isInsertion) {
      for (const stage of drawings) {
        if (stage.kind !== 'sort' || stage.snapshot.kind !== 'drawn' || stage.snapshot.bars.length !== values.length) {
          return `at ${playback.slider.toFixed(0)}%, ${stage.id} does not show all ${values.length} bars`;
        }
      }
    }
    if (isUpset) {
      const [bstNodes, avlNodes] = drawings.map((d) => (d.kind === 'tree' && d.snapshot.kind === 'drawn' ? d.snapshot.nodes.length : 0));
      if (bstNodes < 2 || avlNodes < 2) {
        return `at ${playback.slider.toFixed(0)}%, dual trees out of sync: BST has ${bstNodes} nodes, AVL has ${avlNodes}`;
      }
    }
  }
  return null;
}
