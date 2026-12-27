// treeLag.ts: B25, the file pane one command behind the console (2c.2). The
// page redraws the pane when the console gets text, just before the command
// runs; so a command that changes the tree and prints nothing leaves the pane
// showing the tree from before it until the next redraw.
import { describe, it } from 'node:test';
import { transition } from './treeLag.ts';
import { file, withChild, without } from './filesWatchTestKit.mjs';
import { deepFreeze, expectCall, expectSameFirst, SHELL_TREE as T } from './shellTestKit.mjs';

const CURRENT = { status: 'current' };
const behind = (tree) => ({ status: 'behind', tree });
const ran = (before, after, printed) => ({ type: 'shellRan', before, after, printed });
const REDRAWN = { type: 'redrawn' };
const expectNext = (lag, event, expected, why) => expectCall('transition', transition, [lag, event], expected, why);
const expectSame = (lag, event, why) => expectSameFirst('transition', transition, [lag, event], why);

const TOUCHED = deepFreeze(withChild(T, 'root', file('a.c')));
const REMOVED = deepFreeze(without(T, 'root/top.c'));
const BOTH = deepFreeze(without(TOUCHED, 'root/top.c'));

describe('shellRan', () => {
  it('a changed tree and nothing printed: behind, showing the tree before the command', () => {
    expectNext(CURRENT, ran(T, TOUCHED, false), behind(T), 'measured: after touch a.c the pane lacks a.c until the next redraw');
    expectNext(CURRENT, ran(T, REMOVED, false), behind(T), 'measured: after rm top.c the pane still shows it');
  });
  it('while behind, the next command redraws first: behind again only with the tree before it', () => {
    expectNext(behind(T), ran(TOUCHED, BOTH, false), behind(TOUCHED), 'measured: only the last changing command can be missing');
    expectNext(behind(T), ran(TOUCHED, TOUCHED, false), CURRENT, 'measured: any further line redraws, an empty one too');
    expectNext(behind(T), ran(TOUCHED, BOTH, true), CURRENT, 'the command printed, which redraws after it ran');
  });
  it('a changed tree with output: current', () => {
    expectNext(CURRENT, ran(T, TOUCHED, true), CURRENT, 'measured: output of the same command redraws the pane');
  });
  it('an unchanged tree (the same object): current, printed or not', () => {
    expectSame(CURRENT, ran(T, T, false), 'nothing changed; nothing to lag');
    expectSame(CURRENT, ran(T, T, true), 'nothing changed');
    expectNext(behind(T), ran(TOUCHED, TOUCHED, true), CURRENT, 'the redraw before the command catches up');
  });
  it('the same object when nothing changes, also while behind', () => {
    const lag = behind(T);
    expectSame(lag, ran(T, TOUCHED, false), 'already behind with this very tree');
  });
});

describe('redrawn', () => {
  it('catches up', () => {
    expectNext(behind(T), REDRAWN, CURRENT, 'measured: opening a file, expanding a folder, a dialog or Compile redraws the pane');
    expectSame(CURRENT, REDRAWN, 'already current');
  });
});
