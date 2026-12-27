// templateReadoutChecks.ts (3b): pure live-readout, stage-header, monotonicity,
// and dual-stage synchronization checks for all six array and tree Crumbs
// templates. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const {
  NO_LIVE_READOUTS,
  dualSyncDifference,
  monotonicReadoutTransition,
  templateReadoutsDifference,
} = await import('./templateReadoutChecks.ts');

const r = (label, value) => ({ label, value: String(value) });
const h = (region, count) => ({ region, count: count === null ? null : String(count) });

describe('templateReadoutsDifference', () => {
  const BUBBLE_START = deepFreeze([6, 2, 8, 1, 5, 3, 7, 4]); // final: 14 swaps, 5 passes, target 4
  const INS_START = deepFreeze([5, 3, 8, 1, 7, 2, 6, 4]); // final: 15 pairs, 20 ins, 17 merge
  const UPSET_START = deepFreeze([3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9]); // final: -4 margin, 42 bst, 38 avl

  it('enforces margin === avl - bst and stage header counts at every step on upset', () => {
    const midOk = [r('Margin', -3), r('BST nodes passed', 15), r('AVL nodes passed', 12)];
    const hdrOk = [h('BST', 15), h('AVL tree', 12)];
    assert.equal(templateReadoutsDifference('upset', UPSET_START, deepFreeze(midOk), deepFreeze(hdrOk), 'running'), null);

    const badMargin = [r('Margin', 3), r('BST nodes passed', 15), r('AVL nodes passed', 12)];
    assert.ok(templateReadoutsDifference('upset', UPSET_START, deepFreeze(badMargin), deepFreeze(hdrOk), 'running') !== null, 'wrong mid-run margin must fail');

    const badHdr = [h('BST', 15), h('AVL tree', 10)];
    assert.ok(templateReadoutsDifference('upset', UPSET_START, deepFreeze(midOk), deepFreeze(badHdr), 'running') !== null, 'mismatched AVL stage header must fail');

    const doneOk = [r('Margin', -4), r('BST nodes passed', 42), r('AVL nodes passed', 38)];
    assert.equal(templateReadoutsDifference('upset', UPSET_START, deepFreeze(doneOk), deepFreeze([h('BST', 42), h('AVL tree', 38)]), 'complete'), null);
  });

  it('enforces bubble passes/swaps rules and rejects NaN or out-of-range readouts', () => {
    assert.equal(
      templateReadoutsDifference('bubble', BUBBLE_START, deepFreeze([r('Swaps', 6), r('Passes', 1), r('Target passes', 4)]), deepFreeze([]), 'running'),
      null,
    );
    assert.ok(
      templateReadoutsDifference('bubble', BUBBLE_START, deepFreeze([r('Swaps', 6), r('Passes', 0), r('Target passes', 4)]), deepFreeze([]), 'running') !== null,
      'swaps > 0 with 0 passes must fail',
    );
    assert.ok(
      templateReadoutsDifference('bubble', BUBBLE_START, deepFreeze([r('Swaps', 'NaN'), r('Passes', 1), r('Target passes', 4)]), deepFreeze([]), 'running') !== null,
      'NaN readout must fail',
    );
    assert.ok(
      templateReadoutsDifference('bubble', BUBBLE_START, deepFreeze([r('Swaps', 15), r('Passes', 5), r('Target passes', 4)]), deepFreeze([]), 'running') !== null,
      'swaps past final must fail',
    );
  });

  it('enforces dual-stage headers on insertion-beats-merge and rejects headers on single-stage crumbs', () => {
    const insMid = [r('Out-of-order pairs', 15), r('Insertion comparisons', 8), r('Merge comparisons', 6)];
    assert.equal(
      templateReadoutsDifference('insertion', INS_START, deepFreeze(insMid), deepFreeze([h('Insertion sort', 8), h('Merge sort', 6)]), 'running'),
      null,
    );
    assert.ok(
      templateReadoutsDifference('insertion', INS_START, deepFreeze(insMid), deepFreeze([h('Insertion sort', 8), h('Merge sort', 5)]), 'running') !== null,
      'mismatched merge header count must fail',
    );
    assert.ok(
      templateReadoutsDifference('quicksort', deepFreeze([8, 1, 6, 3, 2, 7, 4, 5]), deepFreeze([r('Comparisons', 0)]), deepFreeze([h('Quicksort', 0)]), 'before') !== null,
      'single-stage crumb must not show dual stage headers',
    );
  });
});

describe('monotonicReadoutTransition', () => {
  it('accepts non-decreasing live counts during forward play and flags regressions', () => {
    const s1 = monotonicReadoutTransition(NO_LIVE_READOUTS, deepFreeze({ type: 'sample', runKey: 'r1', playingForward: true, values: [2, 3] }));
    assert.equal(s1.regressed, null);
    const s2 = monotonicReadoutTransition(s1.state, deepFreeze({ type: 'sample', runKey: 'r1', playingForward: true, values: [5, 3] }));
    assert.equal(s2.regressed, null);
    const s3 = monotonicReadoutTransition(s2.state, deepFreeze({ type: 'sample', runKey: 'r1', playingForward: true, values: [4, 3] }));
    assert.ok(typeof s3.regressed === 'string', `expected regression message, got ${show(s3)}`);
  });

  it('resets tracking on pause/scrub, new runKey, or explicit reset', () => {
    const s1 = monotonicReadoutTransition(NO_LIVE_READOUTS, deepFreeze({ type: 'sample', runKey: 'r1', playingForward: true, values: [10] }));
    const paused = monotonicReadoutTransition(s1.state, deepFreeze({ type: 'sample', runKey: 'r1', playingForward: false, values: [4] }));
    assert.equal(paused.regressed, null);
    assert.deepEqual(paused.state, NO_LIVE_READOUTS);
    const newRun = monotonicReadoutTransition(s1.state, deepFreeze({ type: 'sample', runKey: 'r2', playingForward: true, values: [0] }));
    assert.equal(newRun.regressed, null);
    const reset = monotonicReadoutTransition(s1.state, deepFreeze({ type: 'reset' }));
    assert.deepEqual(reset, { state: NO_LIVE_READOUTS, regressed: null });
  });
});

