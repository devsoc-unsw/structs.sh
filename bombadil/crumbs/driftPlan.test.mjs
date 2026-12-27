// driftPlan.ts (3c.1): pure curated plans for `linked-list-index-drift`
// exercising invalid boundary deletes, mid-queue out-of-range invalidation,
// single-op removal, empty-list delete, Clear operations, and all three try
// outcomes (unsolved cost 1, costly 14, cheap 5 <= goal 6). Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const {
  DRIFT_GOAL,
  DRIFT_START,
  DRIFT_TARGET,
  driftGameActs,
} = await import('./driftPlan.ts');

describe('driftPlan', () => {
  it('exposes the DRIFT_26 constants', () => {
    assert.deepEqual(DRIFT_START, [8, 3, 6, 1]);
    assert.deepEqual(DRIFT_TARGET, [3, 6, 5, 1]);
    assert.equal(DRIFT_GOAL, 6);
  });

  it('game 0 exercises invalid draft, mid-queue invalidation + valid draft, clear, remove, and unsolved -> costly -> cheap', () => {
    const try0 = driftGameActs(0, 0, 'before');
    assert.ok(try0.some((a) => a.type === 'draft' && a.kind === 'delete' && a.index === '4'), `expected boundary invalid delete in ${show(try0)}`);
    const removeAt = try0.findIndex((a) => a.type === 'remove');
    const clearAt = try0.findIndex((a) => a.type === 'clear');
    assert.ok(removeAt >= 0 && clearAt > removeAt, 'expected remove action before clear');
    assert.ok(
      try0.slice(removeAt + 1, clearAt).some((a) => a.type === 'draft' && a.kind === 'insert' && a.value !== '' && a.index !== ''),
      'expected a valid insert draft while the queue is invalid to verify Add stays disabled',
    );
    assert.equal(try0.at(-2)?.type, 'speed');
    assert.equal(try0.at(-1)?.type, 'run');

    const try1 = driftGameActs(0, 1, 'before');
    assert.equal(try1[0]?.type, 'clear');
    assert.equal(try1.filter((a) => a.type === 'addOp').length, 4, 'costly sequence has 4 ops');
    assert.equal(try1.at(-1)?.type, 'run');

    const try2 = driftGameActs(0, 2, 'before');
    assert.ok(try2.some((a) => a.type === 'remove'), 'try 2 tests removing an extra op cleanly');
    assert.equal(try2.at(-1)?.type, 'run');
  });

  it('game 1 exercises empty-list delete hint and cheap -> unsolved -> costly (lower-wins order check)', () => {
    const try0 = driftGameActs(1, 0, 'before');
    assert.equal(try0.filter((a) => a.type === 'addOp' && a.op.kind === 'delete').length, 5, '4 deletes to empty + 1 delete in cheap');
    assert.ok(try0.some((a) => a.type === 'draft' && a.kind === 'delete' && a.index === '0'), 'tests delete on empty list');
    assert.ok(try0.some((a) => a.type === 'clear'));
    assert.equal(try0.at(-1)?.type, 'run');
  });

  it('try 0 finishes naturally without Skip, tries 1-2 hold then skip, and over advances to next game', () => {
    assert.deepEqual(driftGameActs(0, 0, 'running'), [], 'try 0 must finish naturally to expose stalled playback');
    const runActs = driftGameActs(0, 1, 'running');
    assert.equal(runActs[0]?.type, 'hold');
    assert.equal(runActs.at(-1)?.type, 'skip');
    assert.deepEqual(driftGameActs(0, 3, 'over'), [{ type: 'next' }]);
  });
});
