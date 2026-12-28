// shellWatch.ts: the console without a program (2c.2). appendText follows the
// console's lines (all text joined, split at newlines, empty lines dropped, so
// text printed without a newline runs on into the next). The reducer follows the
// prompt's working folder, the draft and the lines through typing, Enter,
// Compile and the session it starts.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { appendText, FRESH_SHELL, submitResult, transition } from './shellWatch.ts';
import { without } from './filesWatchTestKit.mjs';
import {
  atPrompt, COMPILED, compiling, DELETED, EMPTY_CONSOLE, ERASED, EVERY_SHELL_EVENT, expectCall, expectSameFirst, INTERRUPTED, MOVED_LEFT, MOVED_RIGHT, running, stopping,
  SESSION_STARTED, sessionEnded, SHELL_TREE as T, show, submitted, text, typed,
} from './shellTestKit.mjs';

const expectNext = (state, event, expected, why) => expectCall('transition', transition, [state, event], expected, why);
const expectSame = (state, event, why) => expectSameFirst('transition', transition, [state, event], why);
/** Each [event, expected] applied in turn from `start`. */
const play = (start, steps, why) => steps.reduce((state, [event, expected]) => expectNext(state, event, expected, why), start);

describe('FRESH_SHELL', () => {
  it('is the prompt in root with no draft and no lines', () => {
    const expected = atPrompt();
    assert.deepEqual(FRESH_SHELL, expected, `FRESH_SHELL should be ${show(expected)}: measured, cwd is root after every load; got ${show(FRESH_SHELL)}`);
  });
});

describe('appendText', () => {
  const append = (shown, added, expected, why) => expectCall('appendText', appendText, [shown, added], expected, why);
  it('splits at newlines and drops empty lines', () => {
    append(EMPTY_CONSOLE, 'abc\n', text(['abc']), 'one closed line');
    append(EMPTY_CONSOLE, 'a\nb\n', text(['a', 'b']), 'two closed lines');
    append(text(['x']), '\n\na\n\n\nb\n\n', text(['x', 'a', 'b']), 'measured: empty lines are dropped');
  });
  it('text without a final newline leaves the last line open', () => {
    append(EMPTY_CONSOLE, 'abc', text(['abc'], true), 'no newline at the end');
    append(text(['x']), 'a\nb', text(['x', 'a', 'b'], true), 'b is still open');
  });
  it('an open last line is continued by the next text', () => {
    append(text(['x', 'exists'], true), 'structs.sh/root % pwd\n', text(['x', 'existsstructs.sh/root % pwd']), 'measured: ...directory existsstructs.sh/root % pwd');
    append(text(['ab'], true), 'c', text(['abc'], true), 'still open');
    append(text(['ab'], true), '\n', text(['ab']), 'a lone newline closes it');
    append(text(['ab'], true), '\nc\n', text(['ab', 'c']), 'closed, then a new line');
  });
  it('returns the same object when nothing changes', () => {
    for (const shown of [EMPTY_CONSOLE, text(['a']), text(['a'], true)]) expectSameFirst('appendText', appendText, [shown, ''], 'no text is added');
    for (const shown of [EMPTY_CONSOLE, text(['a'])]) expectSameFirst('appendText', appendText, [shown, '\n\n'], 'only empty lines, which are dropped, and the last line was not open');
  });
});

