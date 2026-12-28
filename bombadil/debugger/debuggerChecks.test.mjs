import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areControlsConsistent,
  compileErrorsFor,
  hasEngineFailure,
  isCompilingPageReset,
  isHighlightInOwnFile,
  isOutcomeExpected,
  isSessionCommandForProgram,
  parseCompilerLoad,
  parseSessionCommands,
  readOutcome,
} from './debuggerChecks.ts';

const replacer = (_key, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value, replacer));
const expectResult = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Real console text measured on /debugger ----------

const PROMPT = 'structs.sh/root % ';
const gccLine = (name) => `structs.sh/root % gcc -g ${name} -o a`;
const COUNTER_CMD = gccLine('counter.c');
const CLANG_ERROR = "compile_error.c:2:13: error: use of undeclared identifier 'undeclared_variable'";
const ERROR_CONSOLE = [CLANG_ERROR, '    2 |     int x = undeclared_variable;', '      |             ^~~~', '1 error generated.', PROMPT];
const WARNING_CONSOLE = [
  "compile_error.c:3:9: warning: unused variable 'y' [-Wunused-variable]",
  "compile_error.c:1:1: note: previous definition is here",
  '1 warning generated.',
  PROMPT,
];
const OTHER_FILE_ERROR = ["hello.c:2:13: error: use of undeclared identifier 'undeclared_variable'", '1 error generated.', PROMPT];
const COMPILER_FAILED = 'The compiler failed: RuntimeError: unreachable';
const RUNNER_FAILED = 'The program runner failed: worker terminated';

const COUNTER = { name: 'counter.c', expected: 'starts' };
const BROKEN = { name: 'compile_error.c', expected: 'compileError' };
const absent = { kind: 'absent' };

/** A valid page mid-session; each case below changes one field. */
const SESSION = {
  kind: 'present', compilerLoad: { kind: 'quiet' }, compileDisabled: false, playDisabled: false,
  backDisabled: false, forwardDisabled: false, timelineMax: 5, timelineIndex: 2,
  consoleLines: [COUNTER_CMD], highlightedLine: 7,
};
/** A page with nothing on it: what Compile leaves behind, and what a rejected compile shows apart from the console. */
const EMPTY = {
  ...SESSION, playDisabled: true, backDisabled: true, forwardDisabled: true,
  timelineMax: -1, timelineIndex: -1, consoleLines: [], highlightedLine: null,
};
const REJECTED_PAGE = { ...EMPTY, consoleLines: ERROR_CONSOLE };
const STARTED_PAGE = { ...EMPTY, playDisabled: false, forwardDisabled: false, consoleLines: [COUNTER_CMD] };
const page = (base, overrides) => ({ ...base, ...overrides });

const compiling = (program = COUNTER) => ({ status: 'compiling', requestId: 2, program, interruptions: 0 });
const started = (program = COUNTER) => ({ status: 'started', requestId: 2, program });
const rejected = (program = BROKEN) => ({ status: 'rejected', requestId: 2, program });
const cancelled = (program = COUNTER) => ({ status: 'cancelled', requestId: 2, program });
const IDLE = { status: 'idle' };

describe('parseCompilerLoad', () => {
  const name = 'parseCompilerLoad';
  it('reads quiet and in-range loading percents', () => {
    expectResult(name, parseCompilerLoad, [null], { kind: 'quiet' }, 'no status element means the compiler is not loading');
    for (const [text, percent] of [['Loading compiler 0%', 0], ['Loading compiler 42%', 42], ['Loading compiler 100%', 100]]) {
      expectResult(name, parseCompilerLoad, [text], { kind: 'loading', percent }, `${percent} is within 0..100`);
    }
  });
  it('flags anything else as invalid, keeping the text', () => {
    for (const [text, why] of [
      ['Loading compiler 101%', '101 is above 100'],
      ['Loading compiler NaN%', 'NaN is not a percent'],
      ['Loading compiler Infinity%', 'Infinity is not a percent'],
      ['Loading compiler -1%', '-1 is below 0'],
      ['Compiler crashed', 'not a loading message'],
      ['', 'empty status text'],
    ]) expectResult(name, parseCompilerLoad, [text], { kind: 'invalid', text }, why);
  });
});

