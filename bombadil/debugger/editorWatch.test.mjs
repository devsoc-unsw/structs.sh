import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isOtherFileOpen, NO_FILE, transition } from './editorWatch.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
const call = (state, event) => `transition(${show(state)}, ${show(event)})`;

/** Frozen state and event: the reducer must never mutate its inputs. */
const expectNext = (state, event, expected, why) => {
  const [s, e] = [deepFreeze(state), deepFreeze(event)];
  const actual = transition(s, e);
  assert.deepEqual(actual, expected, `${call(s, e)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
};
/** Ignored events return the very same state object, not a copy. */
const expectSame = (state, event, why) => {
  const [s, e] = [deepFreeze(state), deepFreeze(event)];
  const actual = transition(s, e);
  assert.equal(actual, s, `${call(s, e)} should return the same state object because ${why}; got ${show(actual)}${actual === s ? '' : ' (a different object)'}`);
  return actual;
};

const noFile = () => ({ status: 'noFile' });
const open = (name, history = 'fresh') => ({ status: 'open', name, history });
const opened = (name) => ({ type: 'fileOpened', name });
const CLOSED = { type: 'fileClosed' };
const EDITED = { type: 'edited' };
const TYPED = { type: 'typed' };
const UNDONE = { type: 'undone' };

describe('NO_FILE', () => {
  it('is the noFile state', () => {
    assert.deepEqual(NO_FILE, noFile(), `NO_FILE should be {"status":"noFile"}; got ${show(NO_FILE)}`);
  });
});

describe('isOtherFileOpen', () => {
  it('is true only while a file with another name is open', () => {
    for (const [editor, name, expected, why] of [
      [open('hello.c'), 'counter.c', true, 'hello.c is open'],
      [open('hello.c', 'edited'), 'counter.c', true, 'edits do not matter'],
      [open('counter.c'), 'counter.c', false, 'the file itself is open'],
      [noFile(), 'counter.c', false, 'no file is known to be open'],
    ]) {
      const actual = isOtherFileOpen(editor, name);
      assert.equal(actual, expected, `isOtherFileOpen(${show(editor)}, ${show(name)}) should be ${expected} because ${why}; got ${actual}`);
    }
  });
});

describe('transition from noFile', () => {
  it('opens a file with nothing to undo', () => {
    expectNext(noFile(), opened('counter.c'), open('counter.c'), 'the file load is not one of our edits');
  });
  it('ignores close, edits, typing and undo', () => {
    for (const [event, why] of [
      [CLOSED, 'already no file'],
      [EDITED, 'nothing is saved with no file open'],
      [TYPED, 'nothing is saved with no file open'],
      [UNDONE, 'there is nothing of ours to undo'],
    ]) expectSame(noFile(), event, why);
  });
});

describe('transition from open', () => {
  it('selecting a different file starts fresh and clicking the same file preserves its history', () => {
    for (const history of ['fresh', 'edited']) {
      const state = open('counter.c', history);
      expectNext(state, opened('hello.c'), open('hello.c'), 'hello.c has no edits since this switch');
      expectSame(state, opened('counter.c'), 'the selection did not change');
    }
  });
  it('closing leaves no file', () => {
    for (const history of ['fresh', 'edited']) {
      expectNext(open('counter.c', history), CLOSED, noFile(), 'closing clears the selection and history');
    }
  });
  it('both a snippet and typing mark the open file as edited', () => {
    for (const event of [EDITED, TYPED]) {
      const edited = expectNext(open('counter.c'), event, open('counter.c', 'edited'), 'the file has been edited since opening');
      expectSame(edited, event, 'further edits keep the same history even if Ace merges them');
    }
  });
  it('repeated undo preserves whether there have been edits since opening', () => {
    for (const history of ['fresh', 'edited']) {
      const state = expectSame(open('counter.c', history), UNDONE, 'undo does not start a new file session');
      expectSame(state, UNDONE, 'another undo cannot tell us how Ace grouped edits');
    }
  });
});

describe('transition sequences', () => {
  it('switching back or reopening after close starts fresh even for a previously edited file', () => {
    let s = expectNext(NO_FILE, opened('counter.c'), open('counter.c'), 'first open');
    s = expectSame(s, UNDONE, 'undo before editing leaves counter.c fresh');
    s = expectNext(s, EDITED, open('counter.c', 'edited'), 'first edit');
    s = expectSame(s, TYPED, 'typing may merge into the preceding edit');
    s = expectSame(s, UNDONE, 'the file has still been edited since opening');
    s = expectNext(s, opened('bst.c'), open('bst.c'), 'switch away from counter.c');
    s = expectSame(s, UNDONE, 'undo after switching leaves bst.c fresh');
    s = expectNext(s, opened('counter.c'), open('counter.c'), 'switching back starts fresh');
    s = expectNext(s, TYPED, open('counter.c', 'edited'), 'typing alone counts as editing');
    s = expectNext(s, CLOSED, noFile(), 'close counter.c');
    s = expectSame(s, EDITED, 'an edit with no file open is ignored');
    expectNext(s, opened('counter.c'), open('counter.c'), 'reopening after a close starts fresh');
  });
});
