// shellChecks.ts: whether the console matches the shell model (2c.2).
// consoleDifference: at the prompt and while compiling, the input's value and
// its mirror are prompt + draft and the lines are the model's, in order; in a
// session 2b.3 checks the console. sessionLineProblem: a running session shows
// exactly one prompt-led gcc line, `<prompt of cwd>gcc -g NAME -o a`.
// isSessionShown and isSessionOver: when the page shows a session's start and end.
import { describe, it } from 'node:test';
import { caretDifference, consoleDifference, isSessionOver, isSessionShown, sessionLineProblem } from './shellChecks.ts';
import { atPrompt, compiling, expectCall, expectProblem, running, stopping, text } from './shellTestKit.mjs';

const shown = (value, lines = [], mirror = value) => ({ value, mirror, lines });
const noDifference = (watch, console, why) => expectCall('consoleDifference', consoleDifference, [watch, console], null, why);
const difference = (watch, console, parts, why) => expectProblem('consoleDifference', consoleDifference, [watch, console], parts, why);

const LINES = ['structs.sh/root % cd work', 'structs.sh/root/work % pwd', '/root/work'];
const WORK = (draft = '') => atPrompt({ cwd: 'root/work', draft, shown: text(LINES) });

describe('consoleDifference at the prompt and while compiling', () => {
  for (const [status, make] of [['prompt', atPrompt], ['compiling', compiling]]) {
    it(`${status}: null when value and mirror are prompt + draft and the lines match`, () => {
      noDifference(make({ cwd: 'root/work', draft: 'ls su', shown: text(LINES) }), shown('structs.sh/root/work % ls su', LINES), 'everything matches');
      noDifference(make(), shown('structs.sh/root % '), 'no draft, no lines');
      noDifference(make({ cwd: 'root/my dir', draft: '  x  ', shown: text(['a'], true) }), shown('structs.sh/root/my dir %   x  ', ['a']), 'spaces kept; an open line is still one line');
    });
  }
  it('names the expected and shown value', () => {
    difference(WORK('ls'), shown('structs.sh/root % ls', LINES), ['structs.sh/root/work % ls', 'structs.sh/root % ls'], 'the prompt shows the wrong folder');
    difference(WORK('ls'), shown('structs.sh/root/work % sl', LINES), ['structs.sh/root/work % ls', 'structs.sh/root/work % sl'], 'the draft shown is another');
    difference(WORK(''), shown('', LINES), ['structs.sh/root/work % '], 'the prompt is missing');
    difference(compiling({ draft: 'ab' }), shown('ab'), ['structs.sh/root % ab'], 'measured: the prompt stays until the session starts');
  });
  it('names the expected and shown mirror', () => {
    difference(WORK('ls'), shown('structs.sh/root/work % ls', LINES, 'structs.sh/root/work % lx'), ['structs.sh/root/work % ls', 'structs.sh/root/work % lx'], 'the mirror shows another draft');
  });
  it('names the expected and shown line', () => {
    const watch = atPrompt({ cwd: 'root/work', shown: text(['alpha', 'beta', 'gamma']) });
    const value = 'structs.sh/root/work % ';
    difference(watch, shown(value, ['alpha', 'betta', 'gamma']), ['beta', 'betta'], 'the second line differs');
    difference(watch, shown(value, ['alpha', 'beta']), ['gamma'], 'the last line is missing');
    difference(watch, shown(value, ['alpha', 'beta', 'gamma', 'delta']), ['delta'], 'an extra line is shown');
    difference(watch, shown(value, ['beta', 'alpha', 'gamma']), ['alpha', 'beta'], 'the order matters');
    difference(atPrompt(), shown('structs.sh/root % ', ['left over']), ['left over'], 'the console should be empty (after clear)');
  });
});

describe('consoleDifference in a session', () => {
  it('is null whatever the console shows (2b.3 checks it)', () => {
    noDifference(running('root/work'), shown('', ['anything']), 'the lines belong to the program');
    noDifference(stopping('root/work'), shown('', ['anything']), 'the prompt is not back yet');
    noDifference(running(), shown('structs.sh/root % ', [], 'x'), 'the prompt may be back a moment before sessionEnded');
  });
});

