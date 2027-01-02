// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { LocalStorageFS } from '@/visualiser-debugger/Component/FileTree/FS/LocalStorageFS';
import { seedStorage, storedItems } from '@/visualiser-debugger/Component/FileTree/FS/testTrees';
import useConsolePathStore from './consolePathStore';
import { useGlobalStore } from './globalStateStore';
import { useUserFsStateStore } from './userFsStateStore';

const consoleAtLoad = useConsolePathStore.getState();
const fsAtLoad = useUserFsStateStore.getState();
const globalAtLoad = useGlobalStore.getState();

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  useConsolePathStore.setState(consoleAtLoad, true);
  useUserFsStateStore.setState(fsAtLoad, true);
  useGlobalStore.setState(globalAtLoad, true);
});

const TREE = { 'a.c': 'A', work: { 'main.c': 'M', sub: {} } };
const ALL = ['root/a.c', 'root/work/', 'root/work/main.c', 'root/work/sub/'];
const without = (...gone: string[]) => ALL.filter((item) => !gone.includes(item));
const list = (items: string[]) => items.join(', ');

type Selection = { currFocusFilePath: string; currFocusDirPath: string };

/** Loads TREE, selects `selected` (nothing by default) and starts the console in `cwd`. */
const startIn = (cwd: string, selected?: Selection) => {
  seedStorage(TREE);
  useUserFsStateStore.setState(
    { ...fsAtLoad, ...selected, fileSystem: new LocalStorageFS() },
    true
  );
  useGlobalStore.getState().resetConsoleChunks();
  useConsolePathStore.getState().updatePrefixPath(cwd);
};
const shell = () => useConsolePathStore.getState();
const printed = () => useGlobalStore.getState().consoleChunks.join('');
const stored = () => list(storedItems());
const selection = ({ currFocusFilePath, currFocusDirPath }: Selection) =>
  `file ${JSON.stringify(currFocusFilePath)}, folder ${JSON.stringify(currFocusDirPath)}`;

describe('rm PATH deletes only the file at exactly that path', () => {
  test.each([
    { cwd: 'root/work', path: 'main.c', out: '', items: without('root/work/main.c') },
    { cwd: 'root', path: 'work/main.c', out: '', items: without('root/work/main.c') },
    { cwd: 'root/work', path: 'sub', out: 'rm: sub: is not a file\n', items: ALL },
    { cwd: 'root/work', path: 'gone.c', out: 'rm: gone.c: No such file exists\n', items: ALL },
    { cwd: 'root', path: 'nope/a.c', out: 'rm: nope/a.c: No such file exists\n', items: ALL },
    { cwd: 'root/work', path: 'main.c/x', out: 'rm: main.c/x: No such file exists\n', items: ALL },
    { cwd: 'root/work', path: '../a.c', out: 'rm: ../a.c: No such file exists\n', items: ALL },
    { cwd: 'root', path: 'constructor', out: 'rm: constructor: No such file exists\n', items: ALL },
  ])('in $cwd: rm $path', ({ cwd, path, out, items }) => {
    startIn(cwd);
    shell().removeFile(path);
    expect(printed(), `in ${cwd}, rm ${path}: printed`).toBe(out);
    expect(stored(), `in ${cwd}, rm ${path}: stored items`).toBe(list(items));
  });
});

describe('rm and the selection', () => {
  test('rm of the open file selects nothing (no file, folder root)', () => {
    startIn('root/work', { currFocusFilePath: 'root/work/main.c', currFocusDirPath: 'root/work' });
    shell().removeFile('main.c');
    expect(
      selection(useUserFsStateStore.getState()),
      'root/work/main.c open, in root/work: rm main.c: selection'
    ).toBe('file "", folder "root"');
  });

  test('rm of another file leaves the selection alone', () => {
    const open = { currFocusFilePath: 'root/a.c', currFocusDirPath: 'root' };
    startIn('root/work', open);
    shell().removeFile('main.c');
    expect(
      selection(useUserFsStateStore.getState()),
      'root/a.c open, in root/work: rm main.c: selection'
    ).toBe(selection(open));
  });
});

