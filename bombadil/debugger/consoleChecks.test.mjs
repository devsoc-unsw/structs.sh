// consoleChecks.ts: whether the console lines fit a console watch and the
// program's expected run (2b.3). gcc command lines are dropped first; the rest
// must be what the console shows for the echoed lines and the pieces of the
// program's output, each in order: text without a newline at its end, such as
// a prompt, is continued on its line by what comes next (B13).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { consoleProblem, growthProblem, outputShownOf } from './consoleChecks.ts';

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

const waits = (...output) => ({ status: 'waits', output });
const WAITS = waits();
const UNKNOWN = { status: 'unknown' };
const ends = (output, exitCode = 0) => ({ status: 'ends', output, exitCode });
const SUM_7 = ends(['total 7\n']);
const SIZE = 'Enter list size: ';
const VALUES = 'Enter list values: ';
const FOR_SIZE = waits(SIZE);
const FOR_VALUE = waits(SIZE, VALUES);
const LIST_LINE = 'List: 5 -> 6 -> X';
const LENGTH_LINE = 'Length of linked list: 2';
const LIST_56 = ends([SIZE, VALUES, `${LIST_LINE}\n`, '\n', `${LENGTH_LINE}\n`]);
const EMPTY_LINE = 'List: X';
const EMPTY_LENGTH = 'Length of linked list: 0';
const LIST_EMPTY = ends([SIZE, `${EMPTY_LINE}\n`, '\n', `${EMPTY_LENGTH}\n`]);
const LIST_BAD = ends([SIZE, 'error: invalid list size\n'], 1);

/** How far the steps got, unless a row says so: some output may be shown, and the program reads input. */
const STEPPED = { shown: 'some', readsInput: true };
const NOT_STEPPED = { shown: 'none' };
/** Step forward or a buffer found the program waiting for input. */
const AT_WAIT = { shown: 'all' };
const READS_NOTHING = { readsInput: false };