describe('parseSessionCommands', () => {
  const name = 'parseSessionCommands';
  it('lists prompted gcc commands in order', () => {
    for (const [lines, expected, why] of [
      [[COUNTER_CMD], ['counter.c'], 'the real success line'],
      [[COUNTER_CMD, 'count: 1', gccLine('hello.c')], ['counter.c', 'hello.c'], 'two commands, in console order'],
      [[gccLine('my prog-v2.final.c')], ['my prog-v2.final.c'], 'names may contain spaces, dots and dashes'],
      [[], [], 'empty console'],
      [ERROR_CONSOLE, [], 'a rejected compile prints clang text and a bare prompt, no command'],
      [[PROMPT], [], 'a bare prompt is not a command'],
    ]) expectResult(name, parseSessionCommands, [lines], expected, why);
  });
  it('ignores program output that mentions gcc without the prompt', () => {
    for (const [lines, expected, why] of [
      [[COUNTER_CMD, 'gcc -g evil.c -o a'], ['counter.c'], 'program printed a gcc command without the prompt'],
      [['I compile with gcc -g'], [], 'only a mention of gcc'],
    ]) expectResult(name, parseSessionCommands, [lines], expected, why);
  });
});

describe('compileErrorsFor', () => {
  const name = 'compileErrorsFor';
  it('returns error and fatal error lines for exactly this file', () => {
    const fatal = "compile_error.c:1:10: fatal error: 'missing.h' file not found";
    for (const [file, lines, expected, why] of [
      ['compile_error.c', ERROR_CONSOLE, [CLANG_ERROR], 'the real clang error; context lines and the summary do not count'],
      ['compile_error.c', [fatal, '1 error generated.'], [fatal], 'fatal errors count'],
      ['compile_error.c', [...ERROR_CONSOLE, fatal], [CLANG_ERROR, fatal], 'all matching lines, in order'],
      ['compile_error.c', WARNING_CONSOLE, [], 'warnings and notes are not errors'],
      ['compile_error.c', OTHER_FILE_ERROR, [], 'an error for hello.c is not one for compile_error.c'],
      ['compile_error.c', ['xcompile_error.c:2:13: error: boom'], [], 'xcompile_error.c is a different file'],
      ['compile_error.c', [], [], 'empty console'],
    ]) expectResult(name, compileErrorsFor, [file, lines], expected, why);
  });
  it('treats regex-special characters in the name literally', () => {
    const special = 'a+b(1).c';
    const line = `${special}:4:2: error: expected ';'`;
    for (const [file, lines, expected, why] of [
      [special, [line], [line], 'literal match on a+b(1).c'],
      [special, ["aab1xc:4:2: error: expected ';'"], [], 'aab1xc matches a+b(1).c only as a regex'],
      ['counter.c', ['counterXc:1:1: error: boom'], [], 'the dot in counter.c is literal'],
    ]) expectResult(name, compileErrorsFor, [file, lines], expected, why);
  });
});

describe('hasEngineFailure', () => {
  const name = 'hasEngineFailure';
  it('detects compiler and runner breakage anywhere in the console', () => {
    for (const [lines, expected, why] of [
      [[COMPILER_FAILED], true, 'compiler breakage'],
      [[COUNTER_CMD, RUNNER_FAILED], true, 'runner breakage after the command'],
      [ERROR_CONSOLE, false, 'a clang error is the program failing, not the engine'],
      [[COUNTER_CMD, 'count: 3'], false, 'ordinary output'],
      [[], false, 'empty console'],
    ]) expectResult(name, hasEngineFailure, [lines], expected, why);
  });
});

describe('readOutcome', () => {
  const name = 'readOutcome';
  it('decides started, rejected or undecided', () => {
    for (const [program, pg, expected, why] of [
      [COUNTER, STARTED_PAGE, 'started', 'Play is enabled'],
      [BROKEN, page(STARTED_PAGE, { consoleLines: ERROR_CONSOLE }), 'started', 'Play enabled decides started even with error text'],
      [BROKEN, REJECTED_PAGE, 'rejected', 'Play disabled and a clang error for compile_error.c'],
      [COUNTER, page(EMPTY, { consoleLines: [COMPILER_FAILED] }), 'rejected', 'Play disabled and the compiler broke'],
      [COUNTER, page(EMPTY, { consoleLines: [RUNNER_FAILED] }), 'rejected', 'Play disabled and the runner broke'],
      [COUNTER, EMPTY, null, 'nothing on the page yet'],
      [COUNTER, REJECTED_PAGE, null, 'the clang error is for compile_error.c, not counter.c'],
      [BROKEN, page(EMPTY, { consoleLines: WARNING_CONSOLE }), null, 'warnings alone do not reject'],
      [BROKEN, page(EMPTY, { consoleLines: OTHER_FILE_ERROR }), null, 'the error is for hello.c'],
      [COUNTER, absent, null, 'no debugger on the page'],
    ]) expectResult(name, readOutcome, [program, pg], expected, why);
  });
});

