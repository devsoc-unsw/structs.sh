// Unit tests for shellCommands.ts: the lines the shell spec (2c.2) never
// enters, and the commands it builds from the model, each doing what its kind
// says.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { file, folder, withChild } from './filesWatchTestKit.mjs';
import { NAME_PIECES, isDigitsOnly } from './filesNames.ts';
import { isAlive, runLine } from './shellRun.ts';
import { isGated, shellCommands } from './shellCommands.ts';
import { SHELL_TREE as T, show } from './shellTestKit.mjs';

const expectGated = (lines, gated, why) => {
  for (const line of lines) {
    assert.equal(isGated(line), gated, `isGated(${show(line)}) should be ${gated}: ${why}`);
  }
};

describe('isGated', () => {
  it('only mkdir and touch of a digits-only name', () => {
    for (const name of ['2', '12', '001']) assert.equal(isDigitsOnly(name), true, `skip numeric name ${show(name)} to preserve key order`);
    expectGated(['mkdir 2', 'mkdir  12', ' mkdir 001 ', 'touch 12', 'touch a.c 12', '  touch  2   a.c'], true, 'the item would be stored before the others, the model appends it');
    expectGated(['mkdir 2 a', 'mkdir a 12', 'mkdir 2/3 4'], true, 'B27: mkdir splits at spaces, so a digits-only folder (2, 12 or 4) would be made; 2/3 alone is refused, but 4 beside it is not');
    expectGated(['mkdir a2', 'mkdir 2/3', 'touch 2/3 4', 'touch 2.c'], false, 'nothing with a digits-only name is made');
    expectGated(['rm 2', 'cd 2', 'ls 2', 'mkdirx 2', 'touchy 2', 'pwd 2', '2'], false, 'nothing is made');
  });
  it('B21: . and .. are still typed, like __proto__, since only digits are gated', () => {
    for (const name of ['.', '..']) assert.ok(NAME_PIECES.includes(name), `Create and the shell should exercise ${show(name)} (B21)`);
    expectGated(['mkdir .', 'mkdir ..', 'touch .', 'touch ..', ' mkdir  . ', 'touch a.c .. .'], false, 'the shell refuses these names itself (B21)');
  });
  it('odd spaces, missing arguments, near commands, slashes and options are all entered (B23, B24, B26, B28)', () => {
    expectGated([
      'mkdir', 'touch', 'rm', 'cd', 'touchy', 'lsfoo', 'rmdir work', 'cdx', 'mkdir  d', 'touch  a.c', 'rm  top.c', 'cd  work', ' ls', '  pwd', ' mkdir sp', ' clear',
      'mkdir a/b', 'cd work/', 'cd //work', 'cd /', 'cd work//sub', 'rm /top.c', 'rm work//hello.c', 'rm /', 'ls work', 'ls work/', 'ls -la', 'ls -l work', '', '   ',
    ], false, 'the page handles these lines');
  });
  it('B17: exercise valid and rejected names through the pane and the shell', () => {
    for (const name of ['root', 'constructor', 'toString', 'hasOwnProperty', '__proto__', 'a/b']) {
      assert.ok(NAME_PIECES.includes(name), `Create should exercise ${show(name)}`);
      assert.equal(isDigitsOnly(name), false, `Create can attempt ${show(name)} even when the pane rejects it`);
    }
    expectGated(['mkdir root', 'touch root', 'touch a.c root', 'mkdir constructor', 'touch toString', 'mkdir hasOwnProperty', 'touch __proto__', 'mkdir __proto__'], false, 'the shell handles these names');
  });
});

/** Spaces before the command, or more than one after it. */
const isOdd = (line) => /^\s|^\S+\s\s/.test(line);
const hasEmptyPart = (line) => line.replace(/^\S+ /, '').split('/').includes('');
/** Names mkdir and touch refuse with a message (B17, B21). */
const isRefused = (name) => ['__proto__', '.', '..'].includes(name);