describe('dualSyncDifference', () => {
  const INS_VALS = deepFreeze([5, 3, 8, 1, 7, 2, 6, 4]);
  const INS_SORTED = deepFreeze([1, 2, 3, 4, 5, 6, 7, 8]);
  const UPSET_VALS = deepFreeze([3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9]);
  const tree = (n) => ({ kind: 'tree', id: 'x', treeKind: 'bst', fade: 'still', snapshot: { kind: 'drawn', nodes: Array.from({ length: n }, () => ({})), edges: [] } });
  const sort = (vals, id = 'x') => ({
    kind: 'sort', id, fade: 'still',
    snapshot: {
      kind: 'drawn',
      bars: vals.map((v, i) => ({ x: 70 + i * 60, cx: 95 + i * 60, bottom: 220, height: 40, opacity: 1, label: { kind: 'integer', value: v, cx: 95 + i * 60, cy: 230, opacity: 1 } })),
      shownPointers: [],
    },
  });

  it('requires both stages at 0 and matching original drawings when rewound to slider 0', () => {
    const zeroIns = [r('Out-of-order pairs', 15), r('Insertion comparisons', 0), r('Merge comparisons', 0)];
    assert.equal(dualSyncDifference('insertion', INS_VALS, deepFreeze([sort(INS_VALS, 'ins'), sort(INS_VALS, 'merge')]), deepFreeze(zeroIns), deepFreeze({ status: 'paused', slider: 0 })), null);
    const stuckMerge = [r('Out-of-order pairs', 15), r('Insertion comparisons', 0), r('Merge comparisons', 17)];
    assert.ok(dualSyncDifference('insertion', INS_VALS, deepFreeze([sort(INS_VALS, 'ins'), sort(INS_VALS, 'merge')]), deepFreeze(stuckMerge), deepFreeze({ status: 'paused', slider: 0 })) !== null);
    assert.ok(
      dualSyncDifference('insertion', INS_VALS, deepFreeze([sort(INS_VALS, 'ins'), sort(INS_SORTED, 'merge')]), deepFreeze(zeroIns), deepFreeze({ status: 'paused', slider: 0 })) !== null,
      'zero counters with a stale sorted merge drawing on rewind must fail',
    );
    assert.ok(
      dualSyncDifference('insertion', INS_VALS, deepFreeze([sort([], 'ins'), sort([], 'merge')]), deepFreeze(zeroIns), deepFreeze({ status: 'paused', slider: 0 })) !== null,
      'empty sorting snapshots on rewind must fail',
    );

    const zeroUpset = [r('Margin', 0), r('BST nodes passed', 0), r('AVL nodes passed', 0)];
    assert.equal(dualSyncDifference('upset', UPSET_VALS, deepFreeze([tree(0), tree(0)]), deepFreeze(zeroUpset), deepFreeze({ status: 'paused', slider: 0 })), null);
    assert.ok(dualSyncDifference('upset', UPSET_VALS, deepFreeze([tree(0), tree(14)]), deepFreeze(zeroUpset), deepFreeze({ status: 'paused', slider: 0 })) !== null, 'second tree stuck at 14 nodes on rewind must fail');
  });

  it('requires both stages to have advanced by slider >= 30', () => {
    const okIns = [r('Out-of-order pairs', 15), r('Insertion comparisons', 8), r('Merge comparisons', 6)];
    assert.equal(dualSyncDifference('insertion', INS_VALS, deepFreeze([sort(INS_VALS), sort(INS_VALS)]), deepFreeze(okIns), deepFreeze({ status: 'playing', slider: 40 })), null);
    assert.ok(dualSyncDifference('insertion', INS_VALS, deepFreeze([sort(INS_VALS), sort([])]), deepFreeze(okIns), deepFreeze({ status: 'playing', slider: 40 })) !== null, 'empty second sorting stage mid-run must fail');
    const laggingMerge = [r('Out-of-order pairs', 15), r('Insertion comparisons', 10), r('Merge comparisons', 0)];
    assert.ok(dualSyncDifference('insertion', INS_VALS, deepFreeze([sort(INS_VALS), sort(INS_VALS)]), deepFreeze(laggingMerge), deepFreeze({ status: 'playing', slider: 40 })) !== null, 'lagging merge stage at 0 must fail');

    const okUpset = [r('Margin', -1), r('BST nodes passed', 10), r('AVL nodes passed', 9)];
    assert.equal(dualSyncDifference('upset', UPSET_VALS, deepFreeze([tree(5), tree(4)]), deepFreeze(okUpset), deepFreeze({ status: 'playing', slider: 40 })), null);
    const laggingAvl = [r('Margin', -10), r('BST nodes passed', 10), r('AVL nodes passed', 0)];
    assert.ok(dualSyncDifference('upset', UPSET_VALS, deepFreeze([tree(5), tree(0)]), deepFreeze(laggingAvl), deepFreeze({ status: 'playing', slider: 40 })) !== null, 'lagging AVL stage at 0 nodes must fail');
  });

  it('ignores single-stage crumbs', () => {
    assert.equal(dualSyncDifference('quicksort', INS_VALS, deepFreeze([sort(INS_VALS)]), deepFreeze([r('Comparisons', 0)]), deepFreeze({ status: 'playing', slider: 50 })), null);
  });
});