describe('areControlsConsistent', () => {
  const name = 'areControlsConsistent';
  it('accepts valid pages', () => {
    for (const [pg, why] of [
      [absent, 'nothing to check'],
      [SESSION, 'baseline mid-session'],
      [EMPTY, 'empty timeline with everything idle'],
      [REJECTED_PAGE, 'rejected compile'],
      [STARTED_PAGE, 'empty timeline with Play enabled may enable Forward'],
      [page(STARTED_PAGE, { highlightedLine: 3 }), 'the highlight rule applies only when Play is disabled'],
      [page(SESSION, { compilerLoad: { kind: 'loading', percent: 42 } }), 'loading is a valid compiler state'],
      [page(SESSION, { timelineIndex: 5 }), 'index may equal max'],
      [page(SESSION, { timelineIndex: 1 }), 'index 1 may enable Back'],
      [page(SESSION, { timelineIndex: 0, backDisabled: true }), 'index 0 with Back disabled'],
      [page(SESSION, { timelineIndex: -1, backDisabled: true }), 'index -1 is in [-1, max]'],
      [page(SESSION, { timelineMax: 0, timelineIndex: 0, backDisabled: true }), 'one-state timeline'],
    ]) expectResult(name, areControlsConsistent, [pg], true, why);
  });
  it('rejects each broken rule on its own', () => {
    for (const [overrides, why, base = SESSION] of [
      [{ compileDisabled: true }, 'Compile must stay enabled'],
      [{ compilerLoad: { kind: 'invalid', text: 'Loading compiler 101%' } }, 'compiler status is invalid'],
      [{ timelineMax: 5.5 }, 'max is not an integer'],
      [{ timelineMax: -2, timelineIndex: -2, backDisabled: true }, 'max below -1'],
      [{ timelineMax: NaN }, 'max is NaN'],
      [{ timelineIndex: 2.5 }, 'index is not an integer'],
      [{ timelineIndex: 6 }, 'index above max'],
      [{ timelineIndex: -2, backDisabled: true }, 'index below -1'],
      [{ timelineIndex: 0 }, 'index 0 with Back enabled'],
      [{ timelineIndex: -1 }, 'index -1 with Back enabled'],
      [{ forwardDisabled: false }, 'empty timeline, Play disabled, Forward enabled', EMPTY],
      [{ highlightedLine: 3 }, 'empty timeline, Play disabled, a line highlighted', EMPTY],
    ]) expectResult(name, areControlsConsistent, [page(base, overrides)], false, why);
  });
});

describe('isCompilingPageReset', () => {
  const name = 'isCompilingPageReset';
  it('only judges compiling watches on present pages', () => {
    for (const [watch, pg, why] of [
      [IDLE, SESSION, 'not compiling'],
      [started(), SESSION, 'not compiling'],
      [rejected(), SESSION, 'not compiling'],
      [compiling(), absent, 'no debugger on the page'],
      [compiling(), EMPTY, 'a fully reset page'],
    ]) expectResult(name, isCompilingPageReset, [watch, pg], true, why);
  });
  it('fails when any part of an earlier session is left', () => {
    for (const [overrides, why] of [
      [{ playDisabled: false }, 'Play enabled'],
      [{ backDisabled: false }, 'Back enabled'],
      [{ forwardDisabled: false }, 'Forward enabled'],
      [{ timelineMax: 0 }, 'timeline not empty'],
      [{ highlightedLine: 3 }, 'a line still highlighted'],
      [{ consoleLines: [COUNTER_CMD] }, 'the earlier gcc command is still in the console'],
      [{ consoleLines: OTHER_FILE_ERROR }, 'a superseded compile of hello.c reported its error'],
      [{ consoleLines: ['wasm-ld: error: undefined symbol: foo'] }, 'a linker error is output too, though it names no file'],
    ]) expectResult(name, isCompilingPageReset, [compiling(), page(EMPTY, overrides)], false, why);
  });
});

