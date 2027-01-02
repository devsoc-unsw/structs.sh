// filesWatch.ts: the file manager (tree pane, Create/Delete dialogs, which file is
// open and which folder Create uses) as a pure reducer over what a person does
// (2c.1). Paths are names joined by '/', from 'root'. Selection starts at root
// and resets there on delete.
// The queries (nodeAt, parentOf, openText, visibleRows, createOutcome) and longer
// sequences are in filesWatchQueries.test.mjs.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPTY_TEXT, NO_FILES } from './filesWatch.ts';
import {
  CANCELLED, clickCreate, clickFile, clickFolder, CLOSED, CONFIRMED, creating, DELETE_CLICKED, deleting, edited,
  ERASED, EVERY_EVENT, expectNext, expectSame, file, folder, inFolder, load, loaded,
  onFile, onFolderWithFile, root, ROOT_SELECTED, show, TREE, typed, UNLOADED, withChild, without, withText,
} from './filesWatchTestKit.mjs';

const HELLO = 'root/work/hello.c';
const COUNTER = 'root/work/counter.c';
const LINKED = 'root/lists/linked_list.c';
const ALL_EXPANDED = ['root', 'root/work', 'root/lists', 'root/empty'];
const TARGETS = [
  [ROOT_SELECTED, deleting('folder', 'root')],
  [inFolder('root/work'), deleting('folder', 'root/work')],
  [onFile(HELLO), deleting('file', HELLO)],
  [onFolderWithFile('root/work', HELLO), deleting('folder', 'root/work')],
  [onFolderWithFile('root', HELLO), deleting('folder', 'root')],
];
const SELECTIONS = TARGETS.map(([selection]) => selection);
// hello.c in two folders, each with its own text.
const TWINS = root(folder('work', file('hello.c', 'W')), folder('lists', file('hello.c', 'L')));

describe('NO_FILES and EMPTY_TEXT', () => {
  it('NO_FILES is the unloaded state', () => {
    assert.deepEqual(NO_FILES, UNLOADED, `NO_FILES should be ${show(UNLOADED)}; got ${show(NO_FILES)}`);
  });
  it('EMPTY_TEXT is textHash(\'\'), the text the live wiring sees for a new file', () => {
    assert.equal(EMPTY_TEXT, '0:811c9dc5', `EMPTY_TEXT should be textHash('') = "0:811c9dc5" (length 0, FNV-1a offset basis), so a new empty file matches the stored hash; got ${show(EMPTY_TEXT)}`);
  });
});

describe('transition from unloaded', () => {
  it('loaded gives a fresh page: only root, collapsed, nothing selected, no dialog', () => {
    expectNext(UNLOADED, load(), loaded(), 'the first state after a page load');
    expectNext(UNLOADED, load(root()), loaded({ tree: root() }), 'an empty root loads too');
  });
  it('ignores everything else, returning the same object', () => {
    for (const event of EVERY_EVENT.filter((e) => e.type !== 'loaded')) expectSame(UNLOADED, event, `unloaded ignores ${event.type}`);
  });
});

describe('transition on loaded (a reload) from loaded', () => {
  it('resets to a fresh page with the tree loaded, whatever was going on', () => {
    const fresh = loaded({ tree: TWINS });
    for (const [selection, target] of TARGETS) {
      for (const dialog of [CLOSED, creating('file', 'a.c'), target]) {
        expectNext(loaded({ expanded: ALL_EXPANDED, selection, dialog }), load(TWINS), fresh,
          `a reload forgets expanded folders, the selection (${selection.status}) and the dialog (${dialog.status}), and shows the stored tree`);
      }
    }
  });
});

