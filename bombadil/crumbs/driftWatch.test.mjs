// driftWatch.ts (3c.1): pure discriminated-union reducer tests for independent
// queue tracking and explicit ready/running/scoring/over lifecycle.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { simulateDrift } = await import('./driftChecks.ts');
const {
  AWAY_WATCH,
  driftWatchExpectedList,
  driftWatchMove,
  driftWatchOps,
  driftWatchPhase,
  driftWatchSim,
  driftWatchSkipUnreachable,
  driftWatchTransition,
} = await import('./driftWatch.ts');

const START = deepFreeze([8, 3, 6, 1]);
const TARGET = deepFreeze([3, 6, 5, 1]);
const GOAL = 6;
const OP_INS = deepFreeze({ kind: 'insert', value: 9, index: 4 });
const OP_DEL4 = deepFreeze({ kind: 'delete', index: 4 });
const OP_DEL0 = deepFreeze({ kind: 'delete', index: 0 });
const OP_INS5 = deepFreeze({ kind: 'insert', value: 5, index: 2 });

const runEvents = (start, events) => events.reduce((s, e) => driftWatchTransition(deepFreeze(s), deepFreeze(e)), start);

describe('driftWatchTransition: independent operation queue', () => {
  it('tracks add, remove(0) (not last), and clear independently of the DOM', () => {
    const ready = runEvents(AWAY_WATCH, [{ type: 'arrived', arrival: '100:1' }, { type: 'shown' }]);
    assert.equal(ready.status, 'ready');
    assert.deepEqual(driftWatchOps(ready), []);

    const two = runEvents(ready, [{ type: 'add', op: OP_INS }, { type: 'add', op: OP_DEL4 }]);
    assert.deepEqual(driftWatchOps(two), [OP_INS, OP_DEL4]);
    assert.equal(driftWatchMove(two), '100:1:2');

    // Removing index 0 leaves [delete(4)], not [insert(9, 4)].
    const afterRemove0 = driftWatchTransition(deepFreeze(two), { type: 'remove', index: 0 });
    assert.deepEqual(driftWatchOps(afterRemove0), [OP_DEL4]);
    assert.equal(driftWatchMove(afterRemove0), '100:1:3');

    // Out-of-bounds remove is a no-op.
    assert.deepEqual(driftWatchTransition(deepFreeze(afterRemove0), { type: 'remove', index: 5 }), afterRemove0);

    const cleared = driftWatchTransition(deepFreeze(afterRemove0), { type: 'clear' });
    assert.deepEqual(driftWatchOps(cleared), []);
    assert.equal(driftWatchMove(cleared), '100:1:4');
  });
});