describe('isOutcomeExpected', () => {
  const name = 'isOutcomeExpected';
  it('skips undecided watches and absent pages', () => {
    for (const [watch, pg, why] of [
      [IDLE, SESSION, 'idle'], [compiling(), REJECTED_PAGE, 'still compiling'], [started(), absent, 'no page'],
    ]) expectResult(name, isOutcomeExpected, [watch, pg], true, why);
  });
  it('started: an expected-to-start program runs cleanly', () => {
    for (const [watch, pg, expected, why] of [
      [started(), STARTED_PAGE, true, 'counter.c started'],
      [started(), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, ...OTHER_FILE_ERROR] }), false, 'an error for hello.c is left over from a superseded compile'],
      [started(), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, ...WARNING_CONSOLE] }), true, 'warnings do not count as errors'],
      [started({ name: 'counter.c', expected: 'compileError' }), STARTED_PAGE, false, 'program was expected to fail to compile'],
      [started(), page(STARTED_PAGE, { playDisabled: true }), false, 'Play disabled'],
      [started(), page(STARTED_PAGE, { timelineMax: 8, timelineIndex: 8, playDisabled: true, consoleLines: [COUNTER_CMD, 'The program finished with exit code 0.'] }), true, 'Play disabled because the program ended'],
      [started(), page(STARTED_PAGE, { playDisabled: true, consoleLines: [COUNTER_CMD, 'The program could not be run: out of memory'] }), false, 'the session ended without a single step'],
      [started(), page(STARTED_PAGE, { timelineMax: 8, timelineIndex: 8, playDisabled: true, consoleLines: [COUNTER_CMD, 'The program is waiting for input.'] }), false, 'Play disabled, but no end reported'],
      [started(), page(STARTED_PAGE, { timelineMax: 8, timelineIndex: 8, playDisabled: true, consoleLines: [COUNTER_CMD, RUNNER_FAILED, 'The program finished with exit code 0.'] }), false, 'an end does not excuse a broken runner'],
      [started(), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, 'counter.c:1:1: error: boom'] }), false, 'clang error for counter.c'],
      [started(), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, RUNNER_FAILED] }), false, 'the runner broke'],
    ]) expectResult(name, isOutcomeExpected, [watch, pg], expected, why);
  });
  it('rejected: an expected-to-fail program reports its error with idle controls', () => {
    const special = { name: 'a+b(1).c', expected: 'compileError' };
    for (const [watch, pg, expected, why] of [
      [rejected(), REJECTED_PAGE, true, 'compile_error.c rejected with its real clang error'],
      [rejected(special), page(REJECTED_PAGE, { consoleLines: ['a+b(1).c:1:1: error: boom', PROMPT] }), true, 'regex-special name matched literally'],
      [rejected(special), page(REJECTED_PAGE, { consoleLines: ['aab1xc:1:1: error: boom', PROMPT] }), false, 'aab1xc is not a+b(1).c'],
      [rejected({ name: 'compile_error.c', expected: 'starts' }), REJECTED_PAGE, false, 'program was expected to start'],
      [rejected(), page(REJECTED_PAGE, { consoleLines: [PROMPT] }), false, 'no clang error shown'],
      [rejected(), page(REJECTED_PAGE, { consoleLines: WARNING_CONSOLE }), false, 'warnings only'],
      [rejected(), page(REJECTED_PAGE, { consoleLines: OTHER_FILE_ERROR }), false, 'error for a different file'],
      [rejected(), page(REJECTED_PAGE, { consoleLines: [...ERROR_CONSOLE, ...OTHER_FILE_ERROR] }), false, 'an error for hello.c is left over next to its own'],
      [rejected(), page(REJECTED_PAGE, { playDisabled: false }), false, 'Play enabled'],
      [rejected(), page(REJECTED_PAGE, { backDisabled: false }), false, 'Back enabled'],
      [rejected(), page(REJECTED_PAGE, { forwardDisabled: false }), false, 'Forward enabled'],
      [rejected(), page(REJECTED_PAGE, { timelineMax: 0 }), false, 'timeline not empty'],
      [rejected(), page(REJECTED_PAGE, { consoleLines: [...ERROR_CONSOLE, gccLine('compile_error.c')] }), false, 'a session command was printed'],
      [rejected(), page(REJECTED_PAGE, { consoleLines: [...ERROR_CONSOLE, COMPILER_FAILED] }), false, 'the compiler broke'],
    ]) expectResult(name, isOutcomeExpected, [watch, pg], expected, why);
  });
});

