// consoleChecks.ts: whether the console lines fit a console watch and the
// program's expected run (2b.3). gcc command lines are dropped first; the rest
// must interleave every echoed line (in order) with the program's lines P (in
// order). Console text below is as measured on the real page.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { consoleProblem } from './consoleChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const PROMPT = 'structs.sh/root % ';
const gcc = (name) => `${PROMPT}gcc -g ${name} -o a`;
const SUM_GCC = gcc('sum_input.c');
const LIST_GCC = gcc('list_length_recursive.c');
const EXIT_0 = 'The program finished with exit code 0.';
const EXIT_1 = 'The program finished with exit code 1.';
const STOPPED = 'The program was stopped.';

const NONE = { status: 'noSession' };
const watch = (status, how, echoed, lines = [], eof = false) =>
  status === 'open'
    ? { status, requestId: 1, draft: '', input: { lines, eof }, echoed }
    : { status, how, requestId: 1, draft: '', input: { lines, eof }, echoed };
const open = (echoed, lines = echoed) => watch('open', null, echoed, lines);
const finishedWith = (echoed, lines = echoed) => watch('closed', 'finished', echoed, lines);
const stoppedWith = (echoed, lines = echoed) => watch('closed', 'stopped', echoed, lines);

const WAITS = { status: 'waits' };
const UNKNOWN = { status: 'unknown' };
const ends = (output, exitCode = 0) => ({ status: 'ends', output, exitCode });
const SUM_7 = ends(['total 7']);
const LIST_56 = ends(['Enter list size: Enter list values: List: 5 -> 6 -> X', 'Length of linked list: 2']);
const LIST_EMPTY = ends(['Enter list size: List: X', 'Length of linked list: 0']);
const LIST_BAD = ends(['error: invalid list size', 'Enter list size: '], 1);

const call = (w, run, lines) => `consoleProblem(${show(w)}, ${show(run)}, ${show(lines)})`;
/** Rows of [watch, run, console lines, why]: all fine (null). */
const expectFine = (rows) => {
  for (const [w, run, lines, why] of rows) {
    const actual = consoleProblem(deepFreeze(w), deepFreeze(run), deepFreeze(lines));
    assert.equal(actual, null, `${call(w, run, lines)} should be null (the console is right) because ${why}; got ${show(actual)}`);
  }
};
/** Rows of [watch, run, console lines, why]: each a problem (a non-empty reason). */
const expectProblem = (rows) => {
  for (const [w, run, lines, why] of rows) {
    const actual = consoleProblem(deepFreeze(w), deepFreeze(run), deepFreeze(lines));
    assert.ok(typeof actual === 'string' && actual.length > 0, `${call(w, run, lines)} should be a non-empty reason because ${why}; got ${show(actual)}`);
  }
};

describe('consoleProblem without a session', () => {
  it('is always null', () => {
    expectFine([
      [NONE, WAITS, [], 'nothing to check'],
      [NONE, SUM_7, [SUM_GCC, 'junk', STOPPED, EXIT_0], 'noSession checks nothing, whatever is shown'],
      [NONE, UNKNOWN, [`${PROMPT}9`], 'a line typed at the prompt with no session'],
    ]);
  });
});

describe('consoleProblem in an open session', () => {
  it('waits: exactly the echoed lines, in order, after the gcc line', () => {
    expectFine([
      [open([]), WAITS, [SUM_GCC], 'nothing typed, nothing printed yet'],
      [open([]), WAITS, [], 'the gcc line may not be printed yet'],
      [open(['2']), WAITS, [SUM_GCC, '2'], 'one line typed'],
      [open(['3 4', '1'], ['3 4', '', '1']), WAITS, [SUM_GCC, '3 4', '1'], 'a blank line reached the program but is not shown'],
      [open(['2']), WAITS, [LIST_GCC, '2'], 'B13: the list program\'s pending prompt is not shown while it waits'],
    ]);
    expectProblem([
      [open([]), WAITS, [SUM_GCC, 'total 0'], 'output while the program still waits'],
      [open([]), WAITS, [LIST_GCC, 'Enter list size: '], 'B13 gate: the model expects no output while the program waits'],
      [open(['7']), WAITS, [SUM_GCC], 'the typed line 7 is missing'],
      [open(['7', 'x']), WAITS, [SUM_GCC, 'x', '7'], 'typed lines out of order'],
      [open(['7']), WAITS, [SUM_GCC, '7', '7'], 'a line shown twice'],
      [open(['7']), WAITS, [SUM_GCC, '7', EXIT_0], 'an end line while the session is open'],
      [open(['7']), WAITS, [SUM_GCC, '7', STOPPED], 'a stop line while the session is open'],
    ]);
  });
  it('ends: the echoed lines with any first part of the output, no end line', () => {
    const typed = ['7', 'x'];
    expectFine([
      [open(typed), SUM_7, [SUM_GCC, '7', 'x'], 'the output is not shown yet'],
      [open(typed), SUM_7, [SUM_GCC, '7', 'x', 'total 7'], 'the output is shown, the end line not yet'],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, '2', '5', '6', LIST_56.output[0]], 'the first output line only'],
      [open(['2', '5', '6', '1']), LIST_56, [LIST_GCC, '2', '5', '6', ...LIST_56.output, '1'], 'a line typed after the output'],
    ]);
    expectProblem([
      [open(typed), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_0], 'an end line while the session is open'],
      [open(typed), SUM_7, [SUM_GCC, '7', 'x', 'total 8'], 'another total'],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, '2', '5', '6', LIST_56.output[1]], 'the second output line without the first is no first part'],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, '2', '5', '6', LIST_56.output[1], LIST_56.output[0]], 'output lines out of order'],
    ]);
  });
});

