// consoleWatch.ts: the console's input line and what was typed into it, as a
// pure reducer over console events (2b.3). In a session the input holds the
// draft; without one it holds the prompt plus the draft.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inputValueOf, NO_CONSOLE_SESSION, PROMPT, transition } from './consoleWatch.ts';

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

const NONE = { status: 'noSession' };
const open = ({ requestId = 1, draft = '', lines = [], eof = false, echoed = [] } = {}) =>
  ({ status: 'open', requestId, draft, input: { lines, eof }, echoed });
const closed = (how, { requestId = 1, draft = '', lines = [], eof = false, echoed = [] } = {}) =>
  ({ status: 'closed', how, requestId, draft, input: { lines, eof }, echoed });

const started = (requestId) => ({ type: 'sessionStarted', requestId });
const typed = (text) => ({ type: 'typed', text });
const ERASED = { type: 'erased' };
const SUBMITTED = { type: 'submitted' };
const INPUT_ENDED = { type: 'inputEnded' };
const INTERRUPTED = { type: 'interrupted' };
const GONE = { type: 'sessionGone' };
const FILE_OPENED = { type: 'fileOpened' };
const finished = (requestId) => ({ type: 'finished', requestId });
const ALL_BUT_STARTED = [typed('5'), ERASED, SUBMITTED, INPUT_ENDED, INTERRUPTED, GONE, FILE_OPENED, finished(1)];

describe('PROMPT and NO_CONSOLE_SESSION', () => {
  it('are the measured prompt (with its trailing space) and the noSession state', () => {
    assert.equal(PROMPT, 'structs.sh/root % ', `PROMPT should be "structs.sh/root % " (trailing space), what the input holds without a session; got ${show(PROMPT)}`);
    assert.deepEqual(NO_CONSOLE_SESSION, NONE, `NO_CONSOLE_SESSION should be ${show(NONE)}; got ${show(NO_CONSOLE_SESSION)}`);
  });
});

describe('transition from noSession', () => {
  it('opens a fresh watch on sessionStarted', () => {
    expectNext(NONE, started(1), open({ requestId: 1 }), 'a session began: empty draft, no input, nothing echoed');
    expectNext(NONE, started(7), open({ requestId: 7 }), 'any requestId starts a session from noSession');
  });
  it('ignores everything else, returning the same object', () => {
    for (const event of ALL_BUT_STARTED) expectSame(NONE, event, `noSession ignores ${event.type}`);
  });
});

describe('transition on sessionStarted and sessionGone', () => {
  const busy = { requestId: 3, draft: '12', lines: ['5', ''], eof: true, echoed: ['5'] };
  it('a newer requestId starts a fresh open watch from open or closed', () => {
    expectNext(open(busy), started(4), open({ requestId: 4 }), 'a new session: the old draft, input and echoes are dropped');
    expectNext(closed('finished', busy), started(9), open({ requestId: 9 }), 'a new session after the end');
    expectNext(closed('stopped', busy), started(4), open({ requestId: 4 }), 'a new session after Ctrl+C');
  });
  it('a requestId not newer than the one held is ignored', () => {
    expectSame(open(busy), started(3), 'requestId 3 is the session already held');
    expectSame(open(busy), started(2), 'requestId 2 is older than 3');
    expectSame(closed('finished', busy), started(3), 'requestId 3 is the session that just ended');
  });
  it('sessionGone (Compile clicked, reload) leaves for noSession', () => {
    expectNext(open(busy), GONE, NONE, 'Compile was clicked during a session');
    expectNext(closed('stopped', busy), GONE, NONE, 'Compile was clicked after the session ended');
  });
});

describe('transition on typed and erased', () => {
  it('appends to the draft in open and closed', () => {
    expectNext(open(), typed('12'), open({ draft: '12' }), 'typed "12" into an empty draft');
    expectNext(open({ draft: '12' }), typed('3'), open({ draft: '123' }), 'typed "3" after "12"');
    expectNext(open({ draft: '1' }), typed(' -x '), open({ draft: '1 -x ' }), 'any text, spaces kept');
    expectNext(closed('finished', { draft: '9' }), typed('8'), closed('finished', { draft: '98' }), 'after the end typing goes to the prompt');
  });
  it('erased drops the last character of the draft', () => {
    expectNext(open({ draft: '123' }), ERASED, open({ draft: '12' }), 'Backspace');
    expectNext(open({ draft: '1' }), ERASED, open(), 'Backspace on one character');
    expectNext(closed('stopped', { draft: '98' }), ERASED, closed('stopped', { draft: '9' }), 'Backspace at the prompt');
  });
  it('changes nothing for empty text or an empty draft', () => {
    expectSame(open({ draft: '12' }), typed(''), 'nothing was typed');
    expectSame(open(), ERASED, 'Backspace with an empty draft: the prompt cannot be deleted either');
    expectSame(closed('finished'), ERASED, 'Backspace at an empty prompt');
  });
});