describe('isSessionCommandForProgram', () => {
  const name = 'isSessionCommandForProgram';
  it('requires exactly the started program in the console (B3)', () => {
    for (const [watch, lines, expected, why] of [
      [started(), [COUNTER_CMD], true, 'exactly counter.c'],
      [started(), [COUNTER_CMD, 'gcc -g evil.c -o a', 'I love gcc'], true, 'program output mentioning gcc is not a command'],
      [started({ name: 'my prog.c', expected: 'starts' }), [gccLine('my prog.c')], true, 'name with a space'],
      [started(), [], true, 'the command is printed just after the session starts'],
      [started(), [gccLine('hello.c')], false, 'command for another file'],
      [started(), [COUNTER_CMD, gccLine('hello.c')], false, 'B3: a second command for a file that was never compiled'],
      [started(), [COUNTER_CMD, 'count: 1', 'The program was stopped.', gccLine('hello.c')], false, 'B3: another file opened after the session ended'],
      [started(), [COUNTER_CMD, COUNTER_CMD], false, 'the command must appear exactly once'],
      [IDLE, [gccLine('hello.c')], true, 'idle is not judged'],
      [compiling(), [gccLine('hello.c')], true, 'compiling is not judged'],
      [rejected(), [gccLine('hello.c')], true, 'rejected is not judged'],
    ]) expectResult(name, isSessionCommandForProgram, [watch, page(STARTED_PAGE, { consoleLines: lines })], expected, why);
    expectResult(name, isSessionCommandForProgram, [started(), absent], true, 'no debugger on the page');
  });
});

describe('isHighlightInOwnFile (B8)', () => {
  const name = 'isHighlightInOwnFile';
  const step = { line: 7, variables: null };
  const session = (status) => ({ status, requestId: 2, program: { name: 'counter.c', lineCount: 7, readsInput: false }, steps: [step], index: 0 });
  const open = (file) => ({ status: 'open', name: file, history: 'fresh' });
  const lineShown = (highlightedLine) => page(SESSION, { highlightedLine });
  it('forbids a highlighted line in any other file for as long as there is a session, also an ended one', () => {
    for (const status of ['ready', 'waiting', 'fetching', 'fetchingThenPlay', 'finished', 'stopped']) {
      for (const [file, line, expected, why] of [
        ['hello.c', 7, false, `B8: hello.c is open while counter.c's session is ${status}`],
        ['hello.c', null, true, 'no line is highlighted in the other file'],
        ['counter.c', 7, true, "the session's own file may show its line"],
        ['counter.c', null, true, 'whether a line is missing is for steppingConsistent to say'],
      ]) expectResult(name, isHighlightInOwnFile, [session(status), open(file), lineShown(line)], expected, why);
    }
  });
  it('judges nothing without a session, an open file or the page', () => {
    for (const [watch, editor, pg, why] of [
      [{ status: 'noSession' }, open('hello.c'), lineShown(7), 'no session: debuggerControlsConsistent and compilingPageReset cover it'],
      [{ status: 'broken', requestId: 2, reason: 'max went from 2 to 4' }, open('hello.c'), lineShown(7), 'steppingConsistent has already failed'],
      [session('ready'), { status: 'noFile' }, lineShown(7), 'which file is open is not known'],
      [session('ready'), open('hello.c'), absent, 'no debugger on the page'],
    ]) expectResult(name, isHighlightInOwnFile, [watch, editor, pg], true, why);
  });
});

// ---------- 'either': hand-typed code whose result is not known ----------

const EITHER = { name: 'linked_list_delete.c', expected: 'either' };
const OWN_ERROR = 'linked_list_delete.c:95:14: error: expected expression';
const HEADER_ERROR = "/include/stdio.h:12:3: error: unknown type name 'size_t'";
const HEADER_FATAL = "/usr/include/stdlib.h:1:10: fatal error: 'x.h' file not found";
const NO_SLASH_ERROR = "stdio.h:12:3: error: unknown type name 'size_t'";
const rejectedWith = (lines) => page(REJECTED_PAGE, { consoleLines: [...lines, '1 error generated.', PROMPT] });