describe('typed and erased at the prompt and while compiling', () => {
  for (const [status, make] of [['prompt', atPrompt], ['compiling', compiling]]) {
    const shown = status === 'prompt' ? text(['old']) : EMPTY_CONSOLE;
    it(`${status}: typed appends to the draft; empty text changes nothing`, () => {
      play(make({ cwd: 'root/work', shown }), [
        [typed('l'), make({ cwd: 'root/work', draft: 'l', shown })],
        [typed('s wo'), make({ cwd: 'root/work', draft: 'ls wo', shown })],
        [typed('  '), make({ cwd: 'root/work', draft: 'ls wo  ', shown })],
      ], 'typing goes to the draft after the prompt');
      expectSame(make({ draft: 'ls', shown }), typed(''), 'nothing typed');
    });
    it(`${status}: erased drops the last code point; never the prompt`, () => {
      const cases = [['ls', 'l'], ['a🙂', 'a'], ['日本', '日'], ['e\u0301', 'e'], ['é', ''], ['x ', 'x'], ['🙂🙂', '🙂']];
      for (const [draft, after] of cases) expectNext(make({ draft, shown }), ERASED, make({ draft: after, shown }), `Backspace removes one code point of ${show(draft)}`);
      expectSame(make({ cwd: 'root/work', shown }), ERASED, 'measured: the prompt cannot be erased');
    });
    it(`${status}: the caret moves, and text and keys act at it (B12)`, () => {
      const at = (draft, caret) => make({ cwd: 'root/work', draft, caret, shown });
      play(at('pd', 2), [
        [MOVED_LEFT, at('pd', 1)],
        [typed('wx'), at('pwxd', 3)],
        [ERASED, at('pwd', 2)],
        [MOVED_LEFT, at('pwd', 1)],
        [DELETED, at('pd', 1)],
        [MOVED_RIGHT, at('pd', 2)],
      ], 'keys act at the caret');
    });
  }
});

describe('submitted at the prompt', () => {
  const echo = (cwd, draft) => `structs.sh/${cwd} % ${draft}`;
  it('echoes prompt + draft, then prints the output; the draft empties', () => {
    expectNext(atPrompt({ draft: 'pwd' }), submitted(), atPrompt({ shown: text([echo('root', 'pwd'), '/root']) }), 'measured: the input value and a newline, then the output');
    expectNext(atPrompt({ cwd: 'root/work', draft: 'ls', shown: text(['before']) }), submitted(), atPrompt({ cwd: 'root/work', shown: text(['before', echo('root/work', 'ls'), 'hello.c counter.c sub']) }), 'earlier lines stay');
  });
  it('the echo keeps the draft exactly, spaces included', () => {
    expectNext(atPrompt({ draft: '  pwd  ' }), submitted(), atPrompt({ shown: text([echo('root', '  pwd  '), '/root']) }), 'the echo is the input\'s value; the command is trimmed');
  });
  it('a blank line, an unknown command or an empty ls print only the echo', () => {
    expectNext(atPrompt(), submitted(), atPrompt({ shown: text([echo('root', '')]) }), 'measured: an empty line is echoed as the prompt alone');
    expectNext(atPrompt({ draft: 'foo' }), submitted(), atPrompt({ shown: text([echo('root', 'foo')]) }), 'measured (B27): nothing more');
    expectNext(atPrompt({ cwd: 'root/empty', draft: 'ls' }), submitted(), atPrompt({ cwd: 'root/empty', shown: text([echo('root/empty', 'ls')]) }), 'ls of an empty folder prints only a newline, an empty line, dropped');
  });
  it('the whole line runs wherever the caret is, which then starts over (B12)', () => {
    expectNext(atPrompt({ draft: 'pwd', caret: 1 }), submitted(), atPrompt({ shown: text([echo('root', 'pwd'), '/root']) }), 'Enter with p▮wd');
  });
  it('clear empties the console, its own echo included', () => {
    expectNext(atPrompt({ cwd: 'root/work', draft: 'clear', shown: text(['a', 'b'], true) }), submitted(), atPrompt({ cwd: 'root/work' }), 'measured');
  });
  it('cd moves the prompt: the echo has the old one, the next echo the new one', () => {
    play(atPrompt({ draft: 'cd work' }), [
      [submitted(), atPrompt({ cwd: 'root/work', shown: text([echo('root', 'cd work')]) })],
      [typed('pwd'), atPrompt({ cwd: 'root/work', draft: 'pwd', shown: text([echo('root', 'cd work')]) })],
      [submitted(), atPrompt({ cwd: 'root/work', shown: text([echo('root', 'cd work'), echo('root/work', 'pwd'), '/root/work']) })],
    ], 'cd changes cwd silently');
  });
  it('a message without a newline runs on into the next echo (B24)', () => {
    play(atPrompt({ draft: 'mkdir work' }), [
      [submitted(), atPrompt({ shown: text([echo('root', 'mkdir work'), 'failed to create a new directory, directory exists'], true) })],
      [typed('pwd'), atPrompt({ draft: 'pwd', shown: text([echo('root', 'mkdir work'), 'failed to create a new directory, directory exists'], true) })],
      [submitted(), atPrompt({ shown: text([echo('root', 'mkdir work'), `failed to create a new directory, directory exists${echo('root', 'pwd')}`, '/root']) })],
    ], 'measured: ...directory existsstructs.sh/root % pwd');
    expectNext(atPrompt({ draft: 'mkdir a/b' }), submitted(), atPrompt({ shown: text([echo('root', 'mkdir a/b'), 'mkdir: cannot create directory a/b'], true) }), 'B24: no newline either');
  });
  it('the tree comes with the event and is not kept', () => {
    const dead = without(T, 'root/work');
    expectNext(atPrompt({ cwd: 'root/work', draft: 'rm top.c' }), submitted(dead), atPrompt({ cwd: 'root/work', shown: text([echo('root/work', 'rm top.c'), 'rm: top.c: No such file exists']) }), 'the command runs on the tree given');
  });
});

