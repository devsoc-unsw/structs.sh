// persistDriver.ts (3c.2): pure discriminated-union driver tests verifying
// completion gates (settle never abandons running/scoring), storage gate
// before Skip and mid-run reload, holdRunning, and single-reload semantics.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { beforeArrival, driverStep, initialDriverState } = await import('./persistDriver.ts');

const baseView = (over = {}) =>
  deepFreeze({
    arrival: '1:1',
    loading: false,
    status: 'ready',
    pickedSlot: null,
    storageMatched: true,
    hasSlot: () => true,
    hasRun: true,
    hasSkip: true,
    hasTryAgain: true,
    ...over,
  });

describe('driverStep completion and persistence gates', () => {
  it('settle refuses to advance while running, scoring, loading, or storage mismatched', () => {
    const settleState = deepFreeze({ stage: 'idle', cycle: 0, steps: [{ type: 'settle', ms: 100 }, { type: 'nextScenario' }] });

    for (const bad of [
      baseView({ status: 'running' }),
      baseView({ status: 'scoring' }),
      baseView({ loading: true }),
      baseView({ storageMatched: false }),
    ]) {
      const r = driverStep(settleState, bad, 1000);
      assert.equal(r.command.type, 'wait');
      assert.equal(r.state.stage, 'idle', 'must not even start settle timer while unfinished');
    }

    // Once idle and matched, holds for ms then advances to nextScenario.
    const r1 = driverStep(settleState, baseView({ status: 'over' }), 1000);
    assert.equal(r1.state.stage, 'holding');
    assert.equal(r1.command.type, 'wait');
    const r2 = driverStep(deepFreeze(r1.state), baseView({ status: 'over' }), 1150);
    assert.equal(r2.command.type, 'seedFresh');
  });

  it('holdAndSkip waits for storageMatched before clicking Skip, and reloadMidRun waits for storageMatched', () => {
    const skipState = deepFreeze({ stage: 'holding', cycle: 0, steps: [{ type: 'holdAndSkip', ms: 300 }], since: 1000 });
    const waitUnpersisted = driverStep(skipState, baseView({ status: 'running', storageMatched: false }), 1500);
    assert.equal(waitUnpersisted.command.type, 'wait', 'must not click Skip before held try persists');

    const doSkip = driverStep(skipState, baseView({ status: 'running', storageMatched: true }), 1500);
    assert.equal(doSkip.command.type, 'clickSkip');

    const midRunState = deepFreeze({ stage: 'idle', cycle: 0, steps: [{ type: 'reloadMidRun' }] });
    assert.equal(driverStep(midRunState, baseView({ status: 'running', storageMatched: false }), 2000).command.type, 'wait');
    assert.equal(driverStep(midRunState, baseView({ status: 'running', storageMatched: true }), 2000).command.type, 'reload');
  });

  it('reloading does not double-reload while the new arrival is still loading', () => {
    const start = initialDriverState();
    const s1 = driverStep(deepFreeze(start), baseView({ arrival: '1:1' }), 100);
    assert.equal(s1.command.type, 'seedYesterday');
    assert.equal(s1.state.stage, 'reloading');

    const s2 = driverStep(deepFreeze(s1.state), baseView({ arrival: '1:1' }), 120);
    assert.equal(s2.command.type, 'reload');

    // New arrival '2:2' is still loading -> must Wait, NOT emit another Reload!
    const s3 = driverStep(deepFreeze(s2.state), baseView({ arrival: '2:2', loading: true }), 150);
    assert.equal(s3.command.type, 'wait');

    // Once loaded -> advances to Run.
    const s4 = driverStep(deepFreeze(s3.state), baseView({ arrival: '2:2', loading: false }), 200);
    assert.equal(s4.command.type, 'clickRun');
  });

  it('only a reload still under way may skip the waits: the page it brings is checked first', () => {
    const reloading = (over = {}) => deepFreeze({ stage: 'reloading', cycle: 0, steps: [{ type: 'seedFresh' }], fromArrival: '1:1', setupDone: true, ...over });
    assert.equal(beforeArrival(reloading({ setupDone: false }), '1:1'), true, 'seeded, not reloaded yet');
    assert.equal(beforeArrival(reloading(), '1:1'), true, 'the old page');
    assert.equal(beforeArrival(reloading(), null), true, 'no page yet');
    assert.equal(beforeArrival(reloading(), '2:2'), false, 'the new page');
    assert.equal(beforeArrival(deepFreeze({ stage: 'idle', cycle: 0, steps: [] }), '1:1'), false, 'not reloading');
  });
});