describe('transition on submitted (Enter)', () => {
  it('in open without end of input: the draft is echoed and reaches the program', () => {
    expectNext(open({ draft: '5' }), SUBMITTED, open({ lines: ['5'], echoed: ['5'] }), '"5" + Enter');
    expectNext(open({ draft: '3 4', lines: ['1'], echoed: ['1'] }), SUBMITTED, open({ lines: ['1', '3 4'], echoed: ['1', '3 4'] }), 'a second line');
    expectNext(open({ draft: 'x' }), SUBMITTED, open({ lines: ['x'], echoed: ['x'] }), 'junk reaches the program too');
  });
  it('in open, an empty draft reaches the program but is not echoed (blank lines are not shown)', () => {
    expectNext(open(), SUBMITTED, open({ lines: [''] }), 'Enter on an empty draft');
    expectNext(open({ lines: ['2'], echoed: ['2'] }), SUBMITTED, open({ lines: ['2', ''], echoed: ['2'] }), 'a blank line after a number');
  });
  it('in open after end of input: echoed only, never reaching the program', () => {
    expectNext(open({ draft: '5', eof: true }), SUBMITTED, open({ eof: true, echoed: ['5'] }), 'lines after Ctrl+D are shown but not sent');
    expectNext(open({ draft: '6', lines: ['1'], eof: true, echoed: ['1'] }), SUBMITTED, open({ lines: ['1'], eof: true, echoed: ['1', '6'] }), 'the input stays as it was at Ctrl+D');
    expectSame(open({ eof: true, lines: ['1'], echoed: ['1'] }), SUBMITTED, 'an empty draft after Ctrl+D changes nothing');
  });
  it('in closed: the prompt plus the draft is echoed, never reaching the program', () => {
    expectNext(closed('finished', { draft: '9', lines: ['7'], echoed: ['7'] }), SUBMITTED, closed('finished', { lines: ['7'], echoed: ['7', `${PROMPT}9`] }), 'measured: 9 + Enter after the end shows "structs.sh/root % 9"');
    expectNext(closed('stopped', { draft: '1' }), SUBMITTED, closed('stopped', { echoed: [`${PROMPT}1`] }), 'after Ctrl+C');
    expectNext(closed('finished'), SUBMITTED, closed('finished', { echoed: [PROMPT] }), 'the shown line is the prompt itself, which is not empty');
  });
});

describe('transition on inputEnded (Ctrl+D)', () => {
  it('marks end of input in open and keeps the draft', () => {
    expectNext(open({ draft: '12', lines: ['3'], echoed: ['3'] }), INPUT_ENDED, open({ draft: '12', lines: ['3'], eof: true, echoed: ['3'] }), 'measured: the draft stays');
  });
  it('changes nothing the second time or after the end', () => {
    expectSame(open({ eof: true }), INPUT_ENDED, 'inputEnded twice');
    expectSame(closed('finished'), INPUT_ENDED, 'the session already ended');
    expectSame(closed('stopped', { draft: '4' }), INPUT_ENDED, 'the session was stopped');
  });
});

describe('transition on interrupted (Ctrl+C) and finished', () => {
  const busy = { requestId: 2, draft: '12', lines: ['3'], echoed: ['3'] };
  const after = { requestId: 2, lines: ['3'], echoed: ['3'] };
  it('close an open watch with that how, clearing the draft', () => {
    expectNext(open(busy), INTERRUPTED, closed('stopped', after), 'Ctrl+C ends the session at once and resets the input');
    expectNext(open(busy), finished(2), closed('finished', after), 'the program came to its own end');
    expectNext(open({ ...busy, eof: true }), finished(2), closed('finished', { ...after, eof: true }), 'end of input is kept');
  });
  it('ignore finished for another requestId', () => {
    expectSame(open(busy), finished(1), 'requestId 1 is an older session');
    expectSame(open(busy), finished(3), 'requestId 3 is not this session');
  });
  it('change nothing once closed', () => {
    for (const how of ['finished', 'stopped']) {
      expectSame(closed(how, after), INTERRUPTED, `Ctrl+C after the session ${how}`);
      expectSame(closed(how, after), finished(2), `finished after the session ${how}`);
      expectSame(closed(how, { ...after, draft: '9' }), INTERRUPTED, `Ctrl+C with a draft at the prompt after ${how}`);
    }
  });
});