describe('submitResult', () => {
  it('at the prompt: what runLine gives for the draft in cwd', () => {
    expectCall('submitResult', submitResult, [atPrompt({ draft: 'cd work' }), T], { tree: T, cwd: 'root/work', output: '', clears: false, removed: null }, 'cd work from root');
    expectCall('submitResult', submitResult, [atPrompt({ cwd: 'root/work', draft: 'rm hello.c' }), T],
      { tree: without(T, 'root/work/hello.c'), cwd: 'root/work', output: '', clears: false, removed: 'root/work/hello.c' }, 'rm of a file in cwd');
    expectCall('submitResult', submitResult, [atPrompt({ draft: 'clear' }), T], { tree: T, cwd: 'root', output: '', clears: true, removed: null }, 'clear');
  });
  it('null while compiling or in a session: Enter does not run a command', () => {
    expectCall('submitResult', submitResult, [compiling({ draft: 'ls' }), T], null, 'the session is starting');
    for (const state of [running('root/work'), stopping('root/work')]) expectCall('submitResult', submitResult, [state, T], null, 'typed lines go to the program');
  });
});

describe('Compile and the session', () => {
  it('compiled from the prompt: compiling, console emptied, cwd and draft kept', () => {
    expectNext(atPrompt({ cwd: 'root/work', draft: 'ls', shown: text(['a', 'b'], true) }), COMPILED, compiling({ cwd: 'root/work', draft: 'ls' }), 'measured: Compile empties the console at once and keeps the prompt');
    expectNext(atPrompt({ draft: 'ls', caret: 1 }), COMPILED, compiling({ draft: 'ls', caret: 1 }), 'the caret stays in the draft');
  });
  it('compiled while compiling: still compiling, no lines, draft kept', () => {
    expectSame(compiling({ cwd: 'root/work', draft: 'ls' }), COMPILED, 'nothing to empty');
    expectNext(compiling({ draft: 'ls', shown: text(['x']) }), COMPILED, compiling({ draft: 'ls' }), 'any lines go');
  });
  it('submitted while compiling is ignored', () => {
    expectSame(compiling({ cwd: 'root/work', draft: 'ls' }), submitted(), 'the generator never presses Enter while compiling');
  });
  it('sessionStarted: only from compiling, to running with the same cwd', () => {
    expectNext(compiling({ cwd: 'root/work', draft: 'ls' }), SESSION_STARTED, running('root/work'), 'measured: the input is empty with no prompt; lines belong to the program');
    expectSame(atPrompt({ draft: 'x' }), SESSION_STARTED, 'no Compile came first');
    expectSame(running('root/work'), SESSION_STARTED, 'already running');
  });
  it('sessionEnded from running or compiling: the prompt is back with no draft and the lines given', () => {
    const lines = ['structs.sh/root/work % gcc -g hello.c -o a', 'Hello', 'The program was stopped.'];
    expectNext(running('root/work'), sessionEnded(lines), atPrompt({ cwd: 'root/work', shown: text(lines) }), 'measured: Ctrl+C, then the prompt with cwd unchanged');
    expectNext(compiling({ cwd: 'root/work', draft: 'ls' }), sessionEnded(['x']), atPrompt({ cwd: 'root/work', shown: text(['x']) }), 'the session ended before it was seen to start');
    expectNext(running(), sessionEnded([]), atPrompt(), 'no lines shown');
  });
  it('interrupted: only from running, to stopping until the prompt is back', () => {
    expectNext(running('root/work'), INTERRUPTED, stopping('root/work'), 'Ctrl+C: the prompt is not back yet');
    expectNext(stopping('root/work'), sessionEnded(['x']), atPrompt({ cwd: 'root/work', shown: text(['x']) }), 'the prompt is back, cwd unchanged');
  });
  it('sessionEnded at the prompt is ignored', () => {
    expectSame(atPrompt({ cwd: 'root/work', draft: 'ls', shown: text(['a']) }), sessionEnded(['b']), 'no session to end');
  });
  it('running: typing and Enter are ignored; compiled goes back to compiling with no draft', () => {
    for (const event of [typed('ls'), ERASED, DELETED, MOVED_LEFT, MOVED_RIGHT, submitted()]) expectSame(running('root/work'), event, `in a session ${event.type} is the program's (2b.3)`);
    expectNext(running('root/work'), COMPILED, compiling({ cwd: 'root/work' }), 'Compile again: the console empties, the prompt shows with no draft');
  });
});