describe('driftWatchTransition: running, skip, scoring, over and redraw reset', () => {
  const cheapSim = deepFreeze(simulateDrift(START, TARGET, GOAL, [OP_DEL0, OP_INS5]));
  const missSim = deepFreeze(simulateDrift(START, TARGET, GOAL, [OP_INS]));

  it('separates running -> scoring -> ready, and resets drawingFinal on next editor edit', () => {
    const running = runEvents(AWAY_WATCH, [
      { type: 'arrived', arrival: '200:1' },
      { type: 'shown' },
      { type: 'add', op: OP_DEL0 },
      { type: 'add', op: OP_INS5 },
      { type: 'run', sim: cheapSim },
    ]);
    assert.equal(running.status, 'running');
    assert.equal(running.runId, '200:1:1');
    assert.equal(running.skipped, false);
    assert.equal(driftWatchPhase(running), 'running');
    assert.deepEqual(driftWatchExpectedList(running, START), START);

    const skipped = driftWatchTransition(deepFreeze(running), { type: 'skip' });
    assert.equal(skipped.status, 'running');
    assert.equal(skipped.skipped, true);

    const scoring = driftWatchTransition(deepFreeze(skipped), { type: 'animationDone' });
    assert.equal(scoring.status, 'scoring');
    assert.equal(scoring.runId, '200:1:1');
    assert.equal(scoring.tries.length, 0);
    assert.equal(driftWatchPhase(scoring), 'complete');
    assert.deepEqual(driftWatchExpectedList(scoring, START), TARGET);
    assert.equal(driftWatchSim(scoring), cheapSim);

    const afterTry1 = driftWatchTransition(deepFreeze(scoring), { type: 'scored' });
    assert.equal(afterTry1.status, 'ready');
    assert.equal(afterTry1.tries.length, 1);
    assert.equal(afterTry1.drawingFinal, true);
    assert.equal(driftWatchPhase(afterTry1), 'complete');
    assert.deepEqual(driftWatchExpectedList(afterTry1, START), TARGET);

    // Clearing operations triggers redraw(start), resetting drawingFinal to false.
    const cleared = driftWatchTransition(deepFreeze(afterTry1), { type: 'clear' });
    assert.equal(cleared.status, 'ready');
    assert.equal(cleared.drawingFinal, false);
    assert.equal(driftWatchPhase(cleared), 'before');
    assert.deepEqual(driftWatchExpectedList(cleared, START), START);
    assert.equal(driftWatchSim(cleared), null);
  });

  it('handles fast run completing and scoring between samples and transitions to over on try 3', () => {
    const ready = runEvents(AWAY_WATCH, [
      { type: 'arrived', arrival: '300:1' },
      { type: 'shown' },
      { type: 'add', op: OP_INS },
    ]);
    // Try 1: running -> scored directly (no intermediate scoring sample observed).
    const t1 = runEvents(ready, [{ type: 'run', sim: missSim }, { type: 'scored' }]);
    assert.equal(t1.status, 'ready');
    assert.equal(t1.tries.length, 1);

    // Try 2 & Try 3 -> over.
    const t3 = runEvents(t1, [
      { type: 'run', sim: missSim },
      { type: 'animationDone' },
      { type: 'scored' },
      { type: 'run', sim: cheapSim },
      { type: 'animationDone' },
      { type: 'scored' },
    ]);
    assert.equal(t3.status, 'over');
    assert.equal(t3.tries.length, 3);
    assert.deepEqual(driftWatchExpectedList(t3, START), TARGET);

    // Editor mutations and runs are ignored once over.
    assert.deepEqual(driftWatchTransition(deepFreeze(t3), { type: 'clear' }), t3);
    assert.deepEqual(driftWatchTransition(deepFreeze(t3), { type: 'run', sim: missSim }), t3);

    // Leaving resets to away; new arrival resets to loading.
    assert.deepEqual(driftWatchTransition(deepFreeze(t3), { type: 'left' }), AWAY_WATCH);
    assert.deepEqual(driftWatchTransition(deepFreeze(t3), { type: 'arrived', arrival: '400:2' }), {
      status: 'loading',
      arrival: '400:2',
    });
  });

  it('latches skipUnreachable across natural completion when Skip was never reachable', () => {
    const base = runEvents(AWAY_WATCH, [
      { type: 'arrived', arrival: '500:1' },
      { type: 'shown' },
      { type: 'add', op: OP_INS },
      { type: 'run', sim: missSim },
    ]);
    // Healthy run observing reachable Skip clears check.
    const ok = runEvents(base, [
      { type: 'observeRunning', skipReachable: true },
      { type: 'observeRunning', skipReachable: true },
      { type: 'animationDone' },
      { type: 'scored' },
    ]);
    assert.equal(driftWatchSkipUnreachable(ok), null);

    // Run where Skip has pointer-events: none (never reachable) latches across scoring and ready.
    const bad = runEvents(base, [
      { type: 'observeRunning', skipReachable: false },
      { type: 'observeRunning', skipReachable: false },
      { type: 'animationDone' },
    ]);
    assert.match(driftWatchSkipUnreachable(bad) ?? '', /Skip button was never reachable/);
    const afterScore = driftWatchTransition(deepFreeze(bad), { type: 'scored' });
    assert.match(driftWatchSkipUnreachable(afterScore) ?? '', /Skip button was never reachable/);
  });
});