const call = (w, run, lines, stepped) => `consoleProblem(${show(w)}, ${show(run)}, ${show(stepped)}, ${show(lines)})`;
const problemOf = (w, run, lines, stepped) => consoleProblem(deepFreeze(w), deepFreeze(run), deepFreeze(stepped), deepFreeze(lines));
/** Rows of [watch, run, console lines, why, stepped]: all fine (null). */
const expectFine = (rows) => {
  for (const [w, run, lines, why, part] of rows) {
    const stepped = { ...STEPPED, ...part };
    const actual = problemOf(w, run, lines, stepped);
    assert.equal(actual, null, `${call(w, run, lines, stepped)} should be null (the console is right) because ${why}; got ${show(actual)}`);
  }
};
/** Rows of [watch, run, console lines, why, stepped]: each a problem (a non-empty reason). */
const expectProblem = (rows) => {
  for (const [w, run, lines, why, part] of rows) {
    const stepped = { ...STEPPED, ...part };
    const actual = problemOf(w, run, lines, stepped);
    assert.ok(typeof actual === 'string' && actual.length > 0, `${call(w, run, lines, stepped)} should be a non-empty reason because ${why}; got ${show(actual)}`);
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
    ]);
    expectProblem([
      [open([]), WAITS, [SUM_GCC, 'total 0'], 'output while the program still waits'],
      [open(['7']), WAITS, [SUM_GCC], 'the typed line 7 is missing'],
      [open(['7', 'x']), WAITS, [SUM_GCC, 'x', '7'], 'typed lines out of order'],
      [open(['7']), WAITS, [SUM_GCC, '7', '7'], 'a line shown twice'],
      [open(['7']), WAITS, [SUM_GCC, '7', EXIT_0], 'an end line while the session is open'],
      [open(['7']), WAITS, [SUM_GCC, '7', STOPPED], 'a stop line while the session is open'],
    ]);
  });
  it('waits: a prompt is shown once the steps get there, and the next typed line goes on after it (B13)', () => {
    expectFine([
      [open([]), FOR_SIZE, [LIST_GCC], 'not stepped yet', NOT_STEPPED],
      [open(['2']), FOR_VALUE, [LIST_GCC, '2'], 'typed ahead, not stepped yet', NOT_STEPPED],
      [open([]), FOR_SIZE, [LIST_GCC], 'stepping, but not past the read yet'],
      [open([]), FOR_SIZE, [LIST_GCC, SIZE], 'the prompt, with its trailing space', AT_WAIT],
      [open(['2']), FOR_VALUE, [LIST_GCC, `${SIZE}2`], 'answered; the steps have not reached the second prompt'],
      [open(['2']), FOR_VALUE, [LIST_GCC, `${SIZE}2`, VALUES], 'answered, and the second prompt shown', AT_WAIT],
      [open(['2', '5']), FOR_VALUE, [LIST_GCC, `${SIZE}2`, `${VALUES}5`], 'one value answered', AT_WAIT],
      [open(['2']), FOR_VALUE, [LIST_GCC, '2', `${SIZE}${VALUES}`], 'typed ahead: before both prompts', AT_WAIT],
      [open(['2', '5']), FOR_VALUE, [LIST_GCC, '2', '5', `${SIZE}${VALUES}`], 'both typed ahead', AT_WAIT],
      [open(['', '2']), FOR_VALUE, [LIST_GCC, SIZE, '2', VALUES], 'a blank line ends the prompt\'s line', AT_WAIT],
      [open(['', '2']), FOR_VALUE, [LIST_GCC, `${SIZE}2`, VALUES], 'a blank line typed ahead shows nothing', AT_WAIT],
    ]);
    expectProblem([
      [open([]), FOR_SIZE, [LIST_GCC, SIZE], 'a prompt before the first step', NOT_STEPPED],
      [open([]), FOR_SIZE, [LIST_GCC], 'it waits, but its prompt is not shown', AT_WAIT],
      [open(['2']), FOR_VALUE, [LIST_GCC, `${SIZE}2`], 'it waits for a value, but the second prompt is not shown', AT_WAIT],
      [open(['2']), FOR_VALUE, [LIST_GCC, '2'], 'it waits for a value, but neither prompt is shown', AT_WAIT],
      [open([]), FOR_SIZE, [LIST_GCC, SIZE.trimEnd()], 'the trailing space of the prompt is real', AT_WAIT],
      [open([]), FOR_SIZE, [LIST_GCC, `${SIZE}${SIZE}`], 'the prompt twice', AT_WAIT],
      [open(['2']), FOR_VALUE, [LIST_GCC, `${SIZE}2`, `${SIZE}${VALUES}`], 'the prompt again after the answer', AT_WAIT],
      [open(['2']), FOR_VALUE, [LIST_GCC, SIZE, '2'], 'the answer on a line of its own'],
      [open(['2']), FOR_VALUE, [LIST_GCC, `${SIZE}2${VALUES}`], 'the typed line ends with a newline', AT_WAIT],
      [open(['2']), FOR_VALUE, [LIST_GCC, `${VALUES}2`, SIZE], 'the prompts out of order', AT_WAIT],
      [open(['2']), FOR_VALUE, [LIST_GCC, 'Enter 2', 'list size: '], 'typed text never comes inside a piece of output'],
      [open([]), FOR_SIZE, [LIST_GCC, SIZE, STOPPED], 'a stop line while the session is open', AT_WAIT],
    ]);
  });
  it('ends: the echoed lines with any first part of the output, no end line', () => {
    const typed = ['7', 'x'];
    expectFine([
      [open(typed), SUM_7, [SUM_GCC, '7', 'x'], 'the output is not shown yet'],
      [open(typed), SUM_7, [SUM_GCC, '7', 'x', 'total 7'], 'the output is shown, the end line not yet'],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, `${SIZE}2`, `${VALUES}5`, '6'], 'the list not printed yet'],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, `${SIZE}2`, `${VALUES}5`, '6', LIST_LINE], 'the list, not its length yet'],
      [open(['2', '5', '6', '1']), LIST_56, [LIST_GCC, `${SIZE}2`, `${VALUES}5`, '6', LIST_LINE, LENGTH_LINE, '1'], 'a line typed after the output'],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, '2', '5', '6', `${SIZE}${VALUES}${LIST_LINE}`], 'everything typed ahead'],
    ]);
    expectProblem([
      [open(typed), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_0], 'an end line while the session is open'],
      [open(typed), SUM_7, [SUM_GCC, '7', 'x', 'total 8'], 'another total'],
      [open(typed), SUM_7, [SUM_GCC, '7', 'x', 'total 7'], 'output before the first step', NOT_STEPPED],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, `${SIZE}2`, `${VALUES}5`, '6', LENGTH_LINE], 'the length without the list is no first part'],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, `${SIZE}2`, `${VALUES}5`, '6', LENGTH_LINE, LIST_LINE], 'output lines out of order'],
      [open(['2', '5', '6']), LIST_56, [LIST_GCC, '2', '5', '6', LIST_LINE], 'the list without the prompts'],
    ]);
  });
});

