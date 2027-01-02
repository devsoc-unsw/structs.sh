// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { IFileDirNode, IFileFileNode } from './IFileSystem';
import { LocalStorageFS } from './LocalStorageFS';
import { itemsIn, locate, seedStorage, seedStoredRoot, storedItems, storedTree } from './testTrees';

beforeEach(() => {
  localStorage.clear();
});

/** Items whose `path` or `parentPath` does not match where they sit in the tree. */
const misplacedPathFieldList = (dir: IFileDirNode, at = 'root'): string[] =>
  Object.entries(dir.children).flatMap(([key, child]) => {
    const where = `${at}/${key}`;
    const wrong =
      child.path === where && child.parentPath === at
        ? []
        : [
            `${where} has path ${JSON.stringify(child.path)}, parentPath ${JSON.stringify(child.parentPath)}`,
          ];
    return child.type === 'dir' ? [...wrong, ...misplacedPathFieldList(child, where)] : wrong;
  });

/** `''` when every item's fields match its place, otherwise one line per wrong item. */
const misplacedPathFields = (dir: IFileDirNode) => misplacedPathFieldList(dir).join('\n');

const fileTexts = (dir: IFileDirNode, at = 'root'): Record<string, string> =>
  Object.entries(dir.children).reduce<Record<string, string>>((texts, [key, child]) => {
    const where = `${at}/${key}`;
    return child.type === 'dir'
      ? { ...texts, ...fileTexts(child, where) }
      : { ...texts, [where]: child.data };
  }, {});

const freshBrowserFS = async () => {
  vi.resetModules();
  localStorage.clear();
  const { LocalStorageFS: FreshLocalStorageFS } = await import('./LocalStorageFS');
  return new FreshLocalStorageFS();
};

describe('getFileFromPath / getDirFromPath find the item at exactly the path, or nothing', () => {
  const trees = {
    plain: { 'a.c': 'A', work: { 'main.c': 'M', sub: { '..': 'a file really called ..' } } },
    'with folder root/root': { 'a.c': 'A', root: { 'inner.c': 'I' } },
  };
  type TreeName = keyof typeof trees;

  test.each<{ path: string; expected: string; kind: 'file' | 'dir'; tree?: TreeName }>([
    { path: '', expected: 'root', kind: 'dir' },
    { path: 'root', expected: 'root', kind: 'dir' },
    { path: '/', expected: 'root', kind: 'dir' },
    { path: 'root/', expected: 'root', kind: 'dir' },
    { path: 'root/a.c', expected: 'root/a.c', kind: 'file' },
    { path: 'a.c', expected: 'root/a.c', kind: 'file' },
    { path: 'root//work///main.c/', expected: 'root/work/main.c', kind: 'file' },
    { path: 'work/sub/', expected: 'root/work/sub', kind: 'dir' },
    { path: 'root/work/sub/..', expected: 'root/work/sub/..', kind: 'file' },
    { path: 'root', expected: 'root', kind: 'dir', tree: 'with folder root/root' },
    { path: 'root/root', expected: 'root/root', kind: 'dir', tree: 'with folder root/root' },
    {
      path: 'root/root/inner.c',
      expected: 'root/root/inner.c',
      kind: 'file',
      tree: 'with folder root/root',
    },
    { path: 'root/a.c', expected: 'root/a.c', kind: 'file', tree: 'with folder root/root' },
  ])('$path is the $kind at $expected ($tree tree)', ({ path, expected, kind, tree = 'plain' }) => {
    seedStorage(trees[tree]);
    const fs = new LocalStorageFS();
    const root = fs.getRootDirectory();
    const asFile = `getFileFromPath(${JSON.stringify(path)}), ${tree} tree`;
    const asDir = `getDirFromPath(${JSON.stringify(path)}), ${tree} tree`;
    const found = {
      file: locate(root, fs.getFileFromPath(path)),
      dir: locate(root, fs.getDirFromPath(path)),
    };
    const [own, other] = kind === 'file' ? [asFile, asDir] : [asDir, asFile];
    const otherKind = kind === 'file' ? 'dir' : 'file';
    expect(found[kind], `${own}: expected the ${kind} at ${expected}`).toBe(expected);
    expect(
      [expected, 'nothing'],
      `${other}: expected the ${kind} at ${expected} or nothing, got ${found[otherKind]}`
    ).toContain(found[otherKind]);
  });

  test.each<{ path: string; why: string; tree?: TreeName }>([
    { path: 'root/missing.c', why: 'a missing item' },
    { path: 'root/nope/a.c', why: 'below a missing folder (a.c is in root)' },
    { path: 'root/nope/work', why: 'below a missing folder (work is in root)' },
    { path: 'root/a.c/x', why: 'below a file' },
    { path: 'root/work/.', why: '. is not resolved' },
    { path: 'root/work/..', why: '.. is not resolved' },
    { path: 'root/work/../a.c', why: '.. is not resolved (a.c is in root)' },
    { path: 'root/constructor', why: 'a name every object has' },
    { path: 'toString', why: 'a name every object has' },
    { path: 'root/work/hasOwnProperty', why: 'a name every object has' },
    { path: 'root/inner.c', why: 'inner.c is only in root/root', tree: 'with folder root/root' },
  ])('$path is nothing: $why', ({ path, why, tree = 'plain' }) => {
    seedStorage(trees[tree]);
    const fs = new LocalStorageFS();
    const root = fs.getRootDirectory();
    expect(
      locate(root, fs.getFileFromPath(path)),
      `getFileFromPath(${JSON.stringify(path)}), ${tree} tree, ${why}: expected nothing`
    ).toBe('nothing');
    expect(
      locate(root, fs.getDirFromPath(path)),
      `getDirFromPath(${JSON.stringify(path)}), ${tree} tree, ${why}: expected nothing`
    ).toBe('nothing');
  });
});

