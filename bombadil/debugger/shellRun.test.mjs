// shellRun.ts: what a line entered at the console's prompt does to the file
// tree, the working folder (cwd) and the console (2c.2). The measured facts hold
// except where a bug makes the page wrong; there these tests say what is right:
// B22 (rm, ls PATH and cd find exactly the path named), B23 (verbs are whole
// words; whitespace around arguments is ignored), B24 (mkdir a/b creates
// nothing), B26 (cd drops empty path parts), B14 (a working folder deleted in
// the pane: only pwd, clear, cd .. and cd root do anything). `output` is exactly
// what the page prints after the echo, newlines included.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPTY_TEXT } from './filesWatch.ts';
import { isAlive, promptOf, runLine } from './shellRun.ts';
import { file, folder, root, without, withChild } from './filesWatchTestKit.mjs';
import { deepFreeze, expectCall, SHELL_TREE as T, show } from './shellTestKit.mjs';

const result = (tree, cwd, { output = '', clears = false, removed = null } = {}) => ({ tree, cwd, output, clears, removed });

/** runLine on frozen inputs gives exactly `expected`; an unchanged tree must be the very object passed in. */
const expectRun = (tree, cwd, line, expected, why) => {
  const actual = expectCall('runLine', runLine, [tree, cwd, line], expected, `${why} (line ${show(line)} in ${show(cwd)})`);
  if (expected.tree === tree) {
    assert.equal(actual.tree, tree, `runLine(tree, ${show(cwd)}, ${show(line)}) changes nothing in the tree, so result.tree should be the same object as the tree passed in (${why}); got a copy`);
  }
};
/** The line changes nothing and prints nothing. */
const expectNothing = (tree, cwd, line, why) => expectRun(tree, cwd, line, result(tree, cwd), why);
const newFile = (name) => file(name, EMPTY_TEXT);
const newFolder = (name) => folder(name);

const ROOT_NAMES = 'work lists empty hello.c top.c my file.c my dir\n';
const NOT_A_FILE = (path) => `rm: ${path}: is not a file\n`;
const NO_SUCH_FILE = (path) => `rm: ${path}: No such file exists\n`;
const NO_SUCH = (path) => `cd: ${path}: No such file or directory\n`;
const NOT_A_DIR = (path) => `cd: ${path}: Not a directory\n`;
const EXISTS = 'failed to create a new directory, directory exists';
const SLASH_IN_FILE = 'Unable to create file: \'/\' cannot exists in a file name.\n';

describe('names shared with Object.prototype and root', () => {
  const protoDir = 'mkdir: cannot create directory __proto__\n';
  const protoFile = "Unable to create file: '__proto__' is not allowed.\n";
  it('accepts ordinary names at root for folders and files', () => {
    for (const name of ['root', 'constructor', 'toString', 'hasOwnProperty', '__proto__.c']) {
      expectRun(T, 'root', `mkdir ${name}`, result(withChild(T, 'root', folder(name)), 'root'), 'the folder is a new child of root');
      expectRun(T, 'root', `touch ${name}`, result(withChild(T, 'root', newFile(name)), 'root'), 'the file is a new child of root');
    }
  });
  it('mkdir rejects exactly __proto__ before checking the working folder', () => {
    for (const cwd of ['root', 'root/gone']) {
      expectRun(T, cwd, 'mkdir __proto__', result(T, cwd, { output: protoDir }), 'the reserved folder name prints a newline and creates nothing');
    }
  });
  it('touch rejects each __proto__ and still creates adjacent valid files', () => {
    expectRun(T, 'root', 'touch __proto__', result(T, 'root', { output: protoFile }), 'a single refused name keeps the tree');
    const tree = withChild(withChild(T, 'root', newFile('a.c')), 'root', newFile('b.c'));
    expectRun(T, 'root', 'touch a.c __proto__ b.c __proto__', result(tree, 'root', { output: protoFile.repeat(2) }), 'one error per rejected name');
    expectRun(T, 'root', 'touch __proto__ a/b', result(T, 'root', { output: SLASH_IN_FILE }), 'slash invalidates the entire command first');
    expectRun(T, 'root/gone', 'touch __proto__', result(T, 'root/gone', { output: 'touch: __proto__: No such file or directory\n' }), 'missing cwd takes precedence for touch');
  });
});