describe('consoleProblem after the program finished', () => {
  it('ends: all of the output, then the end line with the exit code', () => {
    expectFine([
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_0], 'measured: 7 then x'],
      [finishedWith([]), ends(['total 0']), [SUM_GCC, 'total 0', EXIT_0], 'Ctrl+D before any number: nothing echoed'],
      [finishedWith(['2', '5', '6']), LIST_56, [LIST_GCC, `${SIZE}2`, `${VALUES}5`, '6', LIST_LINE, LENGTH_LINE, EXIT_0], 'size 2, values 5 and 6, each after its prompt'],
      [finishedWith(['0']), LIST_EMPTY, [LIST_GCC, `${SIZE}0`, EMPTY_LINE, EMPTY_LENGTH, EXIT_0], 'size 0'],
      [finishedWith([]), LIST_EMPTY, [LIST_GCC, `${SIZE}${EMPTY_LINE}`, EMPTY_LENGTH, EXIT_0], 'Ctrl+D at the size prompt: nothing ends its line but the list'],
      [finishedWith(['-1']), LIST_BAD, [LIST_GCC, `${SIZE}-1`, 'error: invalid list size', EXIT_1], 'size -1: the error after the prompt, exit code 1'],
      [finishedWith(['-1']), LIST_BAD, [LIST_GCC, '-1', `${SIZE}error: invalid list size`, EXIT_1], 'size -1 typed ahead: the error goes on after the prompt'],
      [finishedWith(['5']), ends(['pending']), [SUM_GCC, 'pending5', EXIT_0], 'the end line starts a line of its own'],
      [finishedWith([]), ends(['pending']), [SUM_GCC, 'pending', EXIT_0], 'also after output without a newline'],
    ]);
    expectProblem([
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7'], 'no end line'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', EXIT_0], 'the output is missing'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_1], 'exit code 1, expected 0'],
      [finishedWith(['-1']), LIST_BAD, [LIST_GCC, `${SIZE}-1`, 'error: invalid list size', EXIT_0], 'exit code 0, expected 1'],
      [finishedWith(['-1']), LIST_BAD, [LIST_GCC, '-1', 'error: invalid list size', SIZE, EXIT_1], 'B13: the error before the prompt'],
      [finishedWith([]), ends(['pending']), [SUM_GCC, `pending${EXIT_0}`], 'the end line joined to unfinished output'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', STOPPED], 'stopped, but the program finished'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', EXIT_0, 'total 7'], 'output after the end line'],
      [finishedWith(['7', 'x']), SUM_7, [SUM_GCC, 'x', '7', 'total 7', EXIT_0], 'typed lines out of order'],
      [finishedWith(['2', '5', '6']), LIST_56, [LIST_GCC, `${SIZE}2`, `${VALUES}5`, '6', LIST_LINE, EXIT_0], 'the last output line is missing'],
      [finishedWith(['2', '5', '6']), LIST_56, [LIST_GCC, '2', '5', '6', LIST_LINE, LENGTH_LINE, EXIT_0], 'the prompts are missing'],
    ]);
  });
  it('waits: always a problem (it ended while it should wait)', () => {
    expectProblem([
      [finishedWith(['2']), WAITS, [SUM_GCC, '2', 'total 2', EXIT_0], 'sum_input.c ended without end of input'],
      [finishedWith([]), WAITS, [SUM_GCC, EXIT_0], 'ended with nothing typed'],
      [finishedWith([]), WAITS, [], 'nothing shown at all'],
      [finishedWith([]), FOR_SIZE, [LIST_GCC, SIZE, EXIT_0], 'the list program ended without a size'],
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
  it('waits: the output so far, then the stop line on a line of its own', () => {
    expectFine([
      [stoppedWith([]), FOR_SIZE, [LIST_GCC, STOPPED], 'stopped before the first step', NOT_STEPPED],
      [stoppedWith([]), FOR_SIZE, [LIST_GCC, SIZE, STOPPED], 'stopped at the size prompt'],
      [stoppedWith(['2']), FOR_VALUE, [LIST_GCC, `${SIZE}2`, STOPPED], 'stopped before the second prompt was shown'],
      [stoppedWith(['2']), FOR_VALUE, [LIST_GCC, `${SIZE}2`, VALUES, STOPPED], 'stopped at the second prompt'],
      [stoppedWith([]), WAITS, [SUM_GCC, STOPPED], 'stopped before any input'],
      [stoppedWith(['2']), WAITS, [SUM_GCC, '2', STOPPED], 'stopped while it waited again'],
      [stoppedWith(['2', `${PROMPT}9`], ['2']), WAITS, [SUM_GCC, '2', STOPPED, `${PROMPT}9`], 'typed at the prompt after the stop'],
    ]);
    expectProblem([
      [stoppedWith([]), FOR_SIZE, [LIST_GCC, `${SIZE}${STOPPED}`], 'the stop line joined to the prompt'],
      [stoppedWith([]), FOR_SIZE, [LIST_GCC, SIZE, STOPPED], 'a prompt although it was stopped before the first step', NOT_STEPPED],
      [stoppedWith([]), FOR_SIZE, [LIST_GCC, STOPPED, SIZE], 'the prompt after the stop line'],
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
      [stoppedWith(['0']), LIST_EMPTY, [LIST_GCC, `${SIZE}0`, EMPTY_LINE, STOPPED], 'stopped between two output lines'],
    ]);
    expectProblem([
      [stoppedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', 'total 7', EXIT_0], 'the finished line, not the stop line'],
      [stoppedWith(['7', 'x']), SUM_7, [SUM_GCC, '7', 'x', STOPPED, 'total 7'], 'output after the stop line'],
      [stoppedWith(['0']), LIST_EMPTY, [LIST_GCC, `${SIZE}0`, EMPTY_LENGTH, STOPPED], 'not a first part of the output'],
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
  it('a typed line may end a prompt\'s line, but only in a program that reads input (B13)', () => {
    const GCC = gcc('ask.c');
    expectFine([
      [open(['5']), UNKNOWN, [GCC, 'Size: 5', 'more'], 'typed after a prompt'],
      [open(['5', '', '6']), UNKNOWN, [GCC, 'Size: 5', 'Value: ', '6'], 'a blank line shows no line of its own'],
      [stoppedWith(['5', `${PROMPT}9`], ['5']), UNKNOWN, [GCC, 'Size: 5', STOPPED, `${PROMPT}9`], 'then Ctrl+C and a line at the shell prompt'],
    ]);
    expectProblem([
      [open(['5']), UNKNOWN, [GCC, 'Size: 5'], 'the program reads nothing, so it leaves no prompt', READS_NOTHING],
      [open(['5']), UNKNOWN, [GCC, 'Size: 5more'], 'the typed line ends with a newline'],
      [open(['5', '6']), UNKNOWN, [GCC, 'Size: 6', 'Value: 5'], 'typed lines out of order'],
      [stoppedWith(['5', `${PROMPT}9`], ['5']), UNKNOWN, [GCC, 'Size: 5', STOPPED, `more${PROMPT}9`], 'nothing is left unfinished after the stop line'],
    ]);
  });
});

describe('consoleProblem when an echoed line equals an output line', () => {
  // Size 0 ends the list program at once; its next output line is then typed while the session is still open.
  const echoed = ['0', EMPTY_LINE];
  const FIRST = `${SIZE}0`;
  it('finds the right matching whichever comes first', () => {
    expectFine([
      [open(echoed), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LINE], 'the typed line, before the list is printed: matching it to the output leaves the echo missing'],
      [open(echoed), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LINE, EMPTY_LENGTH, EMPTY_LINE], 'the output first, then the typed copy: matching the first copy to the echo leaves the output out of order'],
      [open(echoed), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LINE, EMPTY_LINE, EMPTY_LENGTH], 'the typed copy, then the output'],
      [finishedWith(echoed), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LINE, EMPTY_LENGTH, EMPTY_LINE, EXIT_0], 'the output, the typed copy, the end'],
      [finishedWith(echoed), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LINE, EMPTY_LINE, EMPTY_LENGTH, EXIT_0], 'the typed copy, the output, the end'],
      [finishedWith([...echoed, '1']), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LINE, '1', EMPTY_LINE, EMPTY_LENGTH, EXIT_0], 'the typed copy and another typed line before the output: matching the first copy to the output leaves "1" unmatched'],
      [open([...echoed, '1']), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LINE, '1', EMPTY_LINE, EMPTY_LENGTH], 'the same while open, with all the output shown'],
    ]);
    expectProblem([
      [finishedWith(echoed), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LINE, EMPTY_LENGTH, EXIT_0], 'only one copy: either the echo or the output is missing'],
      [open(echoed), LIST_EMPTY, [LIST_GCC, FIRST, EMPTY_LENGTH, EMPTY_LINE], 'the second output line before the first'],
    ]);
  });
});