describe('when the working folder was deleted', () => {
  const startInDeletedWork = () => {
    startIn('root/work');
    const { fileSystem } = useUserFsStateStore.getState();
    const work = fileSystem.getDirFromPath('root/work');
    if (!work) throw new Error('test setup: root/work not found');
    fileSystem.deleteFile(work);
  };

  test.each([
    { command: 'ls', run: () => shell().listFiles(), out: 'ls: .: No such file or directory\n' },
    {
      command: 'touch x.c',
      run: () => shell().createNewFile('x.c'),
      out: 'touch: x.c: No such file or directory\n',
    },
    {
      command: 'touch x.c y.c',
      run: () => shell().createNewFile('x.c y.c'),
      out: 'touch: x.c: No such file or directory\ntouch: y.c: No such file or directory\n',
    },
    {
      command: 'mkdir d',
      run: () => shell().createNewDir('d'),
      out: 'mkdir: d: No such file or directory\n',
    },
    {
      command: 'mkdir a b (B27: one message per name)',
      run: () => shell().createNewDir('a b'),
      out: 'mkdir: a: No such file or directory\nmkdir: b: No such file or directory\n',
    },
    {
      command: 'mkdir __proto__ d (B27: the reserved name is refused first)',
      run: () => shell().createNewDir('__proto__ d'),
      out: 'mkdir: cannot create directory __proto__\nmkdir: d: No such file or directory\n',
    },
  ])('$command prints an error and stores nothing', ({ command, run, out }) => {
    startInDeletedWork();
    run();
    const where = `in root/work, root/work deleted, ${command}`;
    expect(printed(), `${where}: printed`).toBe(out);
    expect(stored(), `${where}: stored items`).toBe('root/a.c');
  });

  test.each([
    { command: 'cd ..', run: () => shell().changeDir('..'), out: '', prompt: 'structs.sh/root % ' },
    {
      command: 'cd root',
      run: () => shell().changeDir('root'),
      out: '',
      prompt: 'structs.sh/root % ',
    },
    {
      command: 'pwd',
      run: () => shell().printWorkingDir(),
      out: '/root/work\n',
      prompt: 'structs.sh/root/work % ',
    },
  ])('unchanged: $command', ({ command, run, out, prompt }) => {
    startInDeletedWork();
    run();
    const where = `in root/work, root/work deleted, ${command}`;
    expect(printed(), `${where}: printed`).toBe(out);
    expect(shell().prefix, `${where}: prompt`).toBe(prompt);
  });
});

describe.each([
  { state: 'deleted', replaced: false, items: ['root/a.c'] },
  {
    state: 'deleted and replaced by a file called work',
    replaced: true,
    items: ['root/a.c', 'root/work'],
  },
])('when root/work was $state', ({ state, replaced, items }) => {
  const startWithoutWork = (cwd: string) => {
    startIn(cwd);
    const { fileSystem } = useUserFsStateStore.getState();
    const work = fileSystem.getDirFromPath('root/work');
    if (!work) throw new Error('test setup: root/work not found');
    fileSystem.deleteFile(work);
    if (!replaced) return;
    const file = { name: 'work', path: 'root/work', data: 'W', parentPath: 'root' };
    if (!fileSystem.addFile({ ...file, type: 'file' })) {
      throw new Error('test setup: could not put a file called work in root');
    }
  };

  test.each([
    { cwd: 'root/work', path: '/' },
    { cwd: 'root/work', path: '///' },
    { cwd: 'root/work/sub', path: '/' },
  ])('in $cwd: rm $path names the root folder and deletes nothing', ({ cwd, path }) => {
    startWithoutWork(cwd);
    shell().removeFile(path);
    const where = `in ${cwd}, root/work ${state}, rm ${path}`;
    expect(printed(), `${where}: printed`).toBe(`rm: ${path}: is not a file\n`);
    expect(stored(), `${where}: stored items`).toBe(list(items));
  });

  test.each(['..', '../'])('in root/work/sub: cd %s goes up one folder at a time', (path) => {
    startWithoutWork('root/work/sub');
    const where = `in root/work/sub, root/work ${state}`;
    shell().changeDir(path);
    expect(shell().prefix, `${where}, cd ${path}: prompt`).toBe('structs.sh/root/work % ');
    expect(printed(), `${where}, cd ${path}: printed`).toBe('');
    shell().changeDir(path);
    expect(shell().prefix, `${where}, cd ${path} twice: prompt`).toBe('structs.sh/root % ');
    expect(printed(), `${where}, cd ${path} twice: printed`).toBe('');
  });

  test.each(['root/work', 'root/work/sub'])('in %s: ls says it is gone', (cwd) => {
    startWithoutWork(cwd);
    shell().listFiles('');
    expect(printed(), `in ${cwd}, root/work ${state}, plain ls: printed`).toBe(
      'ls: .: No such file or directory\n'
    );
  });
});