describe('caretDifference', () => {
  /** The console's input holding `value` with its caret at `caret` and the cursor drawn at `drawn`. */
  const caretAt = (value, caret, drawn = caret) => ({ value, mirror: value, lines: LINES, start: caret, end: caret, drawn });
  const PROMPT = 'structs.sh/root/work % ';
  const middle = atPrompt({ cwd: 'root/work', draft: 'ls', caret: 1 });
  const none = (watch, console, why) => expectCall('caretDifference', caretDifference, [watch, console], null, why);
  const wrong = (watch, console, parts, why) => expectProblem('caretDifference', caretDifference, [watch, console], parts, why);
  it('at the prompt: the caret is counted from after the prompt', () => {
    none(middle, caretAt(`${PROMPT}ls`, PROMPT.length + 1), 'the caret and the cursor are after the l');
    wrong(middle, caretAt(`${PROMPT}ls`, PROMPT.length + 2), [`${PROMPT}l▮s`, `${PROMPT}ls▮`], 'the caret is at the end instead');
    wrong(middle, caretAt(`${PROMPT}ls`, PROMPT.length + 1, PROMPT.length), [`${PROMPT}l▮s`, `${PROMPT}▮ls`], 'the cursor is drawn elsewhere');
  });
  it('in a session only the drawn cursor counts', () => {
    none(running(), caretAt('12', 1), 'drawn at the caret');
    wrong(stopping(), caretAt('12', 1, 2), ['1▮2', '12▮'], 'drawn elsewhere');
  });
});

describe('isSessionShown and isSessionOver', () => {
  const PROMPT = 'structs.sh/root/work % ';
  const page = (playDisabled, consoleLines) => ({ kind: 'present', playDisabled, consoleLines });
  const GCC = `${PROMPT}gcc -g hello.c -o a`;
  for (const [value, shownPage, isShown, isOver, why] of [
    [PROMPT, page(true, []), false, true, 'Play disabled and the prompt there: no session'],
    [`${PROMPT}ls`, page(true, []), false, true, 'a line typed after the prompt'],
    ['', page(false, [GCC]), true, false, 'the input lost its prompt: the session is on'],
    ['', page(false, []), true, false, 'the input lost its prompt, so a missing gcc line is a problem'],
    [PROMPT, page(false, [GCC]), true, false, 'the gcc line is there a moment before the input is emptied'],
    [PROMPT, page(false, []), false, false, 'Play is enabled a moment before the gcc line and the empty input'],
    ['', page(true, [GCC]), true, false, 'Ctrl+C: the prompt is not back yet'],
    [PROMPT, page(true, [GCC]), false, true, 'the prompt is back; the gcc line stays'],
  ]) {
    it(why, () => {
      expectCall('isSessionShown', isSessionShown, [value, shownPage], isShown, why);
      expectCall('isSessionOver', isSessionOver, [value, shownPage], isOver, why);
    });
  }
});

describe('sessionLineProblem', () => {
  const problem = (watch, name, lines, parts, why) => expectProblem('sessionLineProblem', sessionLineProblem, [watch, name, lines], parts, why);
  const none = (watch, name, lines, why) => expectCall('sessionLineProblem', sessionLineProblem, [watch, name, lines], null, why);
  const GCC = 'structs.sh/root/work % gcc -g hello.c -o a';
  it('null in a running session showing the one gcc line of its cwd', () => {
    none(running('root/work'), 'hello.c', [GCC], 'measured: the console shows structs.sh/<cwd> % gcc -g <name> -o a');
    none(running('root/work'), 'hello.c', [GCC, 'Hello, world!', 'gcc -g other.c -o a'], 'program output that does not start with the prompt is not the gcc line');
    none(running('root/my dir'), 'my file.c', ['structs.sh/root/my dir % gcc -g my file.c -o a'], 'spaces in cwd and name');
  });
  it('a missing gcc line is a problem naming the expected line', () => {
    problem(running('root/work'), 'hello.c', [], [GCC], 'no lines at all');
    problem(running('root/work'), 'hello.c', ['Hello, world!'], [GCC], 'only program output');
  });
  it('a gcc line with another prompt or name is a problem naming expected and shown', () => {
    problem(running('root/work'), 'hello.c', ['structs.sh/root % gcc -g hello.c -o a'], [GCC, 'structs.sh/root % gcc -g hello.c -o a'], 'the prompt of root, not of cwd root/work');
    problem(running('root/work'), 'hello.c', ['structs.sh/root/work % gcc -g counter.c -o a'], [GCC, 'structs.sh/root/work % gcc -g counter.c -o a'], 'another file');
    problem(running('root/work'), 'hello.c', [GCC, 'structs.sh/root % gcc -g hello.c -o a'], ['structs.sh/root % gcc -g hello.c -o a'], 'another prompt-led gcc line besides the right one');
  });
  it('two gcc lines are a problem: there is exactly one', () => {
    problem(running('root/work'), 'hello.c', [GCC, GCC], [GCC], 'Compile empties the console before printing the gcc line once');
  });
  it('a session being stopped is still checked', () => {
    none(stopping('root/work'), 'hello.c', [GCC], 'the right line');
    problem(stopping('root/work'), 'hello.c', ['structs.sh/root % gcc -g hello.c -o a'], [GCC], 'Ctrl+C must not hide a wrong line');
  });
  it('null outside a session', () => {
    for (const watch of [atPrompt({ cwd: 'root/work' }), compiling({ cwd: 'root/work' })]) none(watch, 'hello.c', [], `${watch.status}: no session to show its line`);
  });
});