describe('every state and event', () => {
  // [state, event type, expected state or 'same'].
  const S = { prompt: atPrompt({ cwd: 'root/work', draft: 'pwd', shown: text(['a']) }), compiling: compiling({ cwd: 'root/work', draft: 'pwd' }), running: running('root/work'), stopping: stopping('root/work') };
  const expected = {
    prompt: {
      typed: atPrompt({ cwd: 'root/work', draft: 'pwdls', shown: text(['a']) }), erased: atPrompt({ cwd: 'root/work', draft: 'pw', shown: text(['a']) }),
      deleted: 'same', movedLeft: atPrompt({ cwd: 'root/work', draft: 'pwd', caret: 2, shown: text(['a']) }), movedRight: 'same',
      submitted: atPrompt({ cwd: 'root/work', shown: text(['a', 'structs.sh/root/work % pwd', '/root/work']) }),
      compiled: compiling({ cwd: 'root/work', draft: 'pwd' }), sessionStarted: 'same', interrupted: 'same', sessionEnded: 'same',
    },
    compiling: {
      typed: compiling({ cwd: 'root/work', draft: 'pwdls' }), erased: compiling({ cwd: 'root/work', draft: 'pw' }), submitted: 'same',
      deleted: 'same', movedLeft: compiling({ cwd: 'root/work', draft: 'pwd', caret: 2 }), movedRight: 'same',
      compiled: 'same', sessionStarted: running('root/work'), interrupted: 'same', sessionEnded: atPrompt({ cwd: 'root/work', shown: text(['x']) }),
    },
    running: {
      typed: 'same', erased: 'same', deleted: 'same', movedLeft: 'same', movedRight: 'same', submitted: 'same', compiled: compiling({ cwd: 'root/work' }), sessionStarted: 'same',
      interrupted: stopping('root/work'), sessionEnded: atPrompt({ cwd: 'root/work', shown: text(['x']) }),
    },
    stopping: {
      typed: 'same', erased: 'same', deleted: 'same', movedLeft: 'same', movedRight: 'same', submitted: 'same', compiled: compiling({ cwd: 'root/work' }), sessionStarted: 'same',
      interrupted: 'same', sessionEnded: atPrompt({ cwd: 'root/work', shown: text(['x']) }),
    },
  };
  for (const [status, state] of Object.entries(S)) {
    it(`from ${status}`, () => {
      for (const event of EVERY_SHELL_EVENT) {
        const next = expected[status][event.type];
        const why = `the contract for ${event.type} in ${status}`;
        if (next === 'same') expectSame(state, event, why);
        else expectNext(state, event, next, why);
      }
    });
  }
});