describe('a dialog is modal', () => {
  const blocked = [clickFolder('root'), clickFolder('root/work'), clickFile(HELLO), clickCreate('file'), clickCreate('folder'), DELETE_CLICKED, edited('X')];
  it('while a create or delete dialog is open, clicks in the tree, Create, Delete and edits are ignored', () => {
    for (const dialog of [creating('file', 'a.c'), creating('folder', ''), deleting('file', HELLO)]) {
      const s = loaded({ expanded: ['root', 'root/work'], selection: onFile(HELLO), dialog });
      for (const event of blocked) expectSame(s, event, `the ${dialog.status} dialog covers the page, so ${event.type} does nothing`);
    }
  });
  it('while no dialog is open, typing a name, Backspace, Cancel and confirm are ignored', () => {
    for (const selection of SELECTIONS) {
      for (const event of [typed('a.c'), ERASED, CANCELLED, CONFIRMED]) expectSame(loaded({ expanded: ['root'], selection }), event, `no dialog is open (selection ${selection.status}), so ${event.type} does nothing`);
    }
  });
  it('the delete dialog has no name field: typing and Backspace are ignored', () => {
    expectSame(loaded({ selection: onFile(HELLO), dialog: deleting('file', HELLO) }), typed('a.c'), 'the delete dialog has only Cancel and Delete');
    expectSame(loaded({ selection: onFile(HELLO), dialog: deleting('file', HELLO) }), ERASED, 'the delete dialog has only Cancel and Delete');
  });
});

describe('transition on folderClicked', () => {
  it('a collapsed folder is expanded and selected', () => {
    expectNext(loaded(), clickFolder('root'), loaded({ expanded: ['root'], selection: inFolder('root') }), 'measured: on load only root shows; clicking it expands and selects it');
    expectNext(loaded({ expanded: ['root'], selection: inFolder('root') }), clickFolder('root/work'), loaded({ expanded: ['root', 'root/work'], selection: inFolder('root/work') }), 'another folder becomes the one Create uses');
    expectNext(loaded({ expanded: ['root'], selection: inFolder('root/work') }), clickFolder('root/work'), loaded({ expanded: ['root', 'root/work'], selection: inFolder('root/work') }), 'expanding the folder already selected');
  });
  it('expanding a folder selects it for Create and Delete while the file stays open', () => {
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: onFile(HELLO) }), clickFolder('root/lists'), loaded({ expanded: ['root', 'root/work', 'root/lists'], selection: onFolderWithFile('root/lists', HELLO) }), 'measured: selecting a folder keeps the file open');
  });
  it('collapsing a folder selects it and forgets its expanded descendants', () => {
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: inFolder('root/lists') }), clickFolder('root/work'), loaded({ expanded: ['root'], selection: inFolder('root/work') }), 'the folder clicked becomes the target for Create and Delete');
    expectNext(loaded({ expanded: ALL_EXPANDED, selection: inFolder('root/work') }), clickFolder('root'), loaded({ expanded: [], selection: ROOT_SELECTED }), 'collapsing root selects root and forgets the expanded folders inside it');
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: onFile(HELLO) }), clickFolder('root/work'), loaded({ expanded: ['root'], selection: onFolderWithFile('root/work', HELLO) }), 'collapsing the parent selects it and keeps its file open');
  });
  it('collapsing removes only paths below the folder, not siblings whose names start the same', () => {
    const tree = root(folder('work', folder('inner')), folder('workshop', folder('inner')), folder('work x'));
    const expanded = ['root', 'root/work', 'root/work/inner', 'root/workshop', 'root/workshop/inner', 'root/work x'];
    expectNext(loaded({ tree, expanded, selection: inFolder('root') }), clickFolder('root/work'), loaded({ tree, expanded: ['root', 'root/workshop', 'root/workshop/inner', 'root/work x'], selection: inFolder('root/work') }),
      '"root/workshop" and "root/work x" are not below "root/work" (below means starting with "root/work/")');
  });
  it('is ignored for a path that is not a folder in the tree', () => {
    const s = loaded({ expanded: ['root', 'root/work'], selection: inFolder('root/work') });
    for (const path of [HELLO, 'root/gone', 'root/work/gone', 'root/gone/work', 'work', '', 'root/', 'root/constructor']) {
      expectSame(s, clickFolder(path), `${show(path)} is not a folder of the tree (a file, missing, or a missing segment; never its nearest ancestor)`);
    }
  });
});