describe('transition on fileOpened', () => {
  it('clears the draft (B3: another file selected resets the input)', () => {
    expectNext(open({ draft: '12', lines: ['3'], echoed: ['3'] }), FILE_OPENED, open({ lines: ['3'], echoed: ['3'] }), 'a half-typed line is lost');
    expectNext(closed('finished', { draft: '9' }), FILE_OPENED, closed('finished'), 'at the prompt too');
  });
  it('changes nothing with an empty draft', () => {
    expectSame(open({ lines: ['3'] }), FILE_OPENED, 'nothing to clear');
    expectSame(closed('stopped'), FILE_OPENED, 'nothing to clear at the prompt');
  });
});

describe('inputValueOf', () => {
  it('is the prompt, the draft, or the prompt plus the draft', () => {
    for (const [state, expected, why] of [
      [NONE, PROMPT, 'no session: the prompt'],
      [open(), '', 'a session starts with an empty input'],
      [open({ draft: '12', eof: true }), '12', 'the draft in a session'],
      [closed('finished'), PROMPT, 'after the end: the prompt'],
      [closed('stopped', { draft: '9' }), `${PROMPT}9`, 'typing after the end appends to the prompt'],
    ]) {
      const actual = inputValueOf(deepFreeze(state));
      assert.equal(actual, expected, `inputValueOf(${show(state)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
    }
  });
});

describe('a whole session', () => {
  it('list_length_recursive.c: a size, values with a Backspace, the end, typing at the prompt, a new session', () => {
    let s = NO_CONSOLE_SESSION;
    for (const [event, expected, why] of [
      [started(1), open(), 'Compile started a session'],
      [typed('2'), open({ draft: '2' }), 'the size'],
      [SUBMITTED, open({ lines: ['2'], echoed: ['2'] }), 'sent'],
      [typed('5 6'), open({ draft: '5 6', lines: ['2'], echoed: ['2'] }), 'both values on one line'],
      [ERASED, open({ draft: '5 ', lines: ['2'], echoed: ['2'] }), 'Backspace'],
      [typed('7'), open({ draft: '5 7', lines: ['2'], echoed: ['2'] }), 'corrected'],
      [SUBMITTED, open({ lines: ['2', '5 7'], echoed: ['2', '5 7'] }), 'sent'],
      [finished(1), closed('finished', { lines: ['2', '5 7'], echoed: ['2', '5 7'] }), 'the program ended'],
      [typed('9'), closed('finished', { draft: '9', lines: ['2', '5 7'], echoed: ['2', '5 7'] }), 'typed at the prompt'],
      [SUBMITTED, closed('finished', { lines: ['2', '5 7'], echoed: ['2', '5 7', `${PROMPT}9`] }), 'shown, nothing else happens'],
      [started(2), open({ requestId: 2 }), 'Compile again'],
    ]) s = expectNext(s, event, expected, why);
  });
  it('sum_input.c: a number, Ctrl+D with a draft, a line after it, Ctrl+C', () => {
    let s = NO_CONSOLE_SESSION;
    for (const [event, expected, why] of [
      [started(5), open({ requestId: 5 }), 'Compile started a session'],
      [typed('7'), open({ requestId: 5, draft: '7' }), 'a number'],
      [SUBMITTED, open({ requestId: 5, lines: ['7'], echoed: ['7'] }), 'sent'],
      [typed('8'), open({ requestId: 5, draft: '8', lines: ['7'], echoed: ['7'] }), 'a draft'],
      [INPUT_ENDED, open({ requestId: 5, draft: '8', lines: ['7'], eof: true, echoed: ['7'] }), 'Ctrl+D: the draft stays'],
      [SUBMITTED, open({ requestId: 5, lines: ['7'], eof: true, echoed: ['7', '8'] }), 'shown, not sent'],
      [finished(4), open({ requestId: 5, lines: ['7'], eof: true, echoed: ['7', '8'] }), 'an older session\'s end is ignored'],
      [INTERRUPTED, closed('stopped', { requestId: 5, lines: ['7'], eof: true, echoed: ['7', '8'] }), 'Ctrl+C'],
      [GONE, NONE, 'Compile clicked'],
      [typed('1'), NONE, 'no session: ignored'],
    ]) s = expectNext(s, event, expected, why);
  });
});