describe('promptOf', () => {
  it('is "structs.sh/<cwd> % " for any working folder', () => {
    for (const [cwd, prompt] of [['root', 'structs.sh/root % '], ['root/work/sub', 'structs.sh/root/work/sub % '], ['root/my dir', 'structs.sh/root/my dir % ']]) {
      expectCall('promptOf', promptOf, [cwd], prompt, 'measured: the input holds structs.sh/<cwd> % before the draft');
    }
  });
});

describe('isAlive', () => {
  it('is true exactly for the paths of folders in the tree', () => {
    for (const cwd of ['root', 'root/work', 'root/work/sub', 'root/my dir', 'root/empty']) expectCall('isAlive', isAlive, [T, cwd], true, `${show(cwd)} is a folder of the tree`);
    const dead = [['root/top.c', 'a file'], ['root/gone', 'missing'], ['root/gone/work', 'missing parent'], ['root/work/hello.c', 'a file'], ['work', 'not from root'], ['root/', 'an empty part'], ['', 'empty']];
    for (const [cwd, what] of dead) expectCall('isAlive', isAlive, [T, cwd], false, `${show(cwd)} is not a folder of the tree (${what})`);
    expectCall('isAlive', isAlive, [without(T, 'root/work'), 'root/work/sub'], false, 'B14: a folder deleted in the pane takes its subfolders with it');
  });
});

describe('clear and pwd', () => {
  it('clear empties the whole console, its own echo included, and changes nothing else', () => {
    for (const line of ['clear', '  clear  ']) expectRun(T, 'root/work', line, result(T, 'root/work', { clears: true }), 'measured: clear empties the console');
  });
  it('pwd prints "/" + cwd and a newline', () => {
    expectRun(T, 'root', 'pwd', result(T, 'root', { output: '/root\n' }), 'measured: pwd prints /<cwd>');
    expectRun(T, 'root/work/sub', ' pwd ', result(T, 'root/work/sub', { output: '/root/work/sub\n' }), 'the line is trimmed first');
    expectRun(T, 'root/my dir', 'pwd', result(T, 'root/my dir', { output: '/root/my dir\n' }), 'spaces in cwd are printed as they are');
  });
  it('pwd and clear with anything after them are unknown commands', () => {
    for (const line of ['pwd x', 'clear x', 'pwd  -L']) expectNothing(T, 'root', line, 'measured: pwd and clear take no arguments; anything else is only echoed');
  });
});

describe('ls', () => {
  it('lists cwd: names in stored order, joined by a space, then a newline', () => {
    expectRun(T, 'root', 'ls', result(T, 'root', { output: ROOT_NAMES }), 'measured: names in stored order, files and folders alike, spaces inside names kept');
    expectRun(T, 'root/work', 'ls', result(T, 'root/work', { output: 'hello.c counter.c sub\n' }), 'measured: names in the working folder');
    expectRun(T, 'root', '   ls   ', result(T, 'root', { output: ROOT_NAMES }), 'the line is trimmed first');
  });
  it('an empty folder prints just the newline', () => {
    expectRun(T, 'root/empty', 'ls', result(T, 'root/empty', { output: '\n' }), 'measured: the page prints "" + "\\n" (nothing visible)');
  });
  it('each name is trimmed', () => {
    const tree = deepFreeze(root(file(' pad.c'), file('pad.c '), folder('  d  ')));
    expectRun(tree, 'root', 'ls', result(tree, 'root', { output: 'pad.c pad.c d\n' }), 'measured: each name is trimmed before joining');
  });
  it('ls PATH lists the folder at that path, relative to cwd', () => {
    expectRun(T, 'root', 'ls work', result(T, 'root', { output: 'hello.c counter.c sub\n' }), 'B23: ls work lists work, not the working folder');
    expectRun(T, 'root', 'ls work/sub', result(T, 'root', { output: 'deep.c\n' }), 'several folders deep');
    expectRun(T, 'root/work', 'ls sub', result(T, 'root/work', { output: 'deep.c\n' }), 'relative to cwd');
    expectRun(T, 'root', 'ls   empty  ', result(T, 'root', { output: '\n' }), 'whitespace around the argument is ignored; an empty folder prints the newline');
  });
  it('ls PATH prints nothing when the path is not exactly a folder', () => {
    const misses = [
      ['ls nope', 'missing'], ['ls top.c', 'a file'], ['ls work/', 'an empty part misses (B26)'], ['ls //work', 'empty parts miss'],
      ['ls nope/sub', 'B22: a missing part is not skipped'], ['ls .', 'no item called .'], ['ls work/..', 'no item called .. in work'],
    ];
    for (const [line, why] of misses) expectNothing(T, 'root', line, why);
    expectNothing(T, 'root/work', 'ls ../lists', '.. is only an item of that name, never the parent (B22)');
  });
  it('lsfoo is an unknown command, not ls (B23)', () => {
    expectNothing(T, 'root', 'lsfoo', 'B23: a verb counts only as a whole word');
  });
});