describe('addFile, addDir and deleteFile', () => {
  const tree = { 'a.c': 'A', work: { 'main.c': 'M' } };
  const before = ['root/a.c', 'root/work/', 'root/work/main.c'];
  const file = (name: string, parentPath: string): IFileFileNode => ({
    name,
    path: `${parentPath}/${name}`,
    type: 'file',
    data: '',
    parentPath,
  });
  const dir = (name: string, parentPath: string): IFileDirNode => ({
    name,
    path: `${parentPath}/${name}`,
    type: 'dir',
    children: {},
    parentPath,
  });

  describe.each(['addFile', 'addDir'])('%s with dot names', (method) => {
    test.each([
      { name: '.', allowed: false },
      { name: '..', allowed: false },
      { name: '.hidden', allowed: true },
      { name: '..c', allowed: true },
      { name: '...', allowed: true },
    ])('allows "$name": $allowed', ({ name, allowed }) => {
      seedStorage(tree);
      const fs = new LocalStorageFS();
      const expected = storedTree();
      if (allowed) {
        expected.children[name] = method === 'addFile' ? file(name, 'root') : dir(name, 'root');
      }

      const result =
        method === 'addFile' ? fs.addFile(file(name, 'root')) : fs.addDir(dir(name, 'root'));
      const call = `${method}("${name}") in root`;
      expect(result, `${call}: return value`).toBe(allowed);
      expect(fs.getRootDirectory(), `${call}: in-memory tree`).toEqual(expected);
      expect(storedTree(), `${call}: saved tree`).toEqual(expected);
    });
  });

  test.each([
    {
      call: "addFile x.c with parentPath 'root/nope'",
      run: (fs: LocalStorageFS) => fs.addFile(file('x.c', 'root/nope')),
      returns: false,
      items: before,
    },
    {
      call: "addDir d with parentPath 'root/nope'",
      run: (fs: LocalStorageFS) => fs.addDir(dir('d', 'root/nope')),
      returns: false,
      items: before,
    },
    {
      call: "deleteFile a.c with parentPath 'root/nope'",
      run: (fs: LocalStorageFS) => fs.deleteFile(file('a.c', 'root/nope')),
      returns: undefined,
      items: before,
    },
    {
      call: "addFile x.c with parentPath 'root/work' (unchanged)",
      run: (fs: LocalStorageFS) => fs.addFile(file('x.c', 'root/work')),
      returns: true,
      items: [...before, 'root/work/x.c'],
    },
    {
      call: "addDir d with parentPath 'root' (unchanged)",
      run: (fs: LocalStorageFS) => fs.addDir(dir('d', 'root')),
      returns: true,
      items: [...before, 'root/d/'],
    },
    {
      call: "deleteFile main.c with parentPath 'root/work' (unchanged)",
      run: (fs: LocalStorageFS) => fs.deleteFile(file('main.c', 'root/work')),
      returns: undefined,
      items: ['root/a.c', 'root/work/'],
    },
  ])('$call', ({ call, run, returns, items }) => {
    seedStorage(tree);
    const fs = new LocalStorageFS();
    expect(run(fs), `${call}: return value`).toBe(returns);
    expect(
      storedItems().sort().join(', '),
      `${call}: items stored in localStorage fileSystem`
    ).toBe([...items].sort().join(', '));
  });
});