describe('consoleProblem after the program finished', () => {
  it('ends: all of the output, then the end line with the exit code', () => {
    expectFine([
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_0], 'measured: 7 then x'],
      [finishedWith([]), ends(['total 0']), [SUM_GCC, 'total 0', EXIT_0], 'Ctrl+D before any number: nothing echoed'],
      [finishedWith(['2', '5', '6']), LIST_56, [LIST_GCC, '2', '5', '6', ...LIST_56.output, EXIT_0], 'measured: size 2, values 5 and 6'],
      [finishedWith(['0']), LIST_EMPTY, [LIST_GCC, '0', ...LIST_EMPTY.output, EXIT_0], 'size 0'],
      [finishedWith(['-1']), LIST_BAD, [LIST_GCC, '-1', 'error: invalid list size', 'Enter list size: ', EXIT_1], 'size -1: exit code 1, the prompt with its trailing space'],
    ]);
    expectProblem([
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7'], 'no end line'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', EXIT_0], 'the output is missing'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_1], 'exit code 1, expected 0'],
      [finishedWith(['-1']), LIST_BAD, [LIST_GCC, '-1', 'error: invalid list size', 'Enter list size: ', EXIT_0], 'exit code 0, expected 1'],
      [finishedWith(['-1']), LIST_BAD, [LIST_GCC, '-1', 'error: invalid list size', 'Enter list size:', EXIT_1], 'the trailing space of the pending prompt is real'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', STOPPED], 'stopped, but the program finished'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', EXIT_0, 'total 7'], 'output after the end line'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, 'x', '7', 'total 7', EXIT_0], 'typed lines out of order'],
      [finishedWith(['2', '5', '6']), LIST_56, [LIST_GCC, '2', '5', '6', LIST_56.output[0], EXIT_0], 'the last output line is missing'],
    ]);
  });
  it('waits: always a problem (it ended while it should wait)', () => {
    expectProblem([
      [finishedWith(['2']), WAITS, [SUM_GCC, '2', 'total 2', EXIT_0], 'sum_input.c ended without end of input'],
      [finishedWith([]), WAITS, [SUM_GCC, EXIT_0], 'ended with nothing typed'],
      [finishedWith([]), WAITS, [], 'nothing shown at all'],
    ]);
  });
  it('lines typed at the prompt come after the end line', () => {
    const echoed = ['7', 'x', `${PROMPT}9`, `${PROMPT}10`];
    expectFine([
      [finishedWith(echoed, ['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_0, `${PROMPT}9`, `${PROMPT}10`], 'measured: 9 + Enter after the end'],
    ]);
    expectProblem([
      [finishedWith(echoed, ['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', `${PROMPT}9`, EXIT_0, `${PROMPT}10`], 'a prompt line before the end line'],
      [finishedWith(echoed, ['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_0, `${PROMPT}9`], 'the second prompt line is missing'],
    ]);
  });
});

describe('consoleProblem after Ctrl+C (closed, stopped)', () => {
  it('waits: no output, then the stop line', () => {
    expectFine([
      [stoppedWith([]), WAITS, [SUM_GCC, STOPPED], 'stopped before any input'],
      [stoppedWith(['2']), WAITS, [SUM_GCC, '2', STOPPED], 'stopped while it waited again'],
      [stoppedWith(['2', `${PROMPT}9`], ['2']), WAITS, [SUM_GCC, '2', STOPPED, `${PROMPT}9`], 'typed at the prompt after the stop'],
    ]);
    expectProblem([
      [stoppedWith(['2']), WAITS, [SUM_GCC, '2'], 'no stop line'],
      [stoppedWith(['2']), WAITS, [SUM_GCC, '2', 'total 2', STOPPED], 'output from a program that waits'],
      [stoppedWith(['2']), WAITS, [SUM_GCC, '2', EXIT_0], 'a finished line instead of the stop line'],
      [stoppedWith(['2', `${PROMPT}9`], ['2']), WAITS, [SUM_GCC, '2', `${PROMPT}9`, STOPPED], 'a prompt line before the stop line'],
    ]);
  });
  it('ends: any first part of the output, then the stop line', () => {
    expectFine([
      [stoppedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', STOPPED], 'stopped before the output was shown'],
      [stoppedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', STOPPED], 'stopped after the output'],
      [stoppedWith(['0']), LIST_EMPTY, [LIST_GCC, '0', LIST_EMPTY.output[0], STOPPED], 'stopped between two output lines'],
    ]);
    expectProblem([
      [stoppedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_0], 'the finished line, not the stop line'],
      [stoppedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', STOPPED, 'total 7'], 'output after the stop line'],
      [stoppedWith(['0']), LIST_EMPTY, [LIST_GCC, '0', LIST_EMPTY.output[1], STOPPED], 'not a first part of the output'],
    ]);
  });
});

describe('consoleProblem for a program not modelled (unknown)', () => {
  it('needs the echoed lines in order among the lines, and an end line exactly when closed', () => {
    const HELLO_GCC = gcc('hello.c');
    expectFine([
      [open([]), UNKNOWN, [HELLO_GCC, 'hello'], 'any output while open'],
      [open(['5']), UNKNOWN, [HELLO_GCC, 'hello', '5', 'world'], 'a typed line among the output'],
      [finishedWith(['5']), UNKNOWN, [HELLO_GCC, '5', 'hello', EXIT_0], 'ended by itself'],
      [finishedWith([]), UNKNOWN, [HELLO_GCC, 'The program crashed: memory access out of bounds'], 'a crash is an end line too'],
      [stoppedWith(['5']), UNKNOWN, [HELLO_GCC, '5', STOPPED], 'Ctrl+C'],
      [stoppedWith(['5', `${PROMPT}9`], ['5']), UNKNOWN, [HELLO_GCC, '5', STOPPED, `${PROMPT}9`], 'typed at the prompt after the stop'],
    ]);
    expectProblem([
      [open([]), UNKNOWN, [HELLO_GCC, 'hello', EXIT_0], 'an end line while open'],
      [open([]), UNKNOWN, [HELLO_GCC, STOPPED], 'a stop line while open'],
      [open(['5']), UNKNOWN, [HELLO_GCC, 'hello'], 'the typed line is missing'],
      [open(['5', '6']), UNKNOWN, [HELLO_GCC, '6', '5'], 'typed lines out of order'],
      [finishedWith([]), UNKNOWN, [HELLO_GCC, 'hello'], 'closed without an end line'],
      [finishedWith([]), UNKNOWN, [HELLO_GCC, 'hello', STOPPED], 'the stop line, but the program finished'],
      [stoppedWith([]), UNKNOWN, [HELLO_GCC, 'hello', EXIT_0], 'stopped needs the stop line'],
      [stoppedWith([]), UNKNOWN, [HELLO_GCC, 'hello'], 'stopped without any end line'],
    ]);
  });
});

describe('consoleProblem when an echoed line equals an output line', () => {
  // Size 0 ends the list program at once; its first output line is then typed while the session is still open.
  const SAME_LINE = LIST_EMPTY.output[0];
  const echoed = ['0', SAME_LINE];
  it('finds the right matching whichever comes first', () => {
    expectFine([
      [open(echoed), LIST_EMPTY, [LIST_GCC, '0', SAME_LINE], 'the typed line, before any output: matching it to the output leaves the echo missing'],
      [open(echoed), LIST_EMPTY, [LIST_GCC, '0', SAME_LINE, LIST_EMPTY.output[1], SAME_LINE], 'the output first, then the typed copy: matching the first copy to the echo leaves the output out of order'],
      [open(echoed), LIST_EMPTY, [LIST_GCC, '0', SAME_LINE, SAME_LINE, LIST_EMPTY.output[1]], 'the typed copy, then the output'],
      [finishedWith(echoed), LIST_EMPTY, [LIST_GCC, '0', SAME_LINE, LIST_EMPTY.output[1], SAME_LINE, EXIT_0], 'the output, the typed copy, the end'],
      [finishedWith(echoed), LIST_EMPTY, [LIST_GCC, '0', SAME_LINE, SAME_LINE, LIST_EMPTY.output[1], EXIT_0], 'the typed copy, the output, the end'],
      [finishedWith([...echoed, '1']), LIST_EMPTY, [LIST_GCC, '0', SAME_LINE, '1', SAME_LINE, LIST_EMPTY.output[1], EXIT_0], 'the typed copy and another typed line before the output: matching the first copy to the output leaves "1" unmatched'],
      [open([...echoed, '1']), LIST_EMPTY, [LIST_GCC, '0', SAME_LINE, '1', SAME_LINE, LIST_EMPTY.output[1]], 'the same while open, with all the output shown'],
    ]);
    expectProblem([
      [finishedWith(echoed), LIST_EMPTY, [LIST_GCC, '0', SAME_LINE, LIST_EMPTY.output[1], EXIT_0], 'only one copy: either the echo or the output is missing'],
      [open(echoed), LIST_EMPTY, [LIST_GCC, '0', LIST_EMPTY.output[1], SAME_LINE], 'the second output line before the first'],
    ]);
  });
});