describe('mkdir', () => {
  it('creates an empty folder last in cwd and prints nothing', () => {
    expectRun(T, 'root', 'mkdir notes', result(withChild(T, 'root', newFolder('notes')), 'root'), 'measured: the new folder is stored last');
    expectRun(T, 'root/work/sub', 'mkdir d', result(withChild(T, 'root/work/sub', newFolder('d')), 'root/work/sub'), 'it goes into cwd');
    expectRun(T, 'root', 'mkdir 日本 🙂', result(withChild(T, 'root', newFolder('日本 🙂')), 'root'), 'unicode names are kept');
    expectRun(T, 'root', 'mkdir Work', result(withChild(T, 'root', newFolder('Work')), 'root'), 'names are compared exactly: Work is not work');
  });
  it('the name is all the rest, inner spaces kept, outer whitespace dropped', () => {
    expectRun(T, 'root', 'mkdir b c', result(withChild(T, 'root', newFolder('b c')), 'root'), 'measured: mkdir b c makes one folder "b c"');
    expectRun(T, 'root', 'mkdir   b   c   ', result(withChild(T, 'root', newFolder('b   c')), 'root'), 'whitespace inside the name is kept, around it dropped');
    expectRun(T, 'root', 'mkdir  d', result(withChild(T, 'root', newFolder('d')), 'root'), 'B23: two spaces after mkdir still name "d", not " d"');
  });
  it('a taken name (folder or file) prints the measured message with no newline and creates nothing', () => {
    expectRun(T, 'root', 'mkdir work', result(T, 'root', { output: EXISTS }), 'measured: a folder of that name exists; B24: the message does not end its line');
    expectRun(T, 'root', 'mkdir top.c', result(T, 'root', { output: EXISTS }), 'measured: a file of that name exists too');
    expectRun(T, 'root/work', 'mkdir sub', result(T, 'root/work', { output: EXISTS }), 'taken in cwd');
  });
  it('a name with "/" prints "mkdir: cannot create directory NAME" with no newline and creates nothing (B24)', () => {
    for (const name of ['a/b', '/x', 'x/', 'work/new']) {
      expectRun(T, 'root', `mkdir ${name}`, result(T, 'root', { output: `mkdir: cannot create directory ${name}` }), 'B24: the page creates the folder all the same; right is to create nothing');
    }
  });
  it('mkdir alone prints "mkdir: missing operand" and a newline (B23)', () => {
    for (const line of ['mkdir', 'mkdir   ', '  mkdir']) expectRun(T, 'root', line, result(T, 'root', { output: 'mkdir: missing operand\n' }), 'B23: the page creates a folder called mkdir instead');
  });
  it('mkdirx is an unknown command (B23)', () => {
    expectNothing(T, 'root', 'mkdirx', 'B23: a verb counts only as a whole word');
  });
});

