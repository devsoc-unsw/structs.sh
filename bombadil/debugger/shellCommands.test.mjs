// Unit tests for shellCommands.ts: the lines the shell spec (2c.2) never
// enters because the page gets them wrong, and the commands it builds from
// the model, each doing what its kind says.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { file, folder, withChild } from './filesWatchTestKit.mjs';
import { NAME_PIECES, isForbiddenName } from './filesNames.ts';
import { isAlive, runLine } from './shellRun.ts';
import { isGated, shellCommands } from './shellCommands.ts';
import { SHELL_TREE as T, show } from './shellTestKit.mjs';

const expectGated = (cwd, lines, gated, why) => {
  for (const line of lines) {
    assert.equal(isGated(T, cwd, line), gated, `isGated(SHELL_TREE, ${show(cwd)}, ${show(line)}) should be ${gated}: ${why}`);
  }
};

describe('isGated', () => {
  it('B14 fixed: commands in a deleted working folder are allowed', () => {
    expectGated('root/gone', ['pwd', 'cd root', 'ls', 'touch a.c', 'mkdir d', 'rm top.c', 'cd ..', ''], false, 'the fixed page prints errors cleanly in a dead working folder');
  });
  it('B23: verbs recognised by their first letters, names after odd spaces', () => {
    expectGated('root', ['mkdir', 'touch', 'rm', 'cd', 'touchy', 'lsfoo', 'ls work', 'rmdir work', 'cdx', 'mkdir  d', 'touch  a.c', 'rm  top.c', 'cd  work'], true, 'the page takes them literally');
    expectGated('root', ['ls', 'pwd', 'clear', 'foo', 'cat hello.c', 'CD work', 'pwd x', 'clear x', '', '   ', 'ls   '], false, 'the page and the model agree');
  });
  it('B28: a command after a leading space does nothing on the page', () => {
    expectGated('root', [' ls', '  pwd', ' mkdir sp', ' clear'], true, 'the model trims the line, the page does not');
    expectGated('root', [' foo', '   '], false, 'nothing happens either way');
  });
  it('B17: exercise valid and rejected names through the pane and the shell', () => {
    for (const name of ['root', 'constructor', 'toString', 'hasOwnProperty', '__proto__', 'a/b']) {
      assert.ok(NAME_PIECES.includes(name), `Create should exercise ${show(name)}`);
      assert.equal(isForbiddenName(name), false, `Create can attempt ${show(name)} even when the pane rejects it`);
    }
    for (const name of ['2', '12', '001']) assert.equal(isForbiddenName(name), true, `skip numeric name ${show(name)} to preserve key order`);
    for (const cwd of ['root', 'root/work']) {
      expectGated(cwd, ['mkdir root', 'touch root', 'touch a.c root', 'mkdir constructor', 'touch toString', 'mkdir hasOwnProperty', 'touch __proto__', 'mkdir __proto__'], false, 'the shell handles these names');
    }
  });
  it('keeps slash and digit restrictions specific to each command', () => {
    expectGated('root', ['mkdir a/b', 'mkdir 2', 'touch 12', 'touch a.c 12'], true, 'B24 mkdir slash and numeric keys stay gated');
    expectGated('root', ['touch a/b'], false, 'touch refuses a slash with its own message');
  });
  it('B22 fixed: rm with missing segments, `.` or `..` is allowed; only empty segments are gated', () => {
    expectGated('root', ['rm /top.c', 'rm work//hello.c'], true, 'findNodeByPath drops empty path segments');
    expectGated('root', ['rm nope/top.c', 'rm top.c/x', 'rm ./top.c', 'rm root/top.c', 'rm work/hello.c', 'rm work/sub/deep.c', 'rm nope.c', 'rm work/nope.c', 'rm my file.c', 'rm work', 'rm my dir/inner.c'], false, 'the fixed page finds exactly the path named');
    expectGated('root/work', ['rm ../hello.c', 'rm ..'], false, 'the fixed page does not skip `..`');
  });
  it('B26: no cd with empty parts; B22 fixed so missing paths leading to a file are allowed', () => {
    expectGated('root', ['cd work/', 'cd //work', 'cd /', 'cd work//sub'], true, 'the page keeps the slashes');
    expectGated('root', ['cd nope/top.c', 'cd ../top.c', 'cd hello.c/x'], false, 'B22 fixed: missing paths report No such file or directory');
    expectGated('root/work', ['cd ..', 'cd root', 'cd sub', 'cd nope', 'cd hello.c', 'cd sub/deep.c', 'cd sub/nope', 'cd ../work', 'cd ../lists', 'cd nope/sub'], false, 'the page and the model agree');
  });
});