describe('mkdir and touch in an existing folder', () => {
  test('mkdir a/b prints its message and creates nothing', () => {
    startIn('root');
    shell().createNewDir('a/b');
    expect(printed(), 'in root, mkdir a/b: printed').toBe('mkdir: cannot create directory a/b\n');
    expect(stored(), 'in root, mkdir a/b: stored items').toBe(list(ALL));
  });

  test.each([
    { command: 'mkdir d', run: () => shell().createNewDir('d'), items: [...ALL, 'root/d/'] },
    { command: 'touch b.c', run: () => shell().createNewFile('b.c'), items: [...ALL, 'root/b.c'] },
    { command: 'touch a.c (exists)', run: () => shell().createNewFile('a.c'), items: ALL },
    {
      command: 'touch b.c   c.c',
      run: () => shell().createNewFile('b.c   c.c'),
      items: [...ALL, 'root/b.c', 'root/c.c'],
    },
  ])('in root, $command', ({ command, run, items }) => {
    startIn('root');
    run();
    expect(printed(), `in root, ${command}: printed`).toBe('');
    expect(stored(), `in root, ${command}: stored items`).toBe(list(items));
  });
});

describe('B21: . and .. are never the name of a new file or folder', () => {
  test.each(['.', '..'])('mkdir %s prints its message and creates nothing', (name) => {
    startIn('root');
    shell().createNewDir(name);
    expect(printed(), `in root, mkdir ${name}: printed`).toBe(
      `mkdir: cannot create directory ${name}\n`
    );
    expect(stored(), `in root, mkdir ${name}: stored items`).toBe(list(ALL));
  });

  test('touch refuses each . and .. and creates the names beside them', () => {
    startIn('root');
    shell().createNewFile('a.b . .hidden .. ... .');
    const refused = (name: string) => `Unable to create file: '${name}' is not allowed.\n`;
    expect(printed(), 'in root, touch a.b . .hidden .. ... .: printed').toBe(
      refused('.') + refused('..') + refused('.')
    );
    expect(stored(), 'in root, touch a.b . .hidden .. ... .: stored items').toBe(
      list([...ALL, 'root/a.b', 'root/.hidden', 'root/...'])
    );
  });
});

describe('cd', () => {
  test.each([
    { path: 'nope', out: 'cd: nope: No such file or directory\n', prompt: 'structs.sh/root % ' },
    {
      path: 'nope/a.c',
      out: 'cd: nope/a.c: No such file or directory\n',
      prompt: 'structs.sh/root % ',
    },
    {
      path: 'work/nope',
      out: 'cd: work/nope: No such file or directory\n',
      prompt: 'structs.sh/root % ',
    },
    { path: 'a.c', out: 'cd: a.c: Not a directory\n', prompt: 'structs.sh/root % ' },
    { path: 'work', out: '', prompt: 'structs.sh/root/work % ' },
  ])('in root: cd $path', ({ path, out, prompt }) => {
    startIn('root');
    shell().changeDir(path);
    expect(printed(), `in root, cd ${path}: printed`).toBe(out);
    expect(shell().prefix, `in root, cd ${path}: prompt`).toBe(prompt);
  });
});

describe('no argument', () => {
  test.each([
    { command: 'mkdir', run: () => shell().createNewDir(''), out: 'mkdir: missing operand\n' },
    { command: 'touch', run: () => shell().createNewFile(''), out: 'touch: missing operand\n' },
    { command: 'rm', run: () => shell().removeFile(''), out: 'rm: missing operand\n' },
    { command: 'ls', run: () => shell().listFiles(''), out: 'main.c sub\n' },
  ])('$command prints its line and changes nothing', ({ command, run, out }) => {
    startIn('root/work');
    run();
    expect(printed(), `in root/work, ${command} with no argument: printed`).toBe(out);
    expect(stored(), `in root/work, ${command} with no argument: stored items`).toBe(list(ALL));
    expect(shell().prefix, `in root/work, ${command} with no argument: prompt`).toBe(
      'structs.sh/root/work % '
    );
  });

  test('cd goes to root and prints nothing', () => {
    startIn('root/work/sub');
    shell().changeDir('');
    expect(shell().prefix, 'in root/work/sub, cd with no argument: prompt').toBe(
      'structs.sh/root % '
    );
    expect(printed(), 'in root/work/sub, cd with no argument: printed').toBe('');
  });
});