describe('loading a stored tree sets every path and parentPath from where the item is', () => {
  // Paths as older versions stored them.
  const olderTree = (): IFileDirNode => ({
    name: 'root',
    path: 'root',
    type: 'dir',
    parentPath: undefined,
    children: {
      'main.c': {
        name: 'main.c',
        path: 'root/work/main.c',
        type: 'file',
        data: 'M',
        parentPath: 'root',
      },
      'a.c': { name: 'a.c', path: '/a.c', type: 'file', data: 'A', parentPath: '' },
      work: {
        name: 'work',
        path: 'work',
        type: 'dir',
        parentPath: '',
        children: {
          'w.c': { name: 'w.c', path: '/work/w.c', type: 'file', data: 'W', parentPath: 'work' },
        },
      },
      '2521_Tut02': {
        name: '2521_Tut02',
        path: 'root/2521_Tut02',
        type: 'dir',
        parentPath: 'root',
        children: {
          'linked_list_delete.c': {
            name: 'linked_list_delete.c',
            path: 'root/2521_Tut02/linked_list_delete.c',
            type: 'file',
            data: 'L',
            parentPath: '2521_Tut02',
          },
        },
      },
    },
  });

  test('a tree saved by an older version: fields fixed; names, structure and data kept', () => {
    seedStoredRoot(olderTree());
    const root = new LocalStorageFS().getRootDirectory();
    const where = 'loaded a stored tree with wrong path/parentPath fields';
    expect(misplacedPathFields(root), `${where}: items with fields not matching their place`).toBe(
      ''
    );
    expect(
      { path: root.path, parentPath: root.parentPath },
      `${where}: the root folder's fields`
    ).toEqual({ path: 'root', parentPath: undefined });
    expect(itemsIn(root), `${where}: items`).toEqual(itemsIn(olderTree()));
    expect(fileTexts(root), `${where}: file data`).toEqual(fileTexts(olderTree()));
  });

  test.each([
    'root/main.c',
    'root/a.c',
    'root/work/w.c',
    'root/2521_Tut02/linked_list_delete.c',
    'root/work',
  ])('a tree saved by an older version: %s can be opened and deleted', (path) => {
    seedStoredRoot(olderTree());
    const fs = new LocalStorageFS();
    const item = fs.getFileFromPath(path) ?? fs.getDirFromPath(path);
    const where = `loaded a tree with wrong path fields, opened ${path}`;
    expect(locate(fs.getRootDirectory(), item), `${where}: found`).toBe(path);
    if (!item) return;
    fs.deleteFile(item);
    expect(storedItems(), `${where}, then deleted it: items stored in localStorage`).not.toContain(
      item.type === 'dir' ? `${path}/` : path
    );
  });

  // Older versions let people make these names, but no path can reach them: `src/a.c` means a.c in src, and an
  // item with no name means its folder.
  test('names no path can reach are changed to free ones, and each item stays its own', () => {
    seedStorage({
      src: { 'a.c': 'nested', '': 'no name' },
      'src/a.c': 'slash',
      'x/y': { 'z.c': 'Z' },
      x_y: 'taken',
      '//proto//': 'P',
    });
    const fs = new LocalStorageFS();
    const where = 'loaded root{src{a.c, ""}, "src/a.c", "x/y"{z.c}, x_y, "//proto//"}';
    const texts = {
      'root/src/a.c': 'nested',
      'root/src/unnamed': 'no name',
      'root/src_a.c': 'slash',
      'root/_x_y/z.c': 'Z',
      'root/x_y': 'taken',
      'root/___proto__': 'P', // `__proto__` would set the object's prototype, not add a file
    };
    Object.entries(texts).forEach(([path, text]) => {
      expect(fs.getFileFromPath(path)?.data, `${where}: text of ${path}`).toBe(text);
    });
    expect(
      misplacedPathFields(fs.getRootDirectory()),
      `${where}: items with fields not matching their place`
    ).toBe('');

    ['root/src_a.c', 'root/src/unnamed'].forEach((path) => {
      const file = fs.getFileFromPath(path);
      if (file) fs.deleteFile(file);
    });
    expect(
      storedItems().sort().join(', '),
      `${where}, deleted src_a.c and src/unnamed: items stored`
    ).toBe('root/___proto__, root/_x_y/, root/_x_y/z.c, root/src/, root/src/a.c, root/x_y');
  });

  test('a fresh browser: every bundled item has fields matching its place', async () => {
    const root = (await freshBrowserFS()).getRootDirectory();
    expect(
      misplacedPathFields(root),
      'fresh browser (no stored tree): bundled items with fields not matching their place'
    ).toBe('');
    expect(storedTree().name, 'fresh browser: the bundled tree is stored').toBe('root');
  });

  test('a fresh browser: the bundled linked_list_delete.c can be opened and deleted', async () => {
    const fs = await freshBrowserFS();
    const path = 'root/2521_Tut02/linked_list_delete.c';
    const file = fs.getFileFromPath(path);
    expect(locate(fs.getRootDirectory(), file), `fresh browser, opened ${path}: found`).toBe(path);
    if (!file) return;
    fs.deleteFile(file);
    expect(storedItems(), `fresh browser, deleted ${path}: items stored`).not.toContain(path);
  });
});