describe('touch', () => {
  it('creates an empty file last in cwd, one per name, in order, printing nothing', () => {
    expectRun(T, 'root', 'touch a.c', result(withChild(T, 'root', newFile('a.c')), 'root'), 'measured: a new empty file, stored last');
    expectRun(T, 'root/work', 'touch a.c b.c', result(withChild(withChild(T, 'root/work', newFile('a.c')), 'root/work', newFile('b.c')), 'root/work'), 'measured: split at spaces, each a file in cwd');
    expectRun(T, 'root/empty', 'touch héllo.c', result(withChild(T, 'root/empty', newFile('héllo.c')), 'root/empty'), 'unicode names are kept');
  });
  it('a name given twice is created once', () => {
    expectRun(T, 'root', 'touch a.c a.c', result(withChild(T, 'root', newFile('a.c')), 'root'), 'the second a.c is taken by the first');
  });
  it('a taken name (file or folder) is skipped silently', () => {
    expectRun(T, 'root/work', 'touch hello.c x.c', result(withChild(T, 'root/work', newFile('x.c')), 'root/work'), 'measured: hello.c exists in work, x.c is new');
    expectNothing(T, 'root', 'touch work', 'measured: a folder of that name exists; same tree object');
    expectNothing(T, 'root', 'touch top.c hello.c', 'every name is taken; same tree object');
  });
  it('whitespace around and between names is ignored (B23)', () => {
    expectRun(T, 'root', 'touch  a.c', result(withChild(T, 'root', newFile('a.c')), 'root'), 'B23: the page also makes a file with an empty name');
    expectRun(T, 'root', 'touch   a.c    b.c  ', result(withChild(withChild(T, 'root', newFile('a.c')), 'root', newFile('b.c')), 'root'), 'no empty names from runs of spaces');
  });
  it('a "/" anywhere prints the measured message and creates nothing at all', () => {
    for (const line of ['touch a/b', 'touch ok.c a/b', 'touch /', 'touch x.c/']) {
      expectRun(T, 'root', line, result(T, 'root', { output: SLASH_IN_FILE }), 'measured: the whole command is refused, other names too');
    }
  });
  it('touch alone and touchy do nothing (B23)', () => {
    for (const line of ['touch', 'touch   ', 'touchy', 'touchy a.c']) expectNothing(T, 'root', line, 'B23: the page creates an item called touch or touchy');
  });
});

describe('rm', () => {
  it('removes the file at the path and prints nothing; removed is its full path', () => {
    const cases = [
      ['root', 'rm top.c', 'root/top.c'], ['root', 'rm work/hello.c', 'root/work/hello.c'], ['root', 'rm my file.c', 'root/my file.c'],
      ['root/work', 'rm hello.c', 'root/work/hello.c'], ['root/work', 'rm sub/deep.c', 'root/work/sub/deep.c'], ['root', 'rm   top.c  ', 'root/top.c'],
      ['root', 'rm work/sub/deep.c', 'root/work/sub/deep.c'],
    ];
    for (const [cwd, line, path] of cases) expectRun(T, cwd, line, result(without(T, path), cwd, { removed: path }), `measured: the path is relative to cwd, spaces inside kept; only ${path} goes`);
  });
  it('a folder prints "rm: PATH: is not a file" and a missing path prints "rm: PATH: No such file exists"', () => {
    for (const path of ['work', 'empty', 'work/sub', 'my dir']) expectRun(T, 'root', `rm ${path}`, result(T, 'root', { output: NOT_A_FILE(path) }), 'measured: existing directory');
    for (const path of ['nope.c', 'Top.c']) expectRun(T, 'root', `rm ${path}`, result(T, 'root', { output: NO_SUCH_FILE(path) }), 'measured (#245): missing file');
  });
  it('B22: the exact path is found; a missing part is never skipped', () => {
    const misses = [
      ['root', 'nope/top.c', 'missing parent'], ['root/work', '../hello.c', '.. is not the parent'],
      ['root', 'top.c/x', 'segment below a file'], ['root', 'work/nope/hello.c', 'missing middle segment'], ['root/work', 'sub/../hello.c', 'no item called .. in sub'],
      ['root/work', './hello.c', 'no item called . in work'],
    ];
    for (const [cwd, path, why] of misses) expectRun(T, cwd, `rm ${path}`, result(T, cwd, { output: NO_SUCH_FILE(path) }), `B22 (${why}): removes nothing`);
  });
  it('an empty path part misses (B26)', () => {
    for (const path of ['work//hello.c', '/top.c', 'work/hello.c/', '//top.c']) expectRun(T, 'root', `rm ${path}`, result(T, 'root', { output: NO_SUCH_FILE(path) }), 'an empty part names nothing');
  });
  it('.. and . are only items of that name', () => {
    const tree = deepFreeze(root(file('..'), folder('.', file('x.c')), file('x.c')));
    expectRun(tree, 'root', 'rm ..', result(without(tree, 'root/..'), 'root', { removed: 'root/..' }), 'a file called .. is a file like any other');
    expectRun(tree, 'root', 'rm ./x.c', result(without(tree, 'root/./x.c'), 'root', { removed: 'root/./x.c' }), 'a folder called . holds its own x.c; root/x.c stays');
  });
  it('rm alone and rmdir do nothing (B23)', () => {
    for (const line of ['rm', 'rm   ', 'rmdir work', 'rmx top.c']) expectNothing(T, 'root', line, 'B23: the page answers about rm, rmdir work or rmx');
  });
});

