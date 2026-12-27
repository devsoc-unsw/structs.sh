import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { IDLE_WATCH, transition } from './compileWatch.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
const call = (state, event) => `transition(${show(state)}, ${show(event)})`;

/** Frozen state and event: the reducer must never mutate its inputs. */
const expectNext = (state, event, expected, why) => {
  const [s, e] = [deepFreeze(state), deepFreeze(event)];
  const actual = transition(s, e);
  assert.deepEqual(actual, expected, `${call(s, e)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
};
/** Ignored events return the very same state object, not a copy. */
const expectSame = (state, event, why) => {
  const [s, e] = [deepFreeze(state), deepFreeze(event)];
  const actual = transition(s, e);
  assert.equal(actual, s, `${call(s, e)} should return the same state object because ${why}; got ${show(actual)}${actual === s ? '' : ' (a different object)'}`);
  return actual;
};

const COUNTER = deepFreeze({ name: 'counter.c', expected: 'starts' });
const BROKEN = deepFreeze({ name: 'compile_error.c', expected: 'compileError' });

const click = (requestId, program) => ({ type: 'compileClicked', requestId, program });
const settled = (requestId, outcome) => ({ type: 'settled', requestId, outcome });
const opened = (name) => ({ type: 'fileOpened', name });

const idle = () => ({ status: 'idle' });
const compiling = (requestId = 5, program = COUNTER, fileSwitched = false, interruptions = 0) => ({
  status: 'compiling', requestId, program, fileSwitched, interruptions,
});
const started = (requestId = 5, program = COUNTER, fileSwitched = false) => ({ status: 'started', requestId, program, fileSwitched });
const rejected = (requestId = 5, program = BROKEN) => ({ status: 'rejected', requestId, program });
const cancelled = (requestId = 5, program = COUNTER) => ({ status: 'cancelled', requestId, program });
const INTERRUPTED = { type: 'interrupted' };

describe('IDLE_WATCH', () => {
  it('is the idle state', () => {
    assert.deepEqual(IDLE_WATCH, { status: 'idle' }, `IDLE_WATCH should be {"status":"idle"}; got ${show(IDLE_WATCH)}`);
  });
});

describe('transition from idle', () => {
  it('starts compiling a known program and goes nowhere without one', () => {
    expectNext(idle(), click(1, COUNTER), compiling(1, COUNTER, false, 0), 'clicking Compile with a file open starts a compile with no interruptions');
    expectNext(idle(), click(1, null), idle(), 'with no file open Compile only shows a toast');
  });
  it('ignores settled and fileOpened', () => {
    expectSame(idle(), settled(1, 'started'), 'no compile is running, so there is nothing to settle');
    expectSame(idle(), settled(1, 'rejected'), 'no compile is running, so there is nothing to settle');
    expectSame(idle(), opened('counter.c'), 'opening a file with no compile running changes nothing');
  });
});

describe('transition from compiling', () => {
  it('a newer compileClicked interrupts and counts the interruption', () => {
    expectNext(compiling(5, COUNTER, false, 0), click(6, BROKEN), compiling(6, BROKEN, false, 1), 'interrupting a compile adds 1 to 0 interruptions');
    expectNext(compiling(5, COUNTER, true, 2), click(9, COUNTER), compiling(9, COUNTER, false, 3), 'interruptions carry over (2 + 1) and fileSwitched resets for the new compile');
    expectNext(compiling(5, COUNTER, false, 4), click(6, null), idle(), 'a newer Compile with no file open leaves nothing compiling');
  });
  it('ignores a compileClicked whose requestId is not newer', () => {
    expectSame(compiling(5), click(5, BROKEN), 'requestId 5 equals the current one, so it is stale');
    expectSame(compiling(5), click(4, BROKEN), 'requestId 4 is older than the current 5');
    expectSame(compiling(5, COUNTER, true, 2), click(3, COUNTER), 'requestId 3 is older than the current 5');
  });
  it('settles only for its own requestId', () => {
    expectNext(compiling(5, COUNTER, false, 2), settled(5, 'started'), started(5, COUNTER, false), 'matching requestId; interruptions are dropped');
    expectNext(compiling(5, COUNTER, true, 0), settled(5, 'started'), started(5, COUNTER, true), 'started keeps fileSwitched');
    expectNext(compiling(5, BROKEN, false, 1), settled(5, 'rejected'), rejected(5, BROKEN), 'matching requestId rejects');
    expectNext(compiling(5, BROKEN, true, 0), settled(5, 'rejected'), rejected(5, BROKEN), 'rejected drops fileSwitched');
    expectSame(compiling(5), settled(4, 'started'), 'requestId 4 belongs to a superseded compile');
    expectSame(compiling(5), settled(4, 'rejected'), 'requestId 4 belongs to a superseded compile');
    expectSame(compiling(5), settled(6, 'started'), 'requestId 6 does not match the running compile 5');
  });
  it('marks a switch to another file, permanently', () => {
    expectNext(compiling(5, COUNTER, false, 3), opened('hello.c'), compiling(5, COUNTER, true, 3), 'a different file was opened mid-compile; interruptions are kept');
    expectSame(compiling(5, COUNTER, false, 0), opened('counter.c'), 'reopening the compiled file is not a switch');
    expectSame(compiling(5, COUNTER, true, 0), opened('counter.c'), 'returning to the original file does not clear fileSwitched (the wrong gcc line stays in the console)');
    expectSame(compiling(5, COUNTER, true, 0), opened('bst.c'), 'already switched');
  });
});

describe('transition from started', () => {
  it('a newer compileClicked starts a fresh compile with no interruptions', () => {
    expectNext(started(5, COUNTER, true), click(6, BROKEN), compiling(6, BROKEN, false, 0), 'a settled compile is not interrupted');
    expectNext(started(5), click(6, null), idle(), 'Compile with no file open');
  });
  it('ignores stale clicks and any settled', () => {
    expectSame(started(5), click(5, BROKEN), 'requestId 5 is not newer than 5');
    expectSame(started(5), click(2, BROKEN), 'requestId 2 is older than 5');
    expectSame(started(5), settled(5, 'started'), 'settled applies only while compiling');
    expectSame(started(5), settled(5, 'rejected'), 'settled applies only while compiling');
  });
  it('marks a switch to another file, permanently', () => {
    expectNext(started(5, COUNTER, false), opened('hello.c'), started(5, COUNTER, true), 'a different file was opened during the session');
    expectSame(started(5, COUNTER, false), opened('counter.c'), 'reopening the session file is not a switch');
    expectSame(started(5, COUNTER, true), opened('counter.c'), 'returning to the session file does not clear fileSwitched');
    expectSame(started(5, COUNTER, true), opened('hello.c'), 'already switched');
  });
});

describe('transition from rejected', () => {
  it('a newer compileClicked starts a fresh compile with no interruptions', () => {
    expectNext(rejected(5), click(6, COUNTER), compiling(6, COUNTER, false, 0), 'a rejected compile is not interrupted');
    expectNext(rejected(5), click(6, null), idle(), 'Compile with no file open');
  });
  it('ignores stale clicks, settled and fileOpened', () => {
    expectSame(rejected(5), click(5, COUNTER), 'requestId 5 is not newer than 5');
    expectSame(rejected(5), click(1, COUNTER), 'requestId 1 is older than 5');
    expectSame(rejected(5), settled(5, 'rejected'), 'settled applies only while compiling');
    expectSame(rejected(5), settled(5, 'started'), 'settled applies only while compiling');
    expectSame(rejected(5), opened('hello.c'), 'fileOpened matters only in compiling/started');
  });
});

describe('transition sequences', () => {
  it('counts consecutive interruptions and resets them after settling', () => {
    let s = expectNext(IDLE_WATCH, click(1, COUNTER), compiling(1, COUNTER, false, 0), 'first compile');
    s = expectNext(s, click(2, COUNTER), compiling(2, COUNTER, false, 1), 'first interruption');
    s = expectNext(s, click(3, BROKEN), compiling(3, BROKEN, false, 2), 'second interruption');
    s = expectNext(s, settled(3, 'rejected'), rejected(3, BROKEN), 'the latest compile settles');
    expectNext(s, click(4, COUNTER), compiling(4, COUNTER, false, 0), 'interruptions restart after a settled compile');
  });

  it("carries an 'either' program like any other", () => {
    const typed = deepFreeze({ name: 'counter.c', expected: 'either' });
    const s = expectNext(IDLE_WATCH, click(1, typed), compiling(1, typed, false, 0), 'hand-typed code compiles like a known program');
    expectNext(s, settled(1, 'rejected'), rejected(1, typed), 'either may be rejected; the reducer does not judge outcomes');
  });

  it('never lets a superseded compile show its late result', () => {
    let s = expectNext(IDLE_WATCH, click(1, COUNTER), compiling(1, COUNTER, false, 0), 'compile counter.c');
    s = expectNext(s, click(2, BROKEN), compiling(2, BROKEN, false, 1), 'compile_error.c supersedes counter.c');
    s = expectSame(s, settled(1, 'started'), 'counter.c (request 1) finishing late must be ignored');
    s = expectNext(s, opened('counter.c'), compiling(2, BROKEN, true, 1), 'counter.c is now a different file from the running compile_error.c');
    s = expectNext(s, settled(2, 'rejected'), rejected(2, BROKEN), 'the current compile is rejected');
    s = expectSame(s, settled(1, 'started'), 'request 1 is still stale after request 2 settled');
    s = expectSame(s, click(2, COUNTER), 'a replayed click for request 2 is stale');
    s = expectNext(s, click(3, COUNTER), compiling(3, COUNTER, false, 0), 'a fresh compile after the rejection');
    expectNext(s, settled(3, 'started'), started(3, COUNTER, false), 'the fresh compile starts');
  });
});

describe('transition on interrupted (Ctrl+C during a compile, 2b.3)', () => {
  it('cancels a running compile, keeping its requestId and program', () => {
    expectNext(compiling(5, COUNTER, false, 0), INTERRUPTED, cancelled(5, COUNTER), 'Ctrl+C dropped the compile; fileSwitched and interruptions are dropped');
    expectNext(compiling(7, BROKEN, true, 2), INTERRUPTED, cancelled(7, BROKEN), 'Ctrl+C after two interruptions and a file switch');
  });
  it('changes nothing in any other status', () => {
    for (const [state, why] of [
      [idle(), 'no compile is running'],
      [started(5), 'a session runs: Ctrl+C stops the program, not the compile'],
      [rejected(5), 'the compile is over'],
      [cancelled(5), 'already cancelled'],
    ]) expectSame(state, INTERRUPTED, why);
  });
});

describe('transition from cancelled', () => {
  it('a newer compileClicked starts a fresh compile as from idle (interruptions 0)', () => {
    expectNext(cancelled(5), click(6, BROKEN), compiling(6, BROKEN, false, 0), 'measured: the next Compile works normally');
    expectNext(cancelled(5), click(6, null), idle(), 'Compile with no file open');
  });
  it('ignores stale clicks, settled and fileOpened', () => {
    expectSame(cancelled(5), click(5, COUNTER), 'requestId 5 is not newer than 5');
    expectSame(cancelled(5), click(3, COUNTER), 'requestId 3 is older than 5');
    expectSame(cancelled(5), settled(5, 'started'), 'the dropped compile never settles: the page stays cleared');
    expectSame(cancelled(5), settled(5, 'rejected'), 'the dropped compile never settles');
    expectSame(cancelled(5), opened('hello.c'), 'no compile or session to switch away from');
  });
  it('a whole Compile, Ctrl+C, late result, Compile sequence', () => {
    let s = expectNext(IDLE_WATCH, click(1, COUNTER), compiling(1, COUNTER, false, 0), 'Compile');
    s = expectNext(s, INTERRUPTED, cancelled(1, COUNTER), 'Ctrl+C in the same tick');
    s = expectSame(s, settled(1, 'started'), 'the dropped compile must not start a session');
    expectNext(s, click(2, COUNTER), compiling(2, COUNTER, false, 0), 'the next Compile');
  });
});