describe("readOutcome for 'either' programs and header errors", () => {
  const name = 'readOutcome';
  it('a header error line is the either program\'s own error, and only its', () => {
    for (const [program, pg, expected, why] of [
      [EITHER, STARTED_PAGE, 'started', 'Play is enabled'],
      [EITHER, rejectedWith([OWN_ERROR]), 'rejected', 'its own clang error'],
      [EITHER, rejectedWith([HEADER_ERROR]), 'rejected', 'for either, an error inside a header (path with /) is its own'],
      [EITHER, rejectedWith([HEADER_FATAL]), 'rejected', 'a fatal error inside a header counts too'],
      [EITHER, rejectedWith(OTHER_FILE_ERROR.slice(0, 1)), null, 'an error for hello.c is still foreign'],
      [EITHER, rejectedWith([NO_SLASH_ERROR]), null, 'stdio.h without a / is a program name, not a header path'],
      [COUNTER, rejectedWith([HEADER_ERROR]), null, 'for starts programs header errors stay foreign'],
      [BROKEN, rejectedWith([HEADER_ERROR]), null, 'for compileError programs header errors stay foreign'],
    ]) expectResult(name, readOutcome, [program, pg], expected, why);
  });
});

describe("isOutcomeExpected for 'either' programs and header errors", () => {
  const name = 'isOutcomeExpected';
  it('either accepts a clean start or its own rejection, nothing stale', () => {
    for (const [watch, pg, expected, why] of [
      [started(EITHER), STARTED_PAGE, true, 'either may start'],
      [started(EITHER), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, ...WARNING_CONSOLE] }), true, 'warnings do not count'],
      [started(EITHER), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, ...OTHER_FILE_ERROR] }), false, 'a stale error from hello.c next to a started session'],
      [started(EITHER), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, HEADER_ERROR] }), false, 'a started program shows no error, header ones included'],
      [started(EITHER), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, RUNNER_FAILED] }), false, 'the runner broke'],
      [rejected(EITHER), rejectedWith([OWN_ERROR]), true, 'either may be rejected with its own error'],
      [rejected(EITHER), rejectedWith([HEADER_ERROR]), true, 'a header error is its own'],
      [rejected(EITHER), rejectedWith([HEADER_ERROR, OWN_ERROR, HEADER_FATAL]), true, 'own and header errors together'],
      [rejected(EITHER), rejectedWith([OWN_ERROR, OTHER_FILE_ERROR[0]]), false, 'a stale error from hello.c next to its own'],
      [rejected(EITHER), rejectedWith([HEADER_ERROR, OTHER_FILE_ERROR[0]]), false, 'a stale error from hello.c next to a header error'],
      [rejected(EITHER), rejectedWith([OWN_ERROR, NO_SLASH_ERROR]), false, 'stdio.h without a / is another program'],
      [rejected(EITHER), rejectedWith(OTHER_FILE_ERROR.slice(0, 1)), false, 'only another program\'s error'],
      [rejected(EITHER), page(REJECTED_PAGE, { consoleLines: [PROMPT] }), false, 'no error shown'],
      [rejected(EITHER), page(REJECTED_PAGE, { consoleLines: WARNING_CONSOLE }), false, 'warnings only'],
      [rejected(EITHER), page(rejectedWith([OWN_ERROR]), { playDisabled: false }), false, 'Play enabled'],
      [rejected(EITHER), page(rejectedWith([OWN_ERROR]), { forwardDisabled: false }), false, 'Forward enabled'],
      [rejected(EITHER), page(rejectedWith([OWN_ERROR]), { timelineMax: 0 }), false, 'timeline not empty'],
      [rejected(EITHER), rejectedWith([OWN_ERROR, gccLine(EITHER.name)]), false, 'a session command was printed'],
      [rejected(EITHER), rejectedWith([OWN_ERROR, COMPILER_FAILED]), false, 'the compiler broke'],
    ]) expectResult(name, isOutcomeExpected, [watch, pg], expected, why);
  });
  it('header errors stay foreign for starts and compileError programs', () => {
    for (const [watch, pg, why] of [
      [rejected(), rejectedWith([CLANG_ERROR, HEADER_ERROR]), 'compile_error.c: the header error is not its own'],
      [rejected(), rejectedWith([HEADER_ERROR]), 'compile_error.c: a header error alone is not its error'],
      [started(), page(STARTED_PAGE, { consoleLines: [COUNTER_CMD, HEADER_ERROR] }), 'counter.c started next to a header error'],
    ]) expectResult(name, isOutcomeExpected, [watch, pg], false, why);
  });
});