describe('cd', () => {
  it('cd PATH moves into the folder at the path, printing nothing', () => {
    const cases = [
      ['root', 'cd work', 'root/work'], ['root', 'cd work/sub', 'root/work/sub'], ['root/work', 'cd sub', 'root/work/sub'],
      ['root', 'cd my dir', 'root/my dir'], ['root', 'cd   work  ', 'root/work'], ['root', 'cd empty', 'root/empty'],
    ];
    for (const [cwd, line, next] of cases) expectRun(T, cwd, line, result(T, next), 'measured: relative, several folders allowed, spaces inside kept');
  });
  it('cd .. goes one up, and nowhere at root', () => {
    expectRun(T, 'root/work/sub', 'cd ..', result(T, 'root/work'), 'measured: one up');
    expectRun(T, 'root/work', '  cd   ..  ', result(T, 'root'), 'whitespace around .. is ignored');
    expectRun(T, 'root/my dir', 'cd ..', result(T, 'root'), 'the last part goes, spaces and all');
    expectNothing(T, 'root', 'cd ..', 'measured: nothing above root');
  });
  it('cd root goes to root from anywhere', () => {
    for (const cwd of ['root', 'root/work', 'root/work/sub']) expectRun(T, cwd, 'cd root', result(T, 'root'), 'measured: root from anywhere');
    const withRootFolder = deepFreeze(root(folder('work', folder('root'))));
    expectRun(withRootFolder, 'root/work', 'cd root', result(withRootFolder, 'root'), 'cd root is always root, even beside a folder called root');
  });
  it('a file prints "cd: PATH: Not a directory" and a newline', () => {
    expectRun(T, 'root', 'cd top.c', result(T, 'root', { output: NOT_A_DIR('top.c') }), 'measured');
    expectRun(T, 'root', 'cd work/hello.c', result(T, 'root', { output: NOT_A_DIR('work/hello.c') }), 'a file at the end of a longer path');
  });
  it('a missing path, ".", or one holding ".." prints "cd: PATH: No such file or directory" and a newline', () => {
    const misses = [
      ['root', 'nope'], ['root', '.'], ['root/work', '../lists'], ['root', 'work/..'], ['root', 'nope/sub'], ['root', 'Work'],
      ['root', 'top.c/x'], ['root/work', 'sub/nope'], ['root', 'nope/'],
    ];
    for (const [cwd, path] of misses) expectRun(T, cwd, `cd ${path}`, result(T, cwd, { output: NO_SUCH(path) }), 'measured; B22: no part is skipped, .. only as the whole argument');
  });
  it('empty path parts are dropped: the new cwd is the clean path (B26)', () => {
    const cases = [['root', 'cd work/', 'root/work'], ['root', 'cd //work', 'root/work'], ['root', 'cd work//sub', 'root/work/sub'], ['root/work', 'cd sub/', 'root/work/sub'], ['root', 'cd /', 'root']];
    for (const [cwd, line, next] of cases) expectRun(T, cwd, line, result(T, next), 'B26: the page keeps the slashes in cwd (structs.sh/root///work/)');
  });
  it('cd alone, cdwork and CD do nothing (B23)', () => {
    for (const line of ['cd', 'cd   ', 'cdwork', 'CD work']) expectNothing(T, 'root/work', line, 'B23: the page answers about cd; CD is not cd');
  });
});