describe('transition on fileClicked', () => {
  it('opens the file and makes its parent the folder for Create, from any selection', () => {
    const base = { expanded: ['root', 'root/work', 'root/lists'] };
    for (const selection of [ROOT_SELECTED, inFolder('root/empty'), onFile(LINKED)]) {
      expectNext(loaded({ ...base, selection }), clickFile(HELLO), loaded({ ...base, selection: onFile(HELLO) }), `measured: clicking a file opens it, from ${show(selection)}`);
    }
  });
  it('clicking the open file restores its target and parent unless already selected', () => {
    const base = { expanded: ['root', 'root/work'] };
    expectSame(loaded({ ...base, selection: onFile(HELLO) }), clickFile(HELLO), 'nothing changes');
    expectNext(loaded({ ...base, selection: onFolderWithFile('root/work', HELLO) }), clickFile(HELLO), loaded({ ...base, selection: onFile(HELLO) }), 'the parent was selected, clicking its open file restores the file target');
    expectNext(loaded({ ...base, selection: onFolderWithFile('root/lists', HELLO) }), clickFile(HELLO), loaded({ ...base, selection: onFile(HELLO) }), 'clicking the open file makes its folder the one for Create again');
  });
  it('the same name in two folders: the clicked one opens', () => {
    expectNext(loaded({ tree: TWINS, expanded: ['root', 'root/work', 'root/lists'], selection: onFile('root/work/hello.c') }), clickFile('root/lists/hello.c'),
      loaded({ tree: TWINS, expanded: ['root', 'root/work', 'root/lists'], selection: onFile('root/lists/hello.c') }), 'root/lists/hello.c is another file than root/work/hello.c');
  });
  it('is ignored for a path that is not a file in the tree', () => {
    const s = loaded({ tree: without(TREE, HELLO), expanded: ['root', 'root/work'], selection: ROOT_SELECTED });
    for (const path of [HELLO, 'root/work', 'root', 'root/gone/counter.c', 'root/counter.c', 'counter.c', '']) {
      expectSame(s, clickFile(path), `${show(path)} is not a file of the tree (deleted, a folder, or missing; never an ancestor's file)`);
    }
  });
});

describe('transition on createClicked and deleteClicked', () => {
  it('createClicked opens an empty create dialog of that kind, whatever is selected', () => {
    for (const selection of SELECTIONS) {
      for (const what of ['file', 'folder']) {
        expectNext(loaded({ expanded: ['root'], selection }), clickCreate(what), loaded({ expanded: ['root'], selection, dialog: creating(what, '') }), `measured: the name field is empty each time (selection ${selection.status})`);
      }
    }
  });
  it('deleteClicked captures the selected kind and full path', () => {
    for (const [selection, dialog] of TARGETS) {
      expectNext(loaded({ expanded: ['root'], selection }), DELETE_CLICKED, loaded({ expanded: ['root'], selection, dialog }), `Delete captures the target for ${show(selection)}`);
    }
  });
});