describe("isSessionCommandForProgram for 'either' programs", () => {
  it('judges either like any other started program', () => {
    const name = 'isSessionCommandForProgram';
    expectResult(name, isSessionCommandForProgram, [started(EITHER), page(STARTED_PAGE, { consoleLines: [gccLine(EITHER.name)] })], true, 'its own command');
    expectResult(name, isSessionCommandForProgram, [started(EITHER), page(STARTED_PAGE, { consoleLines: [gccLine('hello.c')] })], false, 'another file\'s command');
  });
});

describe('isCompilingPageReset for a cancelled compile (Ctrl+C during a compile, 2b.3)', () => {
  const name = 'isCompilingPageReset';
  it('holds on a cleared page with an empty console, as long as it lasts', () => {
    expectResult(name, isCompilingPageReset, [cancelled(), EMPTY], true, 'measured: the page stays cleared and the console empty for good');
    expectResult(name, isCompilingPageReset, [cancelled(), absent], true, 'no debugger on the page');
  });
  it('fails when anything shows up', () => {
    for (const [overrides, why] of [
      [{ playDisabled: false }, 'a session started after all'],
      [{ timelineMax: 0 }, 'a step showed up'],
      [{ highlightedLine: 4 }, 'a line highlighted'],
      [{ consoleLines: [COUNTER_CMD] }, 'the dropped compile printed its gcc line'],
      [{ consoleLines: ['The program was stopped.'] }, 'a stop line: Ctrl+C during a compile stops no program'],
      [{ consoleLines: ERROR_CONSOLE }, 'a clang error from the dropped compile'],
    ]) expectResult(name, isCompilingPageReset, [cancelled(), page(EMPTY, overrides)], false, why);
  });
});

describe('isOutcomeExpected for cancelled and stopped sessions (2b.3)', () => {
  const name = 'isOutcomeExpected';
  it('is true for a cancelled compile, whatever the page (isCompilingPageReset judges it)', () => {
    for (const [pg, why] of [[EMPTY, 'cleared'], [SESSION, 'a session showing'], [REJECTED_PAGE, 'an error showing'], [absent, 'no page']]) {
      expectResult(name, isOutcomeExpected, [cancelled(), pg], true, `cancelled: ${why}`);
    }
  });
  it('started: a session stopped with Ctrl+C counts as on, even with no steps', () => {
    const STOPPED = 'The program was stopped.';
    for (const [pg, expected, why] of [
      [page(EMPTY, { consoleLines: [COUNTER_CMD, STOPPED] }), true, 'Ctrl+C before any step (max -1): Play disabled, the stop line shown'],
      [page(EMPTY, { consoleLines: [COUNTER_CMD, '5', STOPPED, `${PROMPT}9`] }), true, 'with a typed line before and a prompt line after'],
      [page(EMPTY, { consoleLines: [COUNTER_CMD] }), false, 'Play disabled with no steps and no stop line: it never ran'],
      [page(EMPTY, { consoleLines: [COUNTER_CMD, 'The program finished with exit code 0.'] }), false, 'no steps and only another end line: it never ran'],
      [page(EMPTY, { consoleLines: [COUNTER_CMD, 'The program was stopped after 100,000 steps, the most the debugger records.'] }), false, 'not the Ctrl+C line'],
      [page(EMPTY, { consoleLines: [COUNTER_CMD, 'The program was stopped'] }), false, 'the stop line without its full stop'],
      [page(EMPTY, { consoleLines: [COUNTER_CMD, STOPPED, RUNNER_FAILED] }), false, 'a stop does not excuse a broken runner'],
      [page(EMPTY, { timelineMax: 1, timelineIndex: 1, highlightedLine: 6, backDisabled: false, consoleLines: [COUNTER_CMD, STOPPED] }), true, 'stopped after two steps'],
    ]) expectResult(name, isOutcomeExpected, [started(), pg], expected, why);
  });
});