describe('shellCommands', () => {
  it('offers the special names to both creation commands', () => {
    const commands = shellCommands(T, 'root', null);
    for (const name of ['root', 'constructor', 'toString', 'hasOwnProperty', '__proto__', '.', '..']) {
      for (const verb of ['mkdir', 'touch']) {
        assert.ok(commands[verb].includes(`${verb} ${name}`), `${verb} should exercise ${name} in root`);
      }
    }
    for (const group of ['touchTwo', 'mkdirTwo']) {
      const mixed = (commands[group] ?? []).filter((line) => line.split(' ').slice(1).filter(isRefused).length === 1);
      assert.ok(mixed.length > 0, `${group} should pair a refused name with a valid one in root (B27: mkdir splits its names as touch does); got ${show(commands[group])}`);
    }
  });
  it('types mkdir, mkdirTaken, mkdirSlash and spaced mkdir with one name each, since mkdir splits at spaces (B27)', () => {
    for (const cwd of ['root', 'root/work', 'root/empty']) {
      const commands = shellCommands(T, cwd, null);
      const lines = ['mkdir', 'mkdirTaken', 'mkdirSlash', 'makeSpaced'].flatMap((kind) => commands[kind]).filter((line) => line.trim().startsWith('mkdir '));
      const several = lines.filter((line) => line.trim().split(/\s+/).length !== 2);
      assert.deepEqual(several, [], `in ${cwd}, mkdir lines of these kinds naming more than one folder (B27: each would make or refuse several)`);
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
          assert.equal(isGated(line), false, `${where} should not be gated`);
          const r = runLine(T, cwd, line);
          const changed = r.tree !== T;
          const [verb, ...names] = line.trim().split(/\s+/);
          const refused = names.filter(isRefused);
          const refusal = verb === 'mkdir'
            ? refused.map((name) => `mkdir: cannot create directory ${name}\n`).join('')
            : refused.map((name) => `Unable to create file: '${name}' is not allowed.\n`).join('');
          /** Makes the names not refused, with one refusal per refused name, in typed order. */
          const makes = () => changed === names.some((name) => !isRefused(name)) && r.output === refusal;
          const expectations = {
            mkdir: () => names.length === 1 && makes(),
            mkdirTwo: () => names.length === 2 && makes(),
            mkdirTaken: () => !changed && names.length === 1 && r.output === `mkdir: ${names[0]}: File exists\n`,
            mkdirSlash: () => !changed && names.length === 1 && line.includes('/') && r.output === `mkdir: cannot create directory ${names[0]}\n`,
            makeSpaced: () => isOdd(line) && names.length === 1 && makes(),
            noOperand: () => !changed && r.output === `${line.trim()}: missing operand\n`,
            touch: makes,
            touchTwo: () => names.length === 2 && makes(),
            touchTaken: () => !changed && r.output === '',
            touchSlash: () => !changed && r.output.startsWith('Unable to create file'),
            touchFilled: () => !changed && r.output === '',
            rm: () => r.removed !== null && !line.slice(3).includes('/'),
            rmInFolder: () => r.removed !== null && line.slice(3).includes('/'),
            rmOpenFile: () => r.removed === open,
            rmSpaced: () => isOdd(line) && r.removed !== null,
            rmSlashes: () => hasEmptyPart(line) && r.removed !== null,
            rmFolder: () => r.removed === null && r.output.endsWith('is not a file\n'),
            rmMissing: () => r.removed === null && r.output.endsWith('No such file exists\n'),
            cd: () => r.cwd.startsWith(`${cwd}/`) && isAlive(T, r.cwd),
            cdDeep: () => r.cwd.split('/').length > 2 && isAlive(T, r.cwd),
            cdUp: () => (cwd === 'root' ? r.cwd === cwd : r.cwd !== cwd) && r.output === '',
            cdRoot: () => r.cwd === 'root',
            cdFile: () => r.output.endsWith('Not a directory\n'),
            cdMissing: () => r.output.endsWith('No such file or directory\n'),
            cdHome: () => line.trim() === 'cd' && r.cwd === 'root' && r.output === '',
            cdSpaced: () => isOdd(line) && r.cwd.startsWith(`${cwd}/`) && isAlive(T, r.cwd),
            cdSlashes: () => hasEmptyPart(line) && !r.cwd.includes('//') && r.cwd.startsWith(`${cwd}/`) && isAlive(T, r.cwd),
            ls: () => r.output.endsWith('\n'),
            lsFolder: () => line.length > 3 && r.output.endsWith('\n') && !r.output.startsWith('ls: ') && r.output !== `${line.slice(3)}\n`,
            lsFile: () => r.output === `${line.slice(3)}\n`,
            lsMissing: () => r.output === `ls: ${line.slice(3)}: No such file or directory\n`,
            lsOptions: () => line.startsWith('ls -') && r.output.endsWith('\n') && !r.output.startsWith('ls: '),
            spaced: () => line !== line.trim() && (r.output !== '' || r.clears),
            pwd: () => r.output === `/${cwd}\n`,
            clear: () => r.clears,
            unknown: () => !changed && r.output === `${verb}: command not found\n` && r.cwd === cwd,
            almost: () => /^(ls|mkdir|touch|rm|cd|pwd)\w/.test(line) && !changed && r.output === `${verb}: command not found\n` && r.cwd === cwd,
            blank: () => !changed && r.output === '' && r.cwd === cwd,
          };
          assert.ok(expectations[kind](), `${where} should do what ${kind} says; got ${show(r)}`);
        }
      }
      assert.ok(commands.mkdir.length > 0 && commands.ls.length === 1, `in ${cwd} there should be names to make and ls; got ${show(commands)}`);
    });
  }
  it('in root there is a line of every kind', () => {
    const commands = shellCommands(T, 'root', 'root/top.c');
    const none = Object.keys(commands).filter((kind) => commands[kind].length === 0);
    assert.deepEqual(none, [], `kinds without a line in root, with top.c open; got ${show(none)}`);
  });
  it('offers the lines that once went wrong (B23, B24, B26, B28)', () => {
    const lines = Object.values(shellCommands(T, 'root', null)).flat();
    const wanted = [
      'mkdir', 'touch', 'rm', 'cd', 'lsfoo', 'touchy a.c', 'rmdir work', 'mkdirx', 'cdwork', 'mkdir  notes.c', 'touch  notes.c', 'rm  top.c', 'cd  work', ' ls', '  pwd',
      'mkdir a/b', 'cd work/', 'cd //work', 'cd work//sub', 'rm work//hello.c', 'rm /', 'ls work', 'ls work/', 'ls /', 'ls ..', 'ls top.c', 'ls nope.c', 'ls -l', 'ls -la', 'ls -l work',
    ];
    const missing = wanted.filter((line) => !lines.includes(line));
    assert.deepEqual(missing, [], `lines not offered in root of SHELL_TREE: ${show(missing)}`);
  });
  it('in a deleted working folder includes ls, pwd, cd, rm, mkdir, and touch', () => {
    const commands = shellCommands(T, 'root/gone', null);
    assert.deepEqual(commands.ls, ['ls']);
    assert.deepEqual(commands.pwd, ['pwd']);
    assert.ok(commands.rmMissing.includes('rm top.c'), `expected root file in rmMissing; got ${show(commands.rmMissing)}`);
    assert.ok(commands.mkdir.length > 0 && commands.touch.length > 0, 'mkdir and touch run in dead folder too');
    for (const line of commands.lsFolder) {
      const { output } = runLine(T, 'root/gone', line);
      assert.ok(!output.startsWith('ls: '), `lsFolder ${show(line)} in the deleted root/gone should list a folder above it; got ${show(output)}`);
    }
    const deeper = shellCommands(T, 'root/gone/sub', null).lsFolder;
    assert.ok(!deeper.includes('ls ..'), `in root/gone/sub, whose parent is deleted too, "ls .." lists nothing; got ${show(deeper)}`);
  });
});