describe('outputShownOf', () => {
  it('is none before the first step, all once the program waits or ended, else some', () => {
    const step = { line: 6, variables: null };
    const at = (status, steps, more = {}) => ({ status, requestId: 1, program: { name: 'sum_input.c', lineCount: 12, readsInput: true }, steps, index: steps.length - 1, ...more });
    for (const [watchNow, expected, why] of [
      [at('ready', []), 'none', 'nothing was stepped yet'],
      [at('stopped', []), 'none', 'Ctrl+C before the first step'],
      [at('ready', [step]), 'some', 'a step shows what the one before it printed'],
      [at('stopped', [step]), 'some', 'Ctrl+C somewhere in the run'],
      [at('fetching', []), 'some', 'a step\'s output comes just before the step'],
      [at('fetchingThenPlay', []), 'some', 'the same, with Play after it'],
      [at('buffering', [], { from: 0 }), 'some', 'the buffer may have shown any part'],
      [at('waiting', [step]), 'all', 'the read that waits has sent the prompt'],
      [at('finished', [step]), 'all', 'the program ended'],
      [{ status: 'noSession' }, 'some', 'nothing is known of the steps'],
      [{ status: 'broken', requestId: 1, reason: 'x' }, 'some', 'nothing is known of the steps'],
    ]) {
      const actual = outputShownOf(deepFreeze(watchNow));
      assert.equal(actual, expected, `outputShownOf(${show(watchNow)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
    }
  });
});

describe('growthProblem', () => {
  const growth = (before, now) => growthProblem(deepFreeze(before), deepFreeze(now));
  it('is null while text is only added at the end', () => {
    for (const [before, now, why] of [
      [[], [], 'nothing shown'],
      [[], [LIST_GCC, SIZE], 'the first text'],
      [[LIST_GCC], [LIST_GCC], 'nothing new'],
      [[LIST_GCC, SIZE], [LIST_GCC, `${SIZE}2`], 'the answer goes on after the prompt'],
      [[LIST_GCC, SIZE], [LIST_GCC, SIZE, '2'], 'a blank line, then another'],
      [[LIST_GCC, '2'], [LIST_GCC, '2', SIZE], 'a line typed ahead stays before the prompt'],
      [['2'], [LIST_GCC, '2'], 'the gcc line does not count'],
    ]) {
      const actual = growth(before, now);
      assert.equal(actual, null, `growthProblem(${show(before)}, ${show(now)}) should be null because ${why}; got ${show(actual)}`);
    }
  });
  it('is a reason when shown text moved, changed or went', () => {
    for (const [before, now, why] of [
      [[LIST_GCC, SIZE], [LIST_GCC, '2', SIZE], 'the answer before a prompt already shown'],
      [[LIST_GCC, '2'], [LIST_GCC, `${SIZE}2`], 'a prompt put before a line typed ahead'],
      [[LIST_GCC, SIZE], [LIST_GCC], 'the prompt went'],
      [[LIST_GCC, `${SIZE}2`], [LIST_GCC, SIZE], 'the answer went'],
      [[LIST_GCC, '2', '5'], [LIST_GCC, '2 ', '5'], 'text added to a line that is not the last'],
    ]) {
      const actual = growth(before, now);
      assert.ok(typeof actual === 'string' && actual.length > 0, `growthProblem(${show(before)}, ${show(now)}) should be a non-empty reason because ${why}; got ${show(actual)}`);
    }
  });
});