describe('unknown commands and blank lines', () => {
  it('are echoed and do nothing more', () => {
    for (const line of ['foo', 'cat hello.c', 'CD work', 'LS', 'Pwd', '', '   ', 'echo hi', 'pwdd', 'clearx']) {
      expectNothing(T, 'root', line, 'measured (B27): no "command not found"');
    }
  });
});

describe('a working folder deleted in the pane (B14 fixed)', () => {
  const DEAD = without(T, 'root/work');
  const DEEP = 'root/work/sub';
  it('pwd, clear, cd .. and cd root work as always', () => {
    expectRun(DEAD, 'root/work', 'pwd', result(DEAD, 'root/work', { output: '/root/work\n' }), 'pwd still names the dead folder');
    expectRun(DEAD, 'root/work', 'clear', result(DEAD, 'root/work', { clears: true }), 'clear works anywhere');
    expectRun(DEAD, DEEP, 'cd ..', result(DEAD, 'root/work'), 'cd .. drops the last part, even into another dead folder');
    expectRun(DEAD, 'root/work', 'cd ..', result(DEAD, 'root'), 'cd .. reaches a live folder again');
    expectRun(DEAD, DEEP, 'cd root', result(DEAD, 'root'), 'cd root always works');
  });
  it('ls, touch and mkdir print not-found messages and change nothing', () => {
    expectRun(DEAD, 'root/work', 'ls', result(DEAD, 'root/work', { output: 'ls: .: No such file or directory\n' }), 'ls in a dead folder');
    expectRun(DEAD, 'root/work', 'touch a.c', result(DEAD, 'root/work', { output: 'touch: a.c: No such file or directory\n' }), 'touch in a dead folder');
    expectRun(DEAD, 'root/work', 'touch a.c b.c', result(DEAD, 'root/work', { output: 'touch: a.c: No such file or directory\ntouch: b.c: No such file or directory\n' }), 'touch multiple in a dead folder');
    expectRun(DEAD, 'root/work', 'touch a/b', result(DEAD, 'root/work', { output: SLASH_IN_FILE }), 'slash check comes before dead-folder check');
    expectRun(DEAD, 'root/work', 'mkdir d', result(DEAD, 'root/work', { output: 'mkdir: d: No such file or directory\n' }), 'mkdir in a dead folder');
    expectRun(DEAD, 'root/work', 'mkdir a/b', result(DEAD, 'root/work', { output: 'mkdir: cannot create directory a/b' }), 'slash check comes before dead-folder check');
  });
  it('rm and cd print their not-found messages and change nothing', () => {
    for (const path of ['top.c', 'hello.c', 'lists/linked_list.c']) {
      expectRun(DEAD, 'root/work', `rm ${path}`, result(DEAD, 'root/work', { output: NO_SUCH_FILE(path) }), `nothing exists in a dead folder`);
    }
    for (const path of ['sub', 'lists', 'work']) expectRun(DEAD, 'root/work', `cd ${path}`, result(DEAD, 'root/work', { output: NO_SUCH(path) }), 'nothing exists in a dead folder');
  });
  it('a folder made again at that path brings it back to life', () => {
    const back = withChild(DEAD, 'root', folder('work'));
    expectRun(back, 'root/work', 'touch a.c', result(withChild(back, 'root/work', newFile('a.c')), 'root/work'), 'root/work is a folder again');
  });
});
