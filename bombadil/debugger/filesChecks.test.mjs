// filesChecks.ts: whether the page matches the file manager model (2c.1).
// readTree reads localStorage.fileSystem (already JSON.parsed) into a tree or
// names what is broken; treeDifference, rowsDifference, dialogProblem and
// storedProblem give the first difference between the model and the page, or
// null. Stored values below follow the measured format: each child keyed by its
// name with name, path (parent path + '/' + name), parentPath, type, and data
// (file) or children (folder).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INITIAL_LOCAL_STORAGE_FS } from '../../client/src/visualiser-debugger/Component/FileTree/FS/IFileSystem.ts';
import { dialogProblem, editorAccessProblem, readTree, rowsDifference, saveWarningProblem, storedProblem, treeDifference } from './filesChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
/** Frozen arguments: the checks must never mutate their inputs. */
const expectResult = (name, fn, args, expected, why) => {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.deepEqual(actual, expected, `${name}(${frozen.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
};
/** A non-empty reason that contains each of `parts` (the path concerned, the expected and the actual value). */
const expectReason = (call, actual, parts, why) => {
  assert.ok(typeof actual === 'string' && actual.length > 0, `${call} should be a non-empty reason because ${why}; got ${show(actual)}`);
  for (const part of parts) assert.ok(actual.includes(part), `${call} is a problem (${why}); its reason should contain ${show(part)} so it explains itself; got ${show(actual)}`);
};
const expectProblem = (name, fn, args, parts, why) => {
  const frozen = args.map(deepFreeze);
  expectReason(`${name}(${frozen.map(show).join(', ')})`, fn(...frozen), parts, why);
};

// Model trees.
const file = (name, text) => ({ kind: 'file', name, text });
const folder = (name, ...children) => ({ kind: 'folder', name, children });
const root = (...children) => folder('root', ...children);

// Stored values as the page writes them. `hash` stands in for textHash.
const hash = (data) => `#${data}`;
const sFile = (parent, name, data = '') => ({ name, path: `${parent}/${name}`, parentPath: parent, type: 'file', data });
const sDir = (parent, name, build = () => []) => {
  const path = `${parent}/${name}`;
  return { name, path, parentPath: parent, type: 'dir', children: Object.fromEntries(build(path).map((node) => [node.name, node])) };
};
const sRoot = (...children) => ({ name: 'root', path: 'root', type: 'dir', children: Object.fromEntries(children.map((node) => [node.name, node])) });
const STORED = sRoot(
  sDir('root', 'work', (p) => [sFile(p, 'hello.c', 'int main(void) {}'), sFile(p, 'counter.c', 'int c;')]),
  sDir('root', 'lists', (p) => [sFile(p, 'linked_list.c', 'struct node;')]),
  sDir('root', 'empty'),
);
const MODEL = root(
  folder('work', file('hello.c', '#int main(void) {}'), file('counter.c', '#int c;')),
  folder('lists', file('linked_list.c', '#struct node;')),
  folder('empty'),
);
/** STORED with the child `key` of root replaced by `node` (or added when missing). */
const withRootChild = (key, node) => ({ ...STORED, children: { ...STORED.children, [key]: node } });
/** STORED with work/hello.c replaced by `node` under `key`. */
const withHello = (node, key = 'hello.c') => {
  const work = STORED.children.work;
  return withRootChild('work', { ...work, children: { [key]: node, 'counter.c': work.children['counter.c'] } });
};
const HELLO = sFile('root/work', 'hello.c', 'int main(void) {}');

describe('readTree: values that read', () => {
  it('B19: the bundled examples have consistent paths and parent paths', () => {
    const stored = JSON.parse(JSON.stringify(INITIAL_LOCAL_STORAGE_FS));
    const result = readTree(stored, hash);
    assert.ok('tree' in result, `the initial fileSystem must pass readTree on first load, got ${result.problem}`);
    assert.ok(result.tree.children.length > 0, 'the bundled tree should include examples under root');
  });
  it('reads the stored tree in key order, each file\'s text being hash(data)', () => {
    expectResult('readTree', readTree, [STORED, hash], { tree: MODEL }, 'the measured format');
    expectResult('readTree', readTree, [sRoot(), hash], { tree: root() }, 'an empty root');
    expectResult('readTree', readTree, [{ ...sRoot(), parentPath: undefined }, hash], { tree: root() }, 'measured: root\'s parentPath is undefined (missing once JSON-parsed)');
  });
  it('keeps stored order (new items last) and names exactly, with spaces, unicode and markup', () => {
    const stored = sRoot(sFile('root', 'z.c', 'z'), sDir('root', 'my dir', (p) => [sFile(p, ' a b.c ', ''), sFile(p, 'Ünïcødé 名前', 'u'), sFile(p, '<b>x', '<i>')]), sFile('root', 'a.c', 'a'));
    const model = root(file('z.c', '#z'), folder('my dir', file(' a b.c ', '#'), file('Ünïcødé 名前', '#u'), file('<b>x', '#<i>')), file('a.c', '#a'));
    expectResult('readTree', readTree, [stored, hash], { tree: model }, 'not sorted; names untouched');
  });
  it('the same name in two folders gives two files', () => {
    const stored = sRoot(sDir('root', 'work', (p) => [sFile(p, 'hello.c', 'w')]), sDir('root', 'lists', (p) => [sFile(p, 'hello.c', 'l')]));
    expectResult('readTree', readTree, [stored, hash], { tree: root(folder('work', file('hello.c', '#w')), folder('lists', file('hello.c', '#l'))) }, 'each keeps its own data');
  });
});

describe('readTree: problems name the path, the expected and the actual value', () => {
  /** readTree gives { problem } (and no tree) with a reason containing `parts`. */
  const problem = (value, parts, why) => {
    const call = `readTree(${show(deepFreeze(value))}, hash)`;
    const actual = readTree(value, hash);
    assert.ok(actual && typeof actual === 'object' && !('tree' in actual), `${call} should be { problem } without a tree because ${why}; got ${show(actual)}`);
    expectReason(call, actual.problem, parts, why);
  };
  it('a value that is not an object', () => {
    for (const value of [null, 42, 'root', undefined, true]) problem(value, ['object', String(value)], `${show(value)} is not a stored tree`);
  });
  it('a root that is not a dir called root with path root', () => {
    problem({ ...sRoot(), type: 'file' }, ['root', 'dir', 'file'], 'root has type file');
    problem({ ...sRoot(), name: 'top' }, ['root', 'top'], 'root is named top');
    problem({ ...sRoot(), path: 'base' }, ['root', 'base'], 'root\'s path is base');
  });
  it('a child that is not an object', () => {
    problem(withRootChild('a.c', null), ['root/a.c', 'null'], 'the child a.c is null');
    problem(withRootChild('a.c', 'int x;'), ['root/a.c', 'int x;'], 'the child a.c is a string');
  });
  it('a folder with data (B18) or without a children object', () => {
    problem({ ...STORED, data: 'typed with no file open' }, ['root', 'data', 'typed with no file open'], 'B18: text typed with no file open is saved as root\'s data');
    problem(withRootChild('work', { ...STORED.children.work, data: 'x;' }), ['root/work', 'data', 'x;'], 'a folder holding data');
    const { children: _, ...noChildren } = STORED.children.empty;
    problem(withRootChild('empty', noChildren), ['root/empty', 'children', 'undefined'], 'a folder without children');
    problem(withRootChild('empty', { ...noChildren, children: null }), ['root/empty', 'children', 'null'], 'children is null');
    problem(withRootChild('empty', { ...noChildren, children: 'none' }), ['root/empty', 'children', 'none'], 'children is a string');
    problem({ ...sRoot(), children: undefined }, ['root', 'children', 'undefined'], 'root without children');
  });
  it('a file with children or data that is not a string', () => {
    problem(withHello({ ...HELLO, children: {} }), ['root/work/hello.c', 'children'], 'a file holding children');
    problem(withHello({ ...HELLO, data: 42 }), ['root/work/hello.c', 'data', '42'], 'data is a number');
    problem(withHello({ ...HELLO, data: null }), ['root/work/hello.c', 'data', 'null'], 'data is null');
    const { data: _, ...noData } = HELLO;
    problem(withHello(noData), ['root/work/hello.c', 'data', 'undefined'], 'a file without data');
  });
  it('a type other than dir or file', () => {
    problem(withHello({ ...HELLO, type: 'folder' }), ['root/work/hello.c', 'folder', 'dir', 'file'], 'type folder');
    const { type: _, ...noType } = HELLO;
    problem(withHello(noType), ['root/work/hello.c', 'type', 'undefined'], 'no type');
  });
  it('a key different from the name', () => {
    problem(withRootChild('a.c', sFile('root', 'b.c')), ['root', 'a.c', 'b.c'], 'stored under a.c, named b.c');
    problem(withHello({ ...HELLO, name: 'Hello.c' }), ['root/work', 'hello.c', 'Hello.c'], 'the name differs in case');
  });
  it('a path that is not the parent path + "/" + name', () => {
    problem(withHello({ ...HELLO, path: 'root/work/other.c' }), ['root/work/hello.c', 'root/work/other.c'], 'path names another file');
    problem(withRootChild('a.c', { ...sFile('root', 'a.c'), path: '/a.c', parentPath: '' }), ['root/a.c', '/a.c'], 'B16: created with nothing selected, path "/a.c"');
    const deep = sDir('root/lists', 'inner', (p) => [{ ...sFile(p, 'x.c'), path: 'lists/inner/x.c' }]);
    problem(withRootChild('lists', { ...STORED.children.lists, children: { inner: deep } }), ['root/lists/inner/x.c', 'lists/inner/x.c'], 'a path without root/, deep down');
  });
  it('a parentPath that is not the parent\'s path', () => {
    const tut = sDir('root', '2521_Tut02', (p) => [{ ...sFile(p, 'linked_list_delete.c', 'x'), parentPath: '2521_Tut02' }]);
    problem(withRootChild('2521_Tut02', tut), ['root/2521_Tut02/linked_list_delete.c', 'root/2521_Tut02'], 'B19: the bundled file has parentPath 2521_Tut02');
    problem(withHello({ ...HELLO, parentPath: 'elsewhere' }), ['root/work/hello.c', 'root/work', 'elsewhere'], 'parentPath names another folder');
    const { parentPath: _, ...noParent } = HELLO;
    problem(withHello(noParent), ['root/work/hello.c', 'root/work', 'undefined'], 'only root may lack parentPath');
  });
  it('a name that is empty or holds "/"', () => {
    problem(withRootChild('', sFile('root', '')), ['root', 'name'], 'an empty name');
    problem(withRootChild('a/b', sFile('root', 'a/b')), ['root/a/b', 'a/b', '/'], 'B17: a name with "/"');
  });
});

describe('treeDifference', () => {
  const differ = (expected, actual, parts, why) => expectProblem('treeDifference', treeDifference, [expected, actual], parts, why);
  it('is null for equal trees, also as separate objects', () => {
    expectResult('treeDifference', treeDifference, [MODEL, structuredClone(MODEL)], null, 'the same tree');
    expectResult('treeDifference', treeDifference, [root(), root()], null, 'two empty roots');
  });
  it('names the first difference: order, name, kind, text, missing, extra', () => {
    differ(root(file('a.c', '1'), file('b.c', '2')), root(file('b.c', '2'), file('a.c', '1')), ['root', 'a.c', 'b.c'], 'order counts: new items come last');
    differ(root(file('a.c', '1')), root(file('A.c', '1')), ['root', 'a.c', 'A.c'], 'another name');
    differ(root(file('a.c', '1')), root(file(' a.c', '1')), ['root', 'a.c'], 'a leading space makes another name');
    differ(root(file('x', '1')), root(folder('x')), ['root', 'x', 'file', 'folder'], 'a file where a folder is');
    differ(MODEL, root(folder('work', file('hello.c', '#changed'), file('counter.c', '#int c;')), MODEL.children[1], MODEL.children[2]), ['root/work/hello.c', '#int main(void) {}', '#changed'], 'another text');
    differ(MODEL, root(MODEL.children[0], folder('lists'), MODEL.children[2]), ['root/lists', 'linked_list.c'], 'a file is missing');
    differ(MODEL, root(...MODEL.children, file('new.c', '#')), ['root', 'new.c'], 'an extra file');
    differ(root(folder('a', folder('b'))), root(folder('a', folder('b', folder('deep')))), ['root/a/b', 'deep'], 'an extra folder deep down');
  });
  it('tells two files of the same name in two folders apart', () => {
    const twins = (w, l) => root(folder('work', file('hello.c', w)), folder('lists', file('hello.c', l)));
    differ(twins('W', 'L'), twins('W', 'X'), ['root/lists/hello.c', 'L', 'X'], 'only the hello.c in lists changed');
  });
});

describe('rowsDifference', () => {
  const r = (path, kind, depth, open = false) => ({ path, name: path.slice(path.lastIndexOf('/') + 1), kind, depth, open });
  const shown = ({ name, kind, depth, open }) => ({ name, kind, depth, open });
  const EXPECTED = [r('root', 'folder', 0), r('root/work', 'folder', 1), r('root/work/hello.c', 'file', 2, true), r('root/lists', 'folder', 1), r('root/lists/hello.c', 'file', 2)];
  const SHOWN = EXPECTED.map(shown);
  const at = (i, change) => SHOWN.map((row, j) => (i === j ? { ...row, ...change } : row));
  const differ = (actual, parts, why) => expectProblem('rowsDifference', rowsDifference, [EXPECTED, actual], parts, why);
  it('is null when every row matches in order', () => {
    expectResult('rowsDifference', rowsDifference, [EXPECTED, SHOWN], null, 'the same rows');
    expectResult('rowsDifference', rowsDifference, [[], []], null, 'no rows');
    const odd = [r('root', 'folder', 0), r('root/ a b.c ', 'file', 1), r('root/Ünïcødé 名前', 'file', 1), r('root/<b>x', 'file', 1)];
    expectResult('rowsDifference', rowsDifference, [odd, odd.map(shown)], null, 'names with spaces, unicode and markup shown exactly');
  });
  it('names the first difference', () => {
    differ(SHOWN.slice(0, 4), ['hello.c'], 'the last row is missing');
    differ([...SHOWN, { name: 'extra.c', kind: 'file', depth: 1, open: false }], ['extra.c'], 'an extra row');
    differ([SHOWN[0], SHOWN[3], SHOWN[4], SHOWN[1], SHOWN[2]], ['work', 'lists'], 'rows out of order');
    differ(at(2, { depth: 1 }), ['hello.c', '2', '1'], 'another depth');
    differ(at(1, { kind: 'file' }), ['work', 'folder', 'file'], 'another kind');
    differ(at(2, { open: false }), ['hello.c'], 'the open file is not highlighted');
    differ(at(4, { open: true }), ['hello.c'], 'the other hello.c is highlighted');
    differ(at(3, { name: 'Lists' }), ['lists', 'Lists'], 'another name');
    differ(at(3, { name: 'lists ' }), ['lists'], 'a trailing space makes another name');
    const markup = [r('root', 'folder', 0), r('root/<b>x', 'file', 1)];
    expectProblem('rowsDifference', rowsDifference, [markup, [shown(markup[0]), { name: 'x', kind: 'file', depth: 1, open: false }]], ['<b>x'], 'markup rendered as HTML: only x shows');
  });
});

describe('dialogProblem', () => {
  const none = { status: 'none' };
  const shownCreate = (what, name, confirmDisabled = name.trim() === '') => ({ status: 'create', what, name, confirmDisabled });
  const shownDelete = { status: 'delete', title: 'Are you sure you want to delete file "hello.c"?' };
  const unknown = { status: 'unknown', title: 'Something else' };
  const closed = { status: 'closed' };
  const create = (what, name) => ({ status: 'create', what, name });
  const deleting = { status: 'delete', what: 'file', path: 'root/work/hello.c' };
  const fine = (expected, shown, why) => expectResult('dialogProblem', dialogProblem, [expected, shown], null, why);
  const wrong = (expected, shown, parts, why) => expectProblem('dialogProblem', dialogProblem, [expected, shown], parts, why);
  it('is null when the dialog shown is the one the model has open', () => {
    fine(closed, none, 'no dialog');
    fine(create('file', ''), shownCreate('file', '', true), 'measured: empty name, Create disabled');
    fine(create('folder', '   '), shownCreate('folder', '   ', true), 'measured: only spaces is blank, Create disabled');
    fine(create('file', ' my file.c '), shownCreate('file', ' my file.c ', false), 'spaces kept, Create enabled');
    fine(create('folder', '<b>x'), shownCreate('folder', '<b>x', false), 'markup typed as text');
    fine(deleting, shownDelete, 'the delete dialog');
  });
  it('requires the exact title for the captured delete target', () => {
    const work = { status: 'delete', what: 'folder', path: 'root/work' };
    const top = { status: 'delete', what: 'folder', path: 'root' };
    const shownWork = { status: 'delete', title: 'Are you sure you want to delete folder "work"?' };
    const shownRoot = { status: 'delete', title: 'Nothing selected to delete' };
    fine(work, shownWork, 'a folder is named by its last path segment');
    fine(top, shownRoot, 'root cannot be deleted');
    fine({ ...work, path: 'root/root' }, { status: 'delete', title: 'Are you sure you want to delete folder "root"?' }, 'a child called root can be deleted');
    wrong(work, shownDelete, ['work', 'hello.c'], 'the dialog names the open file instead of the selected folder');
    wrong(top, shownWork, ['Nothing selected to delete', 'work'], 'root has a distinct title');
    wrong(deleting, { ...shownDelete, title: shownDelete.title.replace('file', 'folder') }, ['file', 'folder'], 'wrong kind, same name');
    wrong(deleting, { ...shownDelete, title: shownDelete.title.slice(0, -1) }, ['hello.c'], 'missing final punctuation');
  });
  it('names what is wrong otherwise', () => {
    for (const shown of [shownCreate('file', ''), shownDelete, unknown]) wrong(closed, shown, [], `no dialog expected, ${shown.status} shown`);
    wrong(closed, unknown, ['Something else'], 'an unknown dialog is named by its title');
    wrong(create('file', 'a.c'), none, ['a.c'], 'the create dialog is gone');
    wrong(create('file', 'a.c'), shownCreate('folder', 'a.c'), ['file', 'folder'], 'Create New Folder instead of Create New File');
    wrong(create('file', 'a.c'), shownCreate('file', 'a.'), ['a.c', 'a.'], 'another name in the field');
    wrong(create('file', 'a.c'), shownCreate('file', 'a.c', true), ['a.c'], 'Create disabled with a name');
    wrong(create('file', ' '), shownCreate('file', ' ', false), [], 'Create enabled with a blank name');
    wrong(create('file', 'a.c'), shownDelete, ['delete'], 'the delete dialog instead');
    wrong(create('folder', 'x'), unknown, ['Something else'], 'an unknown dialog');
    wrong(deleting, none, ['delete'], 'the delete dialog is gone');
    wrong(deleting, shownCreate('file', ''), ['delete', 'create'], 'a create dialog instead');
    wrong(deleting, unknown, ['Something else'], 'an unknown dialog');
  });
});

describe('editorAccessProblem', () => {
  for (const selection of [
    { status: 'folder', folder: 'root' },
    { status: 'folder', folder: 'root/work' },
    { status: 'file', file: 'root/work/hello.c', folder: 'root/work', target: 'file' },
    { status: 'file', file: 'root/work/hello.c', folder: 'root/lists', target: 'folder' },
  ]) {
    it(`B18: editor is writable exactly when a file is open for ${show(selection)}`, () => {
      const readOnly = selection.status === 'folder';
      expectResult('editorAccessProblem', editorAccessProblem, [selection, readOnly], null, 'editor access follows the open file');
      expectProblem('editorAccessProblem', editorAccessProblem, [selection, !readOnly], ['editable', 'read-only'], 'editor access disagrees with the open file');
    });
  }
});

describe('storedProblem', () => {
  const OLD = root(folder('work', file('hello.c', '#old')));
  const NOW = root(folder('work', file('hello.c', '#old'), file('new.c', '#')));
  const OTHER = root(folder('work', file('hello.c', '#other'), file('new.c', '#')));
  const fine = (watch, stored, why) => expectResult('storedProblem', storedProblem, [watch, NOW, stored], null, why);
  const wrong = (watch, stored, parts, why) => expectProblem('storedProblem', storedProblem, [watch, NOW, stored], parts, why);
  it('roomy: the stored tree is the model\'s', () => {
    fine({ status: 'roomy' }, structuredClone(NOW), 'saved on every create, delete and edit');
    wrong({ status: 'roomy' }, OLD, ['new.c'], 'new.c was not stored though there is room');
    wrong({ status: 'roomy' }, OTHER, ['root/work/hello.c'], 'another text stored');
  });
  it('full: the model\'s tree or exactly the last one stored', () => {
    fine({ status: 'full', lastStored: OLD }, OLD, 'measured: while full the stored copy keeps the last state that fitted');
    fine({ status: 'full', lastStored: OLD }, structuredClone(NOW), 'measured: a save no longer than the stored text still fits (a delete while full)');
    fine({ status: 'full', lastStored: NOW }, NOW, 'the last stored tree is the current one');
    wrong({ status: 'full', lastStored: OLD }, OTHER, ['root/work/hello.c'], 'neither the model\'s tree nor the last stored one');
    wrong({ status: 'full', lastStored: OLD }, root(), ['work'], 'everything lost');
  });
});

describe('saveWarningProblem', () => {
  it('is null when the alert matches whether the last save failed', () => {
    expectResult('saveWarningProblem', saveWarningProblem, [false, false], null, 'save succeeded and warning is hidden');
    expectResult('saveWarningProblem', saveWarningProblem, [true, true], null, 'save failed and warning is shown');
  });
  it('names the mismatch otherwise', () => {
    expectProblem('saveWarningProblem', saveWarningProblem, [true, false], ['missing'], 'save failed but no warning is shown');
    expectProblem('saveWarningProblem', saveWarningProblem, [false, true], ['shown'], 'save succeeded but warning is still shown');
  });
});
