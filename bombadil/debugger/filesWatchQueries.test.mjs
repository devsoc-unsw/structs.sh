// filesWatch.ts queries over the model (nodeAt, parentOf, openText, visibleRows,
// createOutcome) and longer sequences a person really does (2c.1). The rules of
// transition itself are in filesWatch.test.mjs.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createOutcome, EMPTY_TEXT, NO_FILES, nodeAt, openText, parentOf, visibleRows } from './filesWatch.ts';
import {
  CANCELLED, clickCreate, clickFile, clickFolder, CONFIRMED, creating, DELETE_CLICKED, deleting, deepFreeze, edited,
  ERASED, file, folder, inFolder, load, loaded, onFile, onFolderWithFile, play, root, ROOT_SELECTED, SAME, show,
  TREE, typed, UNLOADED, withChild, without, withText,
} from './filesWatchTestKit.mjs';

const HELLO = 'root/work/hello.c';
const COUNTER = 'root/work/counter.c';
const TWINS = deepFreeze(root(folder('work', file('hello.c', 'W')), folder('lists', file('hello.c', 'L'))));

/** `fn(...args)` on frozen args should deep-equal `expected`. */
const expectResult = (name, fn, args, expected, why) => {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.deepEqual(actual, expected, `${name}(${frozen.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
};
/** A row of the tree pane; its name is the last segment of its path. */
const row = (path, kind, depth, open = false) => ({ path, name: path.slice(path.lastIndexOf('/') + 1), kind, depth, open });

describe('nodeAt', () => {
  it('finds root, folders and files by their path', () => {
    expectResult('nodeAt', nodeAt, [TREE, 'root'], TREE, '"root" is the tree itself');
    expectResult('nodeAt', nodeAt, [TREE, 'root/work'], TREE.children[0], 'a folder in root');
    expectResult('nodeAt', nodeAt, [TREE, HELLO], file('hello.c', 'H'), 'a file in a folder');
    expectResult('nodeAt', nodeAt, [TREE, 'root/empty'], folder('empty'), 'an empty folder');
    expectResult('nodeAt', nodeAt, [TWINS, 'root/lists/hello.c'], file('hello.c', 'L'), 'the same name in another folder is another file');
    const odd = root(folder('my dir', file(' a b.c ', 'S'), file('Ünïcødé 名前', 'U'), file('<b>x', 'M')));
    for (const [path, text] of [['root/my dir/ a b.c ', 'S'], ['root/my dir/Ünïcødé 名前', 'U'], ['root/my dir/<b>x', 'M']]) {
      expectResult('nodeAt', nodeAt, [odd, path], file(path.split('/')[2], text), 'names are matched exactly: spaces, unicode, markup');
    }
  });
  it('is null when any segment is missing, never an ancestor', () => {
    for (const [path, why] of [
      ['root/gone', 'no such child of root'],
      ['root/gone/hello.c', 'B14: the page\'s findNodeByPath skips a missing segment and finds root/hello.c or root; the model must not'],
      ['root/work/gone', 'no such file in work: not work itself'],
      ['root/work/hello.c/x', 'a file holds nothing'],
      ['root/lists/hello.c', 'hello.c is in work, not lists'],
      ['root/Work', 'names are case sensitive'],
      ['root/work ', 'a trailing space is part of the name'],
      ['work', 'paths start at root'],
      ['', 'the empty path'],
      ['root/', 'an empty last segment'],
      ['root//work', 'an empty middle segment'],
      ['root/constructor', 'a name every JS object has is still missing'],
      ['root/__proto__', 'a name every JS object has is still missing'],
    ]) expectResult('nodeAt', nodeAt, [TREE, path], null, why);
  });
});

describe('parentOf', () => {
  it('drops the last segment; null for root', () => {
    for (const [path, expected] of [
      ['root', null], ['root/work', 'root'], [HELLO, 'root/work'], ['root/my dir/ a b.c', 'root/my dir'], ['root/a/b/c.d.e', 'root/a/b'],
    ]) expectResult('parentOf', parentOf, [path], expected, expected === null ? 'root has no parent' : 'the folder holding it');
  });
});

describe('openText', () => {
  it('is the open file\'s text only when the selection is file', () => {
    expectResult('openText', openText, [loaded({ selection: onFile(HELLO) })], 'H', 'hello.c is open');
    expectResult('openText', openText, [loaded({ selection: onFolderWithFile('root/lists', COUNTER), dialog: creating('file', 'x') })], 'C', 'a folder picked since and an open dialog do not close the file');
    expectResult('openText', openText, [loaded({ tree: TWINS, selection: onFile('root/lists/hello.c') })], 'L', 'the text of the hello.c that is open');
    for (const [state, why] of [
      [UNLOADED, 'no page'],
      [loaded(), 'root selected on load: the editor is empty'],
      [loaded({ selection: inFolder('root/work') }), 'only a folder'],
    ]) expectResult('openText', openText, [state], null, why);
  });
});

describe('visibleRows', () => {
  it('unloaded: none; fresh page: root alone, collapsed', () => {
    expectResult('visibleRows', visibleRows, [NO_FILES], [], 'no page');
    expectResult('visibleRows', visibleRows, [loaded()], [row('root', 'folder', 0)], 'measured: on load only root shows');
  });
  it('children of expanded folders, depth first in stored order, depth from 0 at root', () => {
    expectResult('visibleRows', visibleRows, [loaded({ expanded: ['root'], selection: inFolder('root') })],
      [row('root', 'folder', 0), row('root/work', 'folder', 1), row('root/lists', 'folder', 1), row('root/empty', 'folder', 1)], 'root expanded; folders are never highlighted');
    expectResult('visibleRows', visibleRows, [loaded({ expanded: ['root/lists', 'root', 'root/work', 'root/empty'] })],
      [row('root', 'folder', 0), row('root/work', 'folder', 1), row(HELLO, 'file', 2), row(COUNTER, 'file', 2), row('root/lists', 'folder', 1), row('root/lists/linked_list.c', 'file', 2), row('root/empty', 'folder', 1)],
      'all expanded: each folder\'s children right after it, whatever order expanded lists them in');
    expectResult('visibleRows', visibleRows, [loaded({ expanded: ['root/work'] })], [row('root', 'folder', 0)], 'an expanded folder inside a collapsed one does not show');
  });
  it('marks the open file\'s row open; nothing else', () => {
    const base = { expanded: ['root', 'root/work'] };
    const rows = (open) => [row('root', 'folder', 0), row('root/work', 'folder', 1), row(HELLO, 'file', 2, open === HELLO), row(COUNTER, 'file', 2, open === COUNTER), row('root/lists', 'folder', 1), row('root/empty', 'folder', 1)];
    expectResult('visibleRows', visibleRows, [loaded({ ...base, selection: onFile(COUNTER) })], rows(COUNTER), 'measured: the open file\'s row is highlighted');
    expectResult('visibleRows', visibleRows, [loaded({ ...base, selection: onFolderWithFile('root/lists', COUNTER) })], rows(COUNTER), 'it stays highlighted when another folder is selected');
    expectResult('visibleRows', visibleRows, [loaded({ ...base, selection: inFolder('root/work') })], rows(null), 'a folder selected: no row highlighted');
    expectResult('visibleRows', visibleRows, [loaded({ expanded: ['root'], selection: onFile(HELLO) })],
      [row('root', 'folder', 0), row('root/work', 'folder', 1), row('root/lists', 'folder', 1), row('root/empty', 'folder', 1)], 'the open file is hidden in a collapsed folder');
  });
  it('the same name in two folders: only the open one is marked', () => {
    expectResult('visibleRows', visibleRows, [loaded({ tree: TWINS, expanded: ['root', 'root/work', 'root/lists'], selection: onFile('root/lists/hello.c') })],
      [row('root', 'folder', 0), row('root/work', 'folder', 1), row('root/work/hello.c', 'file', 2), row('root/lists', 'folder', 1), row('root/lists/hello.c', 'file', 2, true)], 'paths tell the two hello.c apart');
  });
  it('names exactly as stored, new items last, deep folders', () => {
    const tree = root(file('z.c'), folder('a', folder('b', folder('c', file('deep.c')))), file(' spaced name.c '), file('Ünïcødé 名前'), file('<b>x'));
    expectResult('visibleRows', visibleRows, [loaded({ tree, expanded: ['root', 'root/a', 'root/a/b', 'root/a/b/c'] })], [
      row('root', 'folder', 0), row('root/z.c', 'file', 1), row('root/a', 'folder', 1), row('root/a/b', 'folder', 2), row('root/a/b/c', 'folder', 3), row('root/a/b/c/deep.c', 'file', 4),
      row('root/ spaced name.c ', 'file', 1), row('root/Ünïcødé 名前', 'file', 1), row('root/<b>x', 'file', 1),
    ], 'stored order, not sorted; names untouched');
  });
});

describe('createOutcome', () => {
  const outcome = (selection, name, tree = TREE, what = 'file') => loaded({ tree, selection, dialog: creating(what, name) });
  it('is null when no create dialog is open', () => {
    for (const [state, why] of [[UNLOADED, 'no page'], [loaded({ selection: inFolder('root') }), 'no dialog'], [loaded({ selection: inFolder('root'), dialog: deleting('folder', 'root') }), 'the delete dialog']]) {
      expectResult('createOutcome', createOutcome, [state], null, why);
    }
  });
  it('says what Create would do', () => {
    for (const [state, expected, why] of [
      [outcome(inFolder('root/work'), 'new.c'), 'creates', 'a new name in a selected folder'],
      [outcome(ROOT_SELECTED, 'a.c'), 'creates', 'on load root is selected (B16 fixed)'],
      [outcome(onFolderWithFile('root/lists', HELLO), 'hello.c'), 'creates', 'the file\'s folder is not the one for Create: lists has no hello.c'],
      [outcome(inFolder('root/work'), ' hello.c'), 'creates', 'a leading space makes another name'],
      [outcome(inFolder('root/work'), 'Hello.c'), 'creates', 'names are case sensitive'],
      [outcome(inFolder('root/work'), 'hello.c'), 'exists', 'hello.c is in work'],
      [outcome(ROOT_SELECTED, 'work'), 'exists', 'work is already in root'],
      [outcome(onFile(HELLO), 'counter.c', TREE, 'folder'), 'exists', 'a folder named like a file in that folder'],
      [outcome(inFolder('root'), 'lists'), 'exists', 'a file named like a folder in that folder'],
      [outcome(inFolder('root/work'), ''), 'blank', 'measured: Create is disabled with no name'],
      [outcome(inFolder('root/work'), '  '), 'blank', 'measured: only spaces is blank'],
      [outcome(ROOT_SELECTED, '__proto__'), 'invalid', 'reserved file name'],
      [outcome(ROOT_SELECTED, 'a/b', TREE, 'folder'), 'invalid', 'a slash in a folder name'],
      [outcome(ROOT_SELECTED, '__proto__.c'), 'creates', 'only the exact reserved name fails'],
      ...['.', '..'].flatMap((name) => ['file', 'folder'].map((what) => [outcome(ROOT_SELECTED, name, TREE, what), 'invalid', `B21: a ${what} named ${name} is refused`])),
      ...['...', '.hidden', '..c', '.c'].map((name) => [outcome(ROOT_SELECTED, name), 'creates', 'B21: only exactly . and .. are refused']),
      [outcome(inFolder('root/gone'), 'x'), 'nowhere', 'selected folder does not exist in tree'],
    ]) expectResult('createOutcome', createOutcome, [state], expected, why);
  });
});

describe('longer sequences', () => {
  it('a first visit: open a file, edit it, create files with a correction, a duplicate, the same name elsewhere', () => {
    const work = { expanded: ['root', 'root/work'] };
    let tree = withText(TREE, HELLO, 'H2');
    const notes = 'root/work/my notes.c';
    const s = play(NO_FILES, [
      [load(), loaded(), 'the page loads'],
      [clickFolder('root'), loaded({ expanded: ['root'], selection: inFolder('root') }), 'root expanded'],
      [clickFolder('root/work'), loaded({ ...work, selection: inFolder('root/work') }), 'work expanded'],
      [clickFile(HELLO), loaded({ ...work, selection: onFile(HELLO) }), 'hello.c opened'],
      [edited('H2'), loaded({ tree, ...work, selection: onFile(HELLO) }), 'a program written into it'],
      [clickCreate('file'), loaded({ tree, ...work, selection: onFile(HELLO), dialog: creating('file') }), 'Create file'],
      [typed('my '), loaded({ tree, ...work, selection: onFile(HELLO), dialog: creating('file', 'my ') }), 'part of a name'],
      [typed('notes.cc'), loaded({ tree, ...work, selection: onFile(HELLO), dialog: creating('file', 'my notes.cc') }), 'the rest, with a typo'],
      [ERASED, loaded({ tree, ...work, selection: onFile(HELLO), dialog: creating('file', 'my notes.c') }), 'Backspace fixes it'],
      [clickFile(COUNTER), SAME, 'the dialog is modal'],
      [CONFIRMED, loaded({ tree: (tree = withChild(tree, 'root/work', file('my notes.c'))), ...work, selection: onFile(HELLO) }), 'created last in work'],
      [clickFile(notes), loaded({ tree, ...work, selection: onFile(notes) }), 'the new file opened'],
      [edited('N1'), loaded({ tree: (tree = withText(tree, notes, 'N1')), ...work, selection: onFile(notes) }), 'written'],
      [clickCreate('file'), loaded({ tree, ...work, selection: onFile(notes), dialog: creating('file') }), 'Create file again'],
      [typed('hello.c'), loaded({ tree, ...work, selection: onFile(notes), dialog: creating('file', 'hello.c') }), 'a name already in work'],
      [CONFIRMED, loaded({ tree, ...work, selection: onFile(notes) }), 'File already exists: nothing changes'],
      [clickFolder('root/lists'), loaded({ tree, expanded: [...work.expanded, 'root/lists'], selection: onFolderWithFile('root/lists', notes) }), 'lists picked, my notes.c stays open'],
      [clickCreate('file'), loaded({ tree, expanded: [...work.expanded, 'root/lists'], selection: onFolderWithFile('root/lists', notes), dialog: creating('file') }), 'Create file'],
      [typed('hello.c'), loaded({ tree, expanded: [...work.expanded, 'root/lists'], selection: onFolderWithFile('root/lists', notes), dialog: creating('file', 'hello.c') }), 'the same name, another folder'],
      [CONFIRMED, loaded({ tree: (tree = withChild(tree, 'root/lists', file('hello.c'))), expanded: [...work.expanded, 'root/lists'], selection: onFolderWithFile('root/lists', notes) }), 'created in lists'],
    ]);
    expectResult('visibleRows', visibleRows, [s], [
      row('root', 'folder', 0), row('root/work', 'folder', 1), row(HELLO, 'file', 2), row(COUNTER, 'file', 2), row(notes, 'file', 2, true),
      row('root/lists', 'folder', 1), row('root/lists/linked_list.c', 'file', 2), row('root/lists/hello.c', 'file', 2), row('root/empty', 'folder', 1),
    ], 'after the first visit');
    expectResult('openText', openText, [s], 'N1', 'my notes.c is open');
    expectResult('nodeAt', nodeAt, [s.tree, 'root/lists/hello.c'], file('hello.c', EMPTY_TEXT), 'the new hello.c is empty, the other keeps H2');
  });
  it('delete the open file, recreate it, open it and edit: selection resets to root and recreated file works immediately', () => {
    const expanded = ['root', 'root/work'];
    const gone = without(TREE, COUNTER);
    const back = withChild(gone, 'root', file('counter.c'));
    const s = play(loaded({ expanded, selection: onFile(COUNTER) }), [
      [DELETE_CLICKED, loaded({ expanded, selection: onFile(COUNTER), dialog: deleting('file', COUNTER) }), 'Delete'],
      [CANCELLED, loaded({ expanded, selection: onFile(COUNTER) }), 'changed their mind'],
      [DELETE_CLICKED, loaded({ expanded, selection: onFile(COUNTER), dialog: deleting('file', COUNTER) }), 'Delete again'],
      [CONFIRMED, loaded({ tree: gone, expanded, selection: ROOT_SELECTED }), 'counter.c deleted, selection resets to root'],
      [edited('ignored'), SAME, 'no file is open after delete'],
      [clickCreate('file'), loaded({ tree: gone, expanded, selection: ROOT_SELECTED, dialog: creating('file') }), 'Create file'],
      [typed('counter.c'), loaded({ tree: gone, expanded, selection: ROOT_SELECTED, dialog: creating('file', 'counter.c') }), 'the same name'],
      [CONFIRMED, loaded({ tree: back, expanded, selection: ROOT_SELECTED }), 'created in root since selection reset to root'],
      [clickFile('root/counter.c'), loaded({ tree: back, expanded, selection: onFile('root/counter.c') }), 'opens immediately'],
      [edited('C2'), loaded({ tree: withText(back, 'root/counter.c', 'C2'), expanded, selection: onFile('root/counter.c') }), 'typing is saved'],
    ]);
    expectResult('openText', openText, [s], 'C2', 'the new counter.c holds what was typed');
  });
  it('folders: collapse forgets inside, delete a folder resets to root so Create puts in root, reload', () => {
    const tree = withChild(TREE, 'root/lists', folder('old', file('a.c', 'A')));
    const noLists = without(tree, 'root/lists');
    const inRoot = withChild(noLists, 'root', folder('lists'));
    const moved = withChild(inRoot, 'root/work', folder('lists'));
    play(NO_FILES, [
      [load(tree), loaded({ tree }), 'the page loads'],
      [clickFolder('root'), loaded({ tree, expanded: ['root'], selection: inFolder('root') }), 'root'],
      [clickFolder('root/lists'), loaded({ tree, expanded: ['root', 'root/lists'], selection: inFolder('root/lists') }), 'lists'],
      [clickFolder('root/lists/old'), loaded({ tree, expanded: ['root', 'root/lists', 'root/lists/old'], selection: inFolder('root/lists/old') }), 'old, inside lists'],
      [clickFolder('root/lists'), loaded({ tree, expanded: ['root'], selection: inFolder('root/lists') }), 'collapsing lists selects it and forgets old'],
      [clickFolder('root/lists'), loaded({ tree, expanded: ['root', 'root/lists'], selection: inFolder('root/lists') }), 'lists again: old comes back collapsed'],
      [DELETE_CLICKED, loaded({ tree, expanded: ['root', 'root/lists'], selection: inFolder('root/lists'), dialog: deleting('folder', 'root/lists') }), 'Delete'],
      [CONFIRMED, loaded({ tree: noLists, expanded: ['root'], selection: ROOT_SELECTED }), 'lists goes with old and a.c; selection resets to root'],
      [clickCreate('folder'), loaded({ tree: noLists, expanded: ['root'], selection: ROOT_SELECTED, dialog: creating('folder') }), 'Create folder'],
      [typed('lists'), loaded({ tree: noLists, expanded: ['root'], selection: ROOT_SELECTED, dialog: creating('folder', 'lists') }), 'a name'],
      [CONFIRMED, loaded({ tree: inRoot, expanded: ['root'], selection: ROOT_SELECTED }), 'created in root after delete reset'],
      [clickFolder('root/work'), loaded({ tree: inRoot, expanded: ['root', 'root/work'], selection: inFolder('root/work') }), 'another folder picked'],
      [clickCreate('folder'), loaded({ tree: inRoot, expanded: ['root', 'root/work'], selection: inFolder('root/work'), dialog: creating('folder') }), 'Create folder'],
      [typed('lists'), loaded({ tree: inRoot, expanded: ['root', 'root/work'], selection: inFolder('root/work'), dialog: creating('folder', 'lists') }), 'the old name'],
      [CONFIRMED, loaded({ tree: moved, expanded: ['root', 'root/work'], selection: inFolder('root/work') }), 'created in work'],
      [load(moved), loaded({ tree: moved }), 'reload: collapsed, root selected'],
    ]);
  });
  it('B15: deleting another folder keeps the editor open, then clicking the file selects it again', () => {
    const expanded = ['root', 'root/work'];
    const tree = without(TREE, 'root/empty');
    const selection = onFolderWithFile('root/empty', HELLO);
    const kept = onFolderWithFile('root', HELLO);
    play(loaded({ expanded, selection: onFile(HELLO) }), [
      [clickFolder('root/empty'), loaded({ expanded: [...expanded, 'root/empty'], selection }), 'empty picked last'],
      [DELETE_CLICKED, loaded({ expanded: [...expanded, 'root/empty'], selection, dialog: deleting('folder', 'root/empty') }), 'Delete targets empty'],
      [CONFIRMED, loaded({ tree, expanded, selection: kept }), 'empty goes, hello.c stays open with root selected'],
      [DELETE_CLICKED, loaded({ tree, expanded, selection: kept, dialog: deleting('folder', 'root') }), 'Delete now targets root'],
      [CONFIRMED, loaded({ tree, expanded, selection: kept }), 'root is protected'],
      [clickFile(HELLO), loaded({ tree, expanded, selection: onFile(HELLO) }), 'hello.c selected again'],
      [DELETE_CLICKED, loaded({ tree, expanded, selection: onFile(HELLO), dialog: deleting('file', HELLO) }), 'Delete targets hello.c'],
      [CANCELLED, loaded({ tree, expanded, selection: onFile(HELLO) }), 'cancel leaves hello.c selected'],
      [CONFIRMED, SAME, 'a stale click on the closing dialog does nothing'],
    ]);
  });
});