describe('cd drops the empty parts of a path', () => {
  test.each([
    { cwd: 'root', path: 'work/', to: 'root/work' },
    { cwd: 'root', path: '//work', to: 'root/work' },
    { cwd: 'root', path: '/work/', to: 'root/work' },
    { cwd: 'root', path: 'work//sub', to: 'root/work/sub' },
    { cwd: 'root/work', path: 'sub/', to: 'root/work/sub' },
    { cwd: 'root/work', path: '/', to: 'root' },
    { cwd: 'root/work', path: '//', to: 'root' },
    { cwd: 'root/work', path: '/root', to: 'root' },
    { cwd: 'root/work', path: 'root/', to: 'root' },
    { cwd: 'root/work/sub', path: '../', to: 'root/work' },
    { cwd: 'root', path: '../', to: 'root' },
  ])('in $cwd: cd $path goes to $to', ({ cwd, path, to }) => {
    startIn(cwd);
    shell().changeDir(path);
    expect(shell().prefix, `in ${cwd}, cd ${path}: prompt`).toBe(`structs.sh/${to} % `);
    expect(printed(), `in ${cwd}, cd ${path}: printed`).toBe('');
    shell().printWorkingDir();
    expect(printed(), `in ${cwd}, cd ${path}, then pwd: printed`).toBe(`/${to}\n`);
  });

  test.each([
    { cwd: 'root', path: 'nope/', why: 'No such file or directory' },
    { cwd: 'root', path: '//work//nope', why: 'No such file or directory' },
    { cwd: 'root', path: 'a.c/', why: 'Not a directory' },
    { cwd: 'root', path: 'work/..', why: 'No such file or directory' },
    { cwd: 'root/work', path: '../work', why: 'No such file or directory' },
    { cwd: 'root/work', path: 'root/work', why: 'No such file or directory' },
  ])('in $cwd: cd $path stays and quotes the path as typed', ({ cwd, path, why }) => {
    startIn(cwd);
    shell().changeDir(path);
    expect(printed(), `in ${cwd}, cd ${path}: printed`).toBe(`cd: ${path}: ${why}\n`);
    expect(shell().prefix, `in ${cwd}, cd ${path}: prompt`).toBe(`structs.sh/${cwd} % `);
  });

  test('items made after cd work/ have clean paths, and cd .. goes back to root', () => {
    startIn('root');
    shell().changeDir('work/');
    shell().createNewFile('new.c');
    shell().createNewDir('d');
    const { fileSystem } = useUserFsStateStore.getState();
    [
      { name: 'new.c', item: fileSystem.getFileFromPath('root/work/new.c') },
      { name: 'd', item: fileSystem.getDirFromPath('root/work/d') },
    ].forEach(({ name, item }) => {
      expect(
        item && `path ${item.path}, parentPath ${item.parentPath}`,
        `in root, cd work/, then ${name} made there: its path fields`
      ).toBe(`path root/work/${name}, parentPath root/work`);
    });
    shell().changeDir('..');
    expect(shell().prefix, 'in root, cd work/, then cd ..: prompt').toBe('structs.sh/root % ');
  });
});

describe('rm drops the empty parts of a path', () => {
  const GONE = without('root/work/main.c');
  test.each([
    { cwd: 'root', path: 'work//main.c', out: '', items: GONE },
    { cwd: 'root', path: '//work/main.c', out: '', items: GONE },
    { cwd: 'root/work', path: '/main.c', out: '', items: GONE },
    { cwd: 'root/work', path: 'main.c/', out: '', items: GONE },
    { cwd: 'root', path: '/', out: 'rm: /: is not a file\n', items: ALL },
    { cwd: 'root/work', path: '/', out: 'rm: /: is not a file\n', items: ALL },
    { cwd: 'root', path: '///', out: 'rm: ///: is not a file\n', items: ALL },
    { cwd: 'root', path: 'work//sub/', out: 'rm: work//sub/: is not a file\n', items: ALL },
    { cwd: 'root', path: '//gone.c', out: 'rm: //gone.c: No such file exists\n', items: ALL },
  ])('in $cwd: rm $path', ({ cwd, path, out, items }) => {
    startIn(cwd);
    shell().removeFile(path);
    expect(printed(), `in ${cwd}, rm ${path}: printed`).toBe(out);
    expect(stored(), `in ${cwd}, rm ${path}: stored items`).toBe(list(items));
  });

  test('of the open file selects nothing', () => {
    startIn('root', { currFocusFilePath: 'root/work/main.c', currFocusDirPath: 'root/work' });
    shell().removeFile('work//main.c');
    expect(
      selection(useUserFsStateStore.getState()),
      'root/work/main.c open, in root: rm work//main.c: selection'
    ).toBe('file "", folder "root"');
  });
});

