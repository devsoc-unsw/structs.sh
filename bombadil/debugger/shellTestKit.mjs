// Helpers shared by the console shell unit tests (2c.2): shellRun, shellWatch,
// shellChecks and treeLag. Inputs are deep-frozen, so a function that mutates
// them throws. Trees come from filesWatchTestKit.mjs: folders hold their
// children in stored order, a file's text is opaque.
import assert from 'node:assert/strict';
import { deepFreeze, file, folder, root, show } from './filesWatchTestKit.mjs';

export { deepFreeze, show };

/**
 * root > work (hello.c, counter.c, sub (deep.c)), lists (linked_list.c), empty,
 * hello.c, top.c, "my file.c", "my dir" (inner.c). root/hello.c and
 * root/work/hello.c differ, so a wrong `..` shows (B22).
 */
export const SHELL_TREE = deepFreeze(root(
  folder('work', file('hello.c', 'H'), file('counter.c', 'C'), folder('sub', file('deep.c', 'D'))),
  folder('lists', file('linked_list.c', 'L')),
  folder('empty'),
  file('hello.c', 'R'),
  file('top.c', 'T'),
  file('my file.c', 'M'),
  folder('my dir', file('inner.c', 'I')),
));

/** Console text: the lines shown and whether the last one is still open. */
export const text = (lines = [], open = false) => ({ lines, open });
export const EMPTY_CONSOLE = text();

// Shell watch states and events, the caret at the draft's end unless given ------
export const atPrompt = ({ cwd = 'root', draft = '', caret = draft.length, shown = EMPTY_CONSOLE } = {}) => ({ status: 'prompt', cwd, draft, caret, text: shown });
export const compiling = ({ cwd = 'root', draft = '', caret = draft.length, shown = EMPTY_CONSOLE } = {}) => ({ status: 'compiling', cwd, draft, caret, text: shown });
export const running = (cwd = 'root') => ({ status: 'running', cwd });
export const stopping = (cwd = 'root') => ({ status: 'stopping', cwd });

export const typed = (value) => ({ type: 'typed', text: value });
export const ERASED = { type: 'erased' };
export const DELETED = { type: 'deleted' };
export const MOVED_LEFT = { type: 'movedLeft' };
export const MOVED_RIGHT = { type: 'movedRight' };
export const submitted = (tree = SHELL_TREE) => ({ type: 'submitted', tree });
export const COMPILED = { type: 'compiled' };
export const SESSION_STARTED = { type: 'sessionStarted' };
export const INTERRUPTED = { type: 'interrupted' };
export const sessionEnded = (lines) => ({ type: 'sessionEnded', lines });

/** One of every shell event, for "ignores everything but" loops. */
export const EVERY_SHELL_EVENT = [typed('ls'), ERASED, DELETED, MOVED_LEFT, MOVED_RIGHT, submitted(), COMPILED, SESSION_STARTED, INTERRUPTED, sessionEnded(['x'])];

// Assertions ------------------------------------------------------------------
const call = (name, args) => `${name}(${args.map(show).join(', ')})`;

/** `fn` on frozen `args` gives a value deep-equal to `expected`. Returns it. */
export const expectCall = (name, fn, args, expected, why) => {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.deepEqual(actual, expected, `${call(name, frozen)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
};

/** `fn` on frozen `args` returns the very object passed first, not a copy. */
export const expectSameFirst = (name, fn, args, why) => {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.equal(actual, frozen[0], `${call(name, frozen)} should return its first argument, the same object, because ${why}; got ${show(actual)}${actual === frozen[0] ? '' : ' (a different object)'}`);
  return actual;
};

/** `fn` on frozen `args` gives a non-empty string containing each of `parts`. */
export const expectProblem = (name, fn, args, parts, why) => {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  const shown = call(name, frozen);
  assert.ok(typeof actual === 'string' && actual.length > 0, `${shown} should be a non-empty reason because ${why}; got ${show(actual)}`);
  for (const part of parts) {
    assert.ok(actual.includes(part), `${shown} is a problem (${why}); its reason should contain ${show(part)} so it names what was expected and shown; got ${show(actual)}`);
  }
};