describe('transition on typedName and erasedName', () => {
  const s = (name, what = 'file') => loaded({ selection: inFolder('root'), dialog: creating(what, name) });
  it('typedName appends exactly what was typed', () => {
    expectNext(s(''), typed('a.c'), s('a.c'), 'typed into the empty field');
    expectNext(s('my '), typed('file.c'), s('my file.c'), 'a second text after the first');
    expectNext(s(''), typed('  x  '), s('  x  '), 'spaces around are kept: the name is stored as typed');
    expectNext(s('', 'folder'), typed('Ünïcødé 名前'), s('Ünïcødé 名前', 'folder'), 'unicode in a folder name');
    expectNext(s('<b>'), typed('x'), s('<b>x'), 'markup is plain text');
  });
  it('typedName of nothing changes nothing', () => {
    expectSame(s('a'), typed(''), 'empty text appended');
  });
  it('erasedName drops the last code point', () => {
    expectNext(s('a.c'), ERASED, s('a.'), 'Backspace');
    expectNext(s('a'), ERASED, s(''), 'Backspace on one character');
    expectNext(s('a😀'), ERASED, s('a'), 'an emoji is one code point but two UTF-16 units: both go');
    expectNext(s('😀'), ERASED, s(''), 'an emoji alone');
    expectNext(s('caf\u00e9'), ERASED, s('caf'), 'a precomposed é is one code point');
    expectNext(s('e\u0301'), ERASED, s('e'), 'a combining accent is its own code point');
    expectNext(s('  ', 'folder'), ERASED, s(' ', 'folder'), 'a space is a character too');
  });
  it('erasedName on an empty name changes nothing', () => {
    expectSame(s(''), ERASED, 'nothing to erase');
  });
});

describe('transition on cancelled', () => {
  it('closes any dialog and changes nothing else (Cancel, Escape, click outside)', () => {
    for (const [selection, target] of TARGETS) {
      for (const dialog of [creating('file', 'a.c'), creating('folder', ''), target]) {
        expectNext(loaded({ expanded: ['root'], selection, dialog }), CANCELLED, loaded({ expanded: ['root'], selection }), `measured: closing does nothing (${dialog.status}, selection ${selection.status})`);
      }
    }
  });
});