describe('ls PATH', () => {
  test.each([
    { cwd: 'root', path: 'work', out: 'main.c sub\n' },
    { cwd: 'root', path: 'work/', out: 'main.c sub\n' },
    { cwd: 'root', path: '//work', out: 'main.c sub\n' },
    { cwd: 'root', path: 'work//sub', out: '\n' },
    { cwd: 'root/work', path: '/', out: 'a.c work\n' },
    { cwd: 'root/work', path: 'root', out: 'a.c work\n' },
    { cwd: 'root/work', path: '..', out: 'a.c work\n' },
    { cwd: 'root', path: '..', out: 'a.c work\n' },
    { cwd: 'root/work/sub', path: '../', out: 'main.c sub\n' },
    { cwd: 'root', path: 'a.c', out: 'a.c\n' },
    { cwd: 'root', path: 'work//main.c', out: 'work//main.c\n' },
    { cwd: 'root', path: 'nope', out: 'ls: nope: No such file or directory\n' },
    { cwd: 'root', path: 'sub', out: 'ls: sub: No such file or directory\n' },
    { cwd: 'root', path: 'nope//', out: 'ls: nope//: No such file or directory\n' },
    { cwd: 'root', path: 'a.c/x', out: 'ls: a.c/x: No such file or directory\n' },
    { cwd: 'root/work', path: 'sub/..', out: 'ls: sub/..: No such file or directory\n' },
  ])('in $cwd: ls $path', ({ cwd, path, out }) => {
    startIn(cwd);
    shell().listFiles(path);
    expect(printed(), `in ${cwd}, ls ${path}: printed`).toBe(out);
    expect(shell().prefix, `in ${cwd}, ls ${path}: prompt (ls never moves)`).toBe(
      `structs.sh/${cwd} % `
    );
  });
});

test.each([
  { name: 'work', what: 'a folder' },
  { name: 'a.c', what: 'a file' },
])('mkdir $name, taken by $what, says "File exists" and changes nothing', ({ name, what }) => {
  startIn('root');
  shell().createNewDir(name);
  expect(printed(), `in root, mkdir ${name} (taken by ${what}): printed (B27)`).toBe(
    `mkdir: ${name}: File exists\n`
  );
  expect(stored(), `in root, mkdir ${name} (taken by ${what}): stored items`).toBe(list(ALL));
});

describe('B27: mkdir splits its argument at whitespace, as touch does', () => {
  const EXISTS = (name: string) => `mkdir: ${name}: File exists\n`;
  const CANNOT = (name: string) => `mkdir: cannot create directory ${name}\n`;
  test.each([
    { arg: 'a b', out: '', made: ['root/a/', 'root/b/'] },
    { arg: '  b   c  ', out: '', made: ['root/b/', 'root/c/'] },
    { arg: 'a a', out: EXISTS('a'), made: ['root/a/'] },
    { arg: 'work notes', out: EXISTS('work'), made: ['root/notes/'] },
    { arg: 'a.c', out: EXISTS('a.c'), made: [] },
    { arg: 'a/b notes', out: CANNOT('a/b'), made: ['root/notes/'] },
    {
      arg: '. .. __proto__ notes',
      out: CANNOT('.') + CANNOT('..') + CANNOT('__proto__'),
      made: ['root/notes/'],
    },
  ])('in root, mkdir "$arg"', ({ arg, out, made }) => {
    startIn('root');
    shell().createNewDir(arg);
    const where = `in root (a.c, work/main.c, work/sub), mkdir ${JSON.stringify(arg)}`;
    expect(printed(), `${where}: printed, one message per refused or taken name`).toBe(out);
    expect(stored(), `${where}: stored items, one folder per new name`).toBe(
      list([...ALL, ...made])
    );
  });

  test.each(['', '   '])('mkdir %j says "missing operand" and creates nothing', (arg) => {
    startIn('root');
    shell().createNewDir(arg);
    const where = `in root, mkdir ${JSON.stringify(arg)}`;
    expect(printed(), `${where}: printed`).toBe('mkdir: missing operand\n');
    expect(stored(), `${where}: stored items`).toBe(list(ALL));
  });
});

test('B27: touch of only whitespace says "missing operand" and creates nothing', () => {
  startIn('root');
  shell().createNewFile('   ');
  expect(printed(), 'in root, touch "   ": printed').toBe('touch: missing operand\n');
  expect(stored(), 'in root, touch "   ": stored items').toBe(list(ALL));
});
