// Helpers shared by the stepWatch.ts unit tests (stepWatch.test.mjs,
// bufferWatch.test.mjs and inputWatch.test.mjs): frozen inputs, one assertion
// per observed page, and builders for states, sessions and pages.
import assert from 'node:assert/strict';
import { observe } from './stepWatch.ts';

export const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
export const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

export const SAME = Symbol('the same state object');
export const BROKEN = Symbol('broken');
/** A session carries mayWait: whether the program may be waiting for input now. By default the program's readsInput. */
const sessionOf = (state) => ({ requestId: state.requestId, program: state.program, mayWait: state.program?.readsInput ?? false });

/**
 * Frozen inputs: observe must never mutate them. `expected` is a whole state, SAME (the
 * very same object back) or BROKEN (status broken with the session's requestId and a reason).
 */
export const expectObserve = (state, action, page, expected, why, session = sessionOf(state)) => {
  const [s, sess, a, p] = [deepFreeze(state), deepFreeze(session), deepFreeze(action), deepFreeze(page)];
  const actual = observe(s, sess, a, p);
  const call = `observe(${show(s)}, ${show(sess)}, ${show(a)}, ${show(p)})`;
  if (expected === SAME) {
    assert.equal(actual, s, `${call} should return the same state object because ${why}; got ${show(actual)}${actual === s ? '' : ' (a different object)'}`);
  } else if (expected === BROKEN) {
    assert.equal(actual?.status, 'broken', `${call} should be broken because ${why}; got ${show(actual)}`);
    assert.equal(actual.requestId, sess.requestId, `${call} should be broken for requestId ${sess.requestId}; got ${show(actual)}`);
    assert.ok(typeof actual.reason === 'string' && actual.reason.length > 0, `${call} should give a non-empty reason; got ${show(actual.reason)}`);
  } else {
    assert.deepEqual(actual, expected, `${call} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  }
  return actual;
};

// Programs as measured: hello.c steps on lines 4 5, counter.c on 2 3 4 3 4 3 4 3 6,
// sum_input.c waits for input at step index 1 (lines 4 6); after the number 2 it
// takes two more steps (lines 7 6) and waits again.
export const HELLO = deepFreeze({ name: 'hello.c', lineCount: 6, readsInput: false });
export const COUNTER = deepFreeze({ name: 'counter.c', lineCount: 7, readsInput: false });
export const SUM = deepFreeze({ name: 'sum_input.c', lineCount: 11, readsInput: true });
export const HELLO_LINES = [4, 5];
export const COUNTER_LINES = [2, 3, 4, 3, 4, 3, 4, 3, 6];
export const SUM_LINES = [4, 6];
export const SUM_MORE_LINES = [4, 6, 7, 6];
// A made-up program with 100 steps on lines 3 to 17 of 20, long enough for three full buffers.
export const LONG = deepFreeze({ name: 'long.c', lineCount: 20, readsInput: false });
export const LONG_LINES = deepFreeze(Array.from({ length: 100 }, (_, i) => 3 + ((i * 7) % 15)));

export const session = (requestId, program, mayWait = program.readsInput) => ({ requestId, program, mayWait });
/** A step from a line (null: loaded by a buffer, not shown yet) or a whole step. */
export const toStep = (step) => (step === null || typeof step === 'number' ? { line: step, variables: null } : step);
const inStatus = (status) => (program, steps, index, requestId = 1) => ({ status, requestId, program, steps: steps.map(toStep), index });
export const ready = inStatus('ready');
export const fetching = inStatus('fetching');
export const fetchingThenPlay = inStatus('fetchingThenPlay');
export const finished = inStatus('finished');
/** Step forward or a buffer found the program waiting for input (same fields as ready). */
export const waiting = inStatus('waiting');
/** Ctrl+C ended the session (same fields as finished). */
export const stopped = inStatus('stopped');
export const buffering = (program, steps, index, from, requestId = 1) => ({ ...inStatus('buffering')(program, steps, index, requestId), from });
export const broken = (requestId = 1) => ({ status: 'broken', requestId, reason: 'max went from 2 to 4' });

/**
 * The first `total` of `lines` as the watch knows them: the line at the indexes
 * shown (every index below `shown` when it is a number), null where only loaded.
 */
export const known = (lines, total, shown = total) =>
  lines.slice(0, total).map((line, i) => ((typeof shown === 'number' ? i < shown : shown.includes(i)) ? line : null));

/** The page at `index` of a timeline of `steps`, in a running session with the buttons as they should be. */
export const view = (steps, index, extra = {}) => ({
  max: steps.length - 1, index, line: index >= 0 ? toStep(steps[index]).line : null, variables: null,
  active: true, backDisabled: index <= 0, forwardDisabled: false, buffering: false, ...extra,
});
/** Forward clicked at the latest step, nothing arrived yet: both buttons disabled. */
export const busy = (steps, index = steps.length - 1) => view(steps, index, { backDisabled: true, forwardDisabled: true });
/** A finished session: Play off, forward disabled exactly at the latest step. */
export const ended = (steps, index = steps.length - 1) => view(steps, index, { active: false, forwardDisabled: index === steps.length - 1 });
/** A buffer running: the spinner shows, back works above 0, forward below the latest step shown. */
export const spinning = (steps, index, extra = {}) =>
  view(steps, index, { buffering: true, forwardDisabled: index === steps.length - 1, ...extra });
export const BLANK = view([], -1);