describe('transition on confirmed in a create dialog', () => {
  const createIn = (selection, what, name, expanded = ['root']) => loaded({ expanded, selection, dialog: creating(what, name) });
  it('creates: the new file (EMPTY_TEXT) or empty folder comes last in the folder; selection and expanded stay', () => {
    expectNext(createIn(inFolder('root/work'), 'file', 'notes.c'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/work', file('notes.c', EMPTY_TEXT)), expanded: ['root'], selection: inFolder('root/work') }), 'measured: new items come last, also in a collapsed folder');
    expectNext(createIn(inFolder('root'), 'folder', 'more', ['root', 'root/work']), CONFIRMED, loaded({ tree: withChild(TREE, 'root', folder('more')), expanded: ['root', 'root/work'], selection: inFolder('root') }), 'a new folder is empty and collapsed');
    expectNext(createIn(inFolder('root/empty'), 'file', 'first.c'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/empty', file('first.c')), expanded: ['root'], selection: inFolder('root/empty') }), 'the first item of an empty folder');
  });
  it('uses the folder of the selection: folder or file (maybe not the file\'s own)', () => {
    expectNext(createIn(onFolderWithFile('root/lists', HELLO), 'file', 'b.c'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/lists', file('b.c')), expanded: ['root'], selection: onFolderWithFile('root/lists', HELLO) }), 'a folder selected after opening hello.c gets the item; hello.c stays open');
    expectNext(createIn(onFile(HELLO), 'folder', 'sub'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/work', folder('sub')), expanded: ['root'], selection: onFile(HELLO) }), 'measured: opening a file makes its folder the one for Create');
    expectNext(createIn(ROOT_SELECTED, 'file', 'a.c', []), CONFIRMED, loaded({ tree: withChild(TREE, 'root', file('a.c')), expanded: [], selection: ROOT_SELECTED }), 'before anything is clicked, Create puts the item in root (B16 fixed)');
  });
  it('keeps the name exactly as typed: spaces, unicode, markup, case', () => {
    for (const name of [' spaced name.c ', 'Ünïcødé 名前.c', '<b>x', 'Hello.c', ' hello.c', 'hello.c.', '.hidden', 'a b']) {
      expectNext(createIn(inFolder('root/work'), 'file', name), CONFIRMED, loaded({ tree: withChild(TREE, 'root/work', file(name)), expanded: ['root'], selection: inFolder('root/work') }), `${show(name)} differs from every name in root/work, so it is created as typed`);
    }
  });
  it('the same name in another folder is created', () => {
    expectNext(createIn(inFolder('root/lists'), 'file', 'hello.c'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/lists', file('hello.c')), expanded: ['root'], selection: inFolder('root/lists') }), 'measured: the same name in two folders works');
    expectNext(createIn(inFolder('root/empty'), 'folder', 'work'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/empty', folder('work')), expanded: ['root'], selection: inFolder('root/empty') }), 'a folder named like one in root, inside another folder');
  });
  it('exists: a name already in that folder (file or folder alike) closes the dialog and changes nothing', () => {
    for (const [selection, what, name, why] of [
      [inFolder('root/work'), 'file', 'hello.c', 'measured: alert("File already exists.")'],
      [inFolder('root/work'), 'folder', 'hello.c', 'a folder named like a file there'],
      [inFolder('root'), 'file', 'empty', 'a file named like a folder there'],
      [inFolder('root'), 'folder', 'work', 'measured: alert("Folder already exists.")'],
      [onFile(LINKED), 'file', 'linked_list.c', 'the open file\'s own name in its folder'],
    ]) expectNext(createIn(selection, what, name), CONFIRMED, loaded({ expanded: ['root'], selection }), why);
  });
  it('creates folders and files with names shared with root or Object.prototype', () => {
    for (const name of ['root', 'constructor', 'toString', 'hasOwnProperty', '__proto__.c']) {
      for (const item of [file(name), folder(name)]) {
        expectNext(createIn(ROOT_SELECTED, item.kind, name), CONFIRMED, loaded({ tree: withChild(TREE, 'root', item), expanded: ['root'] }), `a new ${item.kind} named ${show(name)} in root`);
      }
    }
  });
  it('keeps the Create dialog open after a rejected name', () => {
    for (const what of ['file', 'folder']) {
      for (const name of ['__proto__', 'a/b', '.', '..']) {
        expectSame(createIn(ROOT_SELECTED, what, name), CONFIRMED, `invalid ${what} name ${show(name)} stays available for correction`);
      }
    }
  });
  it('blank: an empty or all-space name is ignored, the dialog stays open', () => {
    for (const name of ['', ' ', '   ']) {
      expectSame(createIn(inFolder('root'), 'file', name), CONFIRMED, `measured: Create is disabled while the name ${show(name)} is blank`);
    }
  });
});

describe('transition on confirmed in the delete dialog', () => {
  const deleteWith = (selection, expanded = ['root', 'root/work'], tree = TREE) => {
    const dialog = selection.target === 'file' ? deleting('file', selection.file) : deleting('folder', selection.folder);
    return loaded({ tree, expanded, selection, dialog });
  };
  it('with a file selected: the file goes and selection resets to root', () => {
    expectNext(deleteWith(onFile(HELLO)), CONFIRMED, loaded({ tree: without(TREE, HELLO), expanded: ['root', 'root/work'], selection: ROOT_SELECTED }), 'measured: deletes the open file and resets selection to root');
    expectNext(deleteWith(onFile(LINKED)), CONFIRMED, loaded({ tree: without(TREE, LINKED), expanded: ['root', 'root/work'], selection: ROOT_SELECTED }), 'the only file of lists: an empty folder stays');
    const inRoot = root(file('a.c', 'A'), folder('work'));
    expectNext(deleteWith(onFile('root/a.c'), ['root'], inRoot), CONFIRMED, loaded({ tree: root(folder('work')), expanded: ['root'], selection: ROOT_SELECTED }), 'a file right in root');
  });
  it('the same name in two folders: only the open one goes', () => {
    expectNext(deleteWith(onFile('root/lists/hello.c'), ['root', 'root/lists'], TWINS), CONFIRMED, loaded({ tree: without(TWINS, 'root/lists/hello.c'), expanded: ['root', 'root/lists'], selection: ROOT_SELECTED }), 'root/work/hello.c is another file');
  });
  it('with a folder other than root selected: it goes with all it holds, leaves expanded, and resets selection to root', () => {
    expectNext(deleteWith(inFolder('root/work')), CONFIRMED, loaded({ tree: without(TREE, 'root/work'), expanded: ['root'], selection: ROOT_SELECTED }), 'measured: deletes the selected folder with its files');
    const tree = root(folder('work', folder('inner', file('deep.c', 'D'))), folder('workshop', folder('inner')));
    const expanded = ['root', 'root/work', 'root/work/inner', 'root/workshop', 'root/workshop/inner'];
    expectNext(deleteWith(inFolder('root/work'), expanded, tree), CONFIRMED, loaded({ tree: root(folder('workshop', folder('inner'))), expanded: ['root', 'root/workshop', 'root/workshop/inner'], selection: ROOT_SELECTED }),
      'root/work and root/work/inner leave expanded; root/workshop is not below root/work');
    expectNext(deleteWith(inFolder('root/empty'), ['root']), CONFIRMED, loaded({ tree: without(TREE, 'root/empty'), expanded: ['root'], selection: ROOT_SELECTED }), 'an empty, collapsed folder');
  });
  it('clears a file below the deleted folder but keeps one below a sibling with a shared prefix', () => {
    const tree = root(folder('work', folder('sub', file('x.c'))), folder('workshop', file('x.c')));
    const remaining = without(tree, 'root/work');
    for (const [open, selection] of [
      ['root/work/sub/x.c', ROOT_SELECTED],
      ['root/workshop/x.c', onFolderWithFile('root', 'root/workshop/x.c')],
    ]) {
      const before = deleteWith(onFolderWithFile('root/work', open), ['root', 'root/work', 'root/work/sub'], tree);
      const after = expectNext(before, CONFIRMED, loaded({ tree: remaining, expanded: ['root'], selection }), `deleting work while ${open} is open`);
      expectSame(after, CONFIRMED, 'a repeated confirmation during fade-out must do nothing');
    }
  });
  it('with root selected: the dialog closes and nothing else changes', () => {
    const selection = onFolderWithFile('root', HELLO);
    expectNext(deleteWith(selection, []), CONFIRMED, loaded({ selection }), 'root remains protected even with hello.c open');
    const tree = withChild(TREE, 'root', folder('root'));
    expectNext(deleteWith(inFolder('root/root'), ['root'], tree), CONFIRMED, loaded({ expanded: ['root'] }), 'a folder named root inside root is a regular delete target');
    expectNext(deleteWith(ROOT_SELECTED, ['root'], TREE), CONFIRMED, loaded({ tree: TREE, expanded: ['root'], selection: ROOT_SELECTED }), 'measured: root cannot be deleted');
  });
});

describe('transition on edited', () => {
  it('with a file open: replaces its text', () => {
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: onFile(HELLO) }), edited('H2'), loaded({ tree: withText(TREE, HELLO, 'H2'), expanded: ['root', 'root/work'], selection: onFile(HELLO) }), 'the whole text of the open file is replaced');
    expectNext(loaded({ selection: onFolderWithFile('root/lists', HELLO) }), edited(''), loaded({ tree: withText(TREE, HELLO, ''), selection: onFolderWithFile('root/lists', HELLO) }), 'the open file is edited whatever folder was picked since');
    expectNext(loaded({ tree: TWINS, selection: onFile('root/lists/hello.c') }), edited('L2'), loaded({ tree: withText(TWINS, 'root/lists/hello.c', 'L2'), selection: onFile('root/lists/hello.c') }), 'measured: each hello.c keeps its own text');
  });
  it('the same text changes nothing', () => {
    expectSame(loaded({ selection: onFile(HELLO) }), edited('H'), 'hello.c already holds H');
  });
  it('is ignored unless a file is open', () => {
    expectSame(loaded({ selection: ROOT_SELECTED }), edited('X'), 'B18: no file open');
    expectSame(loaded({ selection: inFolder('root/work') }), edited('X'), 'B18: only a folder selected');
  });
});
