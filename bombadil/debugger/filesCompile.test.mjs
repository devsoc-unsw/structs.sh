// Unit tests for filesCompile.ts: the last Compile clicked on a valid
// program, until its gcc line shows or another Compile replaces it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NO_COMPILE, transition } from './filesCompile.ts';

const pending = Object.freeze({ status: 'pending', id: 2, name: 'hello.c' });
const started = Object.freeze({ status: 'started', id: 2, name: 'hello.c' });
const shown = (...names) => ({ type: 'consoleShown', names });

test('a Compile click', () => {
  assert.deepEqual(transition(NO_COMPILE, { type: 'clicked', id: 2, name: 'hello.c' }), pending, 'on a valid program: pending');
  assert.equal(transition(pending, { type: 'clicked', id: 3, name: null }), NO_COMPILE, 'with no valid program open: nothing is expected any more');
  assert.deepEqual(transition(started, { type: 'clicked', id: 3, name: 'a.c' }), { status: 'pending', id: 3, name: 'a.c' }, 'a newer click replaces a started compile');
  assert.equal(transition(pending, { type: 'clicked', id: 2, name: 'a.c' }), pending, 'an id that is not newer is ignored');
});

test('the console\'s gcc lines', () => {
  assert.equal(transition(pending, shown()), pending, 'no gcc line yet: still pending');
  assert.deepEqual(transition(pending, shown('hello.c')), started, 'the line names the compiled file: started');
  assert.equal(transition(started, shown('hello.c')), started, 'the same line still shown: nothing changes');
  assert.equal(transition(started, shown()), started, 'the console cleared after the start: nothing changes');
  for (const [from, names, why] of [
    [pending, ['main.c'], 'the line names another file only'],
    [pending, ['main.c', 'hello.c'], 'a second line names another file'],
    [started, ['hello.c', 'main.c'], 'B3: another file opened after the start printed a line of its own'],
    [started, ['hello.c', 'hello.c'], 'the line is printed twice'],
  ]) {
    const actual = transition(from, shown(...names));
    assert.deepEqual(actual, { status: 'misnamed', id: 2, name: 'hello.c', shown: names }, `${from.status} with gcc lines for ${names.join(', ')} should be misnamed because ${why}; got ${JSON.stringify(actual)}`);
  }
  const misnamed = Object.freeze({ status: 'misnamed', id: 2, name: 'hello.c', shown: ['main.c'] });
  assert.equal(transition(misnamed, shown('hello.c')), misnamed, 'once misnamed it stays so until another Compile');
  assert.equal(transition(NO_COMPILE, shown('main.c')), NO_COMPILE, 'nothing compiled: nothing changes');
});
