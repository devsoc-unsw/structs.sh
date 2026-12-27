// filesWatch.ts, event shellRan (2c.2): a command entered at the console's
// prompt changed the tree. The pane's model takes the new tree; when rm took
// the open file, selection resets to root as after Delete. Nothing else
// changes, also with a dialog open.
import { describe, it } from 'node:test';
import {
  CLOSED, creating, deleting, expectNext, expectSame, file, inFolder, loaded, onFile, onFolderWithFile, ROOT_SELECTED, TREE,
  UNLOADED, withChild, without,
} from './filesWatchTestKit.mjs';

const HELLO = 'root/work/hello.c';
const COUNTER = 'root/work/counter.c';
const shellRan = (tree, removed = null) => ({ type: 'shellRan', tree, removed });
const TOUCHED = withChild(TREE, 'root/work', file('a.c'));
const NO_HELLO = without(TREE, HELLO);
const NO_COUNTER = without(TREE, COUNTER);
const EXPANDED = ['root', 'root/work'];

describe('shellRan from unloaded', () => {
  it('is ignored', () => {
    expectSame(UNLOADED, shellRan(TOUCHED), 'no page is loaded');
    expectSame(UNLOADED, shellRan(NO_HELLO, HELLO), 'no page is loaded');
  });
});

describe('shellRan from loaded', () => {
  it('replaces the tree; expanded folders, selection and dialog stay', () => {
    for (const selection of [ROOT_SELECTED, inFolder('root/lists'), onFile(HELLO), onFolderWithFile('root/lists', HELLO)]) {
      expectNext(loaded({ expanded: EXPANDED, selection }), shellRan(TOUCHED), loaded({ tree: TOUCHED, expanded: EXPANDED, selection }),
        `touch a.c in the console: the tree has a.c; selection ${selection.status} is untouched`);
    }
  });
  it('rm of the open file: selection resets to root, as after Delete', () => {
    expectNext(loaded({ expanded: EXPANDED, selection: onFile(HELLO) }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: ROOT_SELECTED }),
      'rm of the open file resets selection to root as Delete does');
    expectNext(loaded({ expanded: EXPANDED, selection: onFolderWithFile('root/lists', HELLO) }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: ROOT_SELECTED }),
      'folder resets to root along with clearing the open file');
  });
  it('rm of another file: the open file stays open', () => {
    expectNext(loaded({ expanded: EXPANDED, selection: onFile(HELLO) }), shellRan(NO_COUNTER, COUNTER), loaded({ tree: NO_COUNTER, expanded: EXPANDED, selection: onFile(HELLO) }),
      'counter.c is not the open file');
    const selection = onFolderWithFile('root/lists', HELLO);
    expectNext(loaded({ expanded: EXPANDED, selection }), shellRan(NO_COUNTER, COUNTER), loaded({ tree: NO_COUNTER, expanded: EXPANDED, selection }),
      'removing counter.c keeps hello.c open and lists selected for Delete');
    expectNext(loaded({ expanded: EXPANDED, selection: inFolder('root/work') }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: inFolder('root/work') }),
      'no file is open');
  });
  it('a dialog open: the tree is still replaced and the dialog stays', () => {
    for (const dialog of [creating('file', 'n.c'), creating('folder', ''), deleting('folder', 'root/work')]) {
      expectNext(loaded({ expanded: EXPANDED, selection: inFolder('root/work'), dialog }), shellRan(TOUCHED), loaded({ tree: TOUCHED, expanded: EXPANDED, selection: inFolder('root/work'), dialog }),
        `the ${dialog.status} dialog does not stop what the console already did`);
    }
    expectNext(loaded({ expanded: EXPANDED, selection: onFile(HELLO), dialog: deleting('file', HELLO) }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: ROOT_SELECTED, dialog: deleting('file', HELLO) }),
      'the event applies in full under a dialog: the open file was removed');
  });
  it('a folder captured for Delete survives rm of the open file', () => {
    const dialog = deleting('folder', 'root/lists');
    const before = loaded({ selection: onFolderWithFile('root/lists', HELLO), dialog });
    const next = expectNext(before, shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, dialog }), 'rm resets selection without changing the dialog');
    expectNext(next, { type: 'confirmed' }, loaded({ tree: without(NO_HELLO, 'root/lists') }), 'confirmation still deletes the captured folder');
  });
  it('the same tree object: the same state, whatever removed says', () => {
    const states = [loaded(), loaded({ expanded: EXPANDED, selection: onFile(HELLO) }), loaded({ expanded: EXPANDED, selection: inFolder('root/work'), dialog: creating('file', 'x') })];
    for (const state of states) {
      expectSame(state, shellRan(TREE), `the command changed nothing (selection ${state.selection.status}, dialog ${state.dialog.status})`);
      expectSame(state, shellRan(TREE, null), 'pwd, ls, cd and refusals leave the tree object as it was');
    }
    expectSame(loaded({ expanded: EXPANDED, selection: onFile(HELLO), dialog: CLOSED }), shellRan(TREE, HELLO), 'the tree object is unchanged, so nothing was removed');
  });
});