describe('shellCommands', () => {
  it('offers the special names to both creation commands', () => {
    const commands = shellCommands(T, 'root', null);
    for (const name of ['root', 'constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      for (const verb of ['mkdir', 'touch']) {
        assert.ok(commands[verb].includes(`${verb} ${name}`), `${verb} should exercise ${name} in root`);
      }
    }
  });
  for (const [name, group] of [['root', 'cdRoot'], ['..', 'cdUp']]) {
    it(`keeps cd ${name} in the navigation group even with a child named ${name}`, () => {
      for (const item of [file(name), folder(name)]) {
        for (const cwd of ['root', 'root/work']) {
          const commands = shellCommands(withChild(T, cwd, item), cwd, null);
          const groups = Object.keys(commands).filter((kind) => commands[kind].includes(`cd ${name}`));
          assert.deepEqual(groups, [group], `cd ${name} in ${cwd} should only navigate even beside a ${item.kind} named ${name}`);
        }
      }
    });
  }
  const cases = [
    ['root', 'root/top.c'],
    ['root/work', 'root/work/sub/deep.c'],
    ['root/empty', null],
  ];
  for (const [cwd, open] of cases) {
    it(`in ${cwd} every line is allowed and does what its kind says`, () => {
      const commands = shellCommands(T, cwd, open);
      for (const [kind, lines] of Object.entries(commands)) {
        for (const line of lines) {
          const where = `${kind} ${show(line)} in ${cwd}`;
          assert.equal(isGated(T, cwd, line), false, `${where} should not be gated`);
          const r = runLine(T, cwd, line);
          const changed = r.tree !== T;
          const proto = line.split(' ').includes('__proto__');
          const expectations = {
            mkdir: () => proto ? !changed && r.output === 'mkdir: cannot create directory __proto__\n' : changed && r.output === '',
            mkdirTaken: () => !changed && r.output.startsWith('failed'),
            touch: () => proto ? !changed && r.output.startsWith('Unable to create file') : changed && r.output === '',
            touchTwo: () => changed && (proto ? r.output.startsWith('Unable to create file') : r.output === ''),
            touchTaken: () => !changed && r.output === '',
            touchSlash: () => !changed && r.output.startsWith('Unable to create file'),
            touchFilled: () => !changed && r.output === '',
            rm: () => r.removed !== null && !line.slice(3).includes('/'),
            rmInFolder: () => r.removed !== null && line.slice(3).includes('/'),
            rmOpenFile: () => r.removed === open,
            rmFolder: () => r.removed === null && r.output.endsWith('is not a file\n'),
            rmMissing: () => r.removed === null && r.output.endsWith('No such file exists\n'),
            cd: () => r.cwd.startsWith(`${cwd}/`) && isAlive(T, r.cwd),
            cdDeep: () => r.cwd.split('/').length > 2 && isAlive(T, r.cwd),
            cdUp: () => (cwd === 'root' ? r.cwd === cwd : r.cwd !== cwd) && r.output === '',
            cdRoot: () => r.cwd === 'root',
            cdFile: () => r.output.endsWith('Not a directory\n'),
            cdMissing: () => r.output.endsWith('No such file or directory\n'),
            ls: () => r.output.endsWith('\n'),
            pwd: () => r.output === `/${cwd}\n`,
            clear: () => r.clears,
            unknown: () => !changed && r.output === '' && r.cwd === cwd,
            blank: () => !changed && r.output === '' && r.cwd === cwd,
          };
          assert.ok(expectations[kind](), `${where} should do what ${kind} says; got ${show(r)}`);
        }
      }
      assert.ok(commands.mkdir.length > 0 && commands.ls.length === 1, `in ${cwd} there should be names to make and ls; got ${show(commands)}`);
    });
  }
  it('in a deleted working folder includes ls, pwd, cd, rm, mkdir, and touch', () => {
    const commands = shellCommands(T, 'root/gone', null);
    assert.deepEqual(commands.ls, ['ls']);
    assert.deepEqual(commands.pwd, ['pwd']);
    assert.ok(commands.rmMissing.includes('rm top.c'), `expected root file in rmMissing; got ${show(commands.rmMissing)}`);
    assert.ok(commands.mkdir.length > 0 && commands.touch.length > 0, 'mkdir and touch run in dead folder too');
  });
});
