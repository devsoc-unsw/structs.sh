// Unit tests for filesStorage.ts: what localStorage holds of the file tree
// while it is full and whether the last save failed, one event at a time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSaveFailed, ROOMY, savedTrees, transition } from './filesStorage.ts';
import { EMPTY_TEXT, transition as filesTransition } from './filesWatch.ts';
import { deepFreeze, TREE, withChild, file, without, withText } from './filesWatchTestKit.mjs';

const after = (state, ...events) => deepFreeze(events.reduce(filesTransition, state));
const loaded = after({ status: 'unloaded' }, { type: 'loaded', tree: TREE }, { type: 'folderClicked', path: 'root' }, { type: 'folderClicked', path: 'root/work' });
const helloOpen = after(loaded, { type: 'fileClicked', path: 'root/work/hello.c' });
const deleting = after(helloOpen, { type: 'deleteClicked' });
const creating = (name) => after(helloOpen, { type: 'createClicked', what: 'file' }, { type: 'typedName', text: name });
const CONFIRMED = { type: 'confirmed' };
const edited = (text) => ({ type: 'edited', text });

/** The storage after `event` in `before`, when the page then holds `stored`. */
const work = (state, before, event, stored) => transition(state, { type: 'worked', event, before, after: filesTransition(before, event), stored });
const full = (lastStored, saveFailed = false) => deepFreeze({ status: 'full', lastStored, saveFailed });
const freed = (lastStored, saveFailed = false) => deepFreeze({ status: 'freed', lastStored, saveFailed });

const newFile = withChild(TREE, 'root/work', file('n.c'));
const noHello = without(TREE, 'root/work/hello.c');
const rewritten = withText(TREE, 'root/work/hello.c', 'NEW');
const emptied = withText(TREE, 'root/work/hello.c', EMPTY_TEXT);

test('filling and freeing', () => {
  assert.deepEqual(transition(ROOMY, { type: 'filled', tree: TREE }), full(TREE, false), 'filled while roomy: the tree is what is stored, no save has failed yet');
  assert.deepEqual(transition(freed(TREE, true), { type: 'filled', tree: newFile }), full(TREE, true), 'filled again before any save: keeps last stored tree and failed status');
  const state = full(TREE, true);
  assert.equal(transition(state, { type: 'filled', tree: newFile }), state, 'filled while full: nothing changes');
  assert.deepEqual(transition(state, { type: 'freed' }), freed(TREE, true), 'freed: stored tree and failed warning stay until the next save');
  assert.equal(transition(ROOMY, { type: 'freed' }), ROOMY, 'freed while roomy: nothing changes');
  assert.equal(isSaveFailed(ROOMY), false, 'roomy never expects a warning');
  assert.equal(isSaveFailed(full(TREE, false)), false, 'full before a failed save expects no warning');
  assert.equal(isSaveFailed(full(TREE, true)), true, 'full after a failed save expects the warning');
  assert.equal(isSaveFailed(freed(TREE, true)), true, 'freed before the next save keeps the warning');
});

test('the trees saved for one event', () => {
  const saved = (before, event) => savedTrees(event, before, filesTransition(before, event));
  assert.deepEqual(saved(creating('n.c'), CONFIRMED), [newFile], 'a created file is saved');
  assert.deepEqual(saved(creating('hello.c'), CONFIRMED), [TREE], 'a refused duplicate saves the same tree');
  assert.deepEqual(saved(creating('  '), CONFIRMED), [], 'Create is disabled for a blank name: no save');
  assert.deepEqual(saved(helloOpen, edited('NEW')), [rewritten], 'a program written over text is saved once in a microtask (never emptied first, B20 fixed)');
  const emptyOpen = after({ status: 'unloaded' }, { type: 'loaded', tree: emptied }, { type: 'fileClicked', path: 'root/work/hello.c' });
  assert.deepEqual(saved(emptyOpen, edited('NEW')), [rewritten], 'a program written into an empty file is saved once');
  assert.deepEqual(saved(helloOpen, { type: 'folderClicked', path: 'root/lists' }), [], 'clicking a folder saves nothing');
  assert.deepEqual(saved(helloOpen, { type: 'shellRan', tree: newFile, removed: null }), [newFile], 'a console command that changes the tree saves it');
});

const rootDelete = after(helloOpen, { type: 'folderClicked', path: 'root' }, { type: 'deleteClicked' });
for (const [action, before] of [['root Delete', rootDelete], ['Create __proto__', creating('__proto__')], ['Create a/b', creating('a/b')]]) {
  test(`${action} makes no save and leaves an existing storage warning alone`, () => {
    assert.deepEqual(savedTrees(CONFIRMED, before, filesTransition(before, CONFIRMED)), [], `${action} cannot write to storage`);
    for (const state of [full(TREE, true), freed(TREE, true)]) {
      assert.equal(work(state, before, CONFIRMED, TREE), state, `${action} keeps the warning while storage is ${state.status}`);
    }
  });
}

test('while full, a delete with nothing unsaved must be stored, whatever the page holds', () => {
  assert.deepEqual(work(full(TREE, true), deleting, CONFIRMED, TREE), full(noHello, false), 'delete, nothing unsaved: the shorter tree is expected and clears saveFailed');
  assert.deepEqual(work(full(TREE, true), deleting, CONFIRMED, null), full(noHello, false), 'delete, nothing unsaved, storage unreadable: the shorter tree is expected');
});

test('while full, other saves update lastStored on success and set saveFailed on failure', () => {
  const stale = full(without(TREE, 'root/lists/linked_list.c'), true);
  assert.deepEqual(work(stale, deleting, CONFIRMED, stale.lastStored), stale, 'delete with unsaved work that did not fit: last stored tree and saveFailed stay');
  assert.deepEqual(work(stale, deleting, CONFIRMED, noHello), full(noHello, false), 'delete with unsaved work that fitted: new tree and warning clears');
  const state = full(TREE, false);
  assert.deepEqual(work(state, creating('n.c'), CONFIRMED, TREE), full(TREE, true), 'a created file that did not fit: last stored tree stays and saveFailed becomes true');
  assert.deepEqual(work(state, creating('n.c'), CONFIRMED, newFile), full(newFile, false), 'a created file that fitted: new tree, saveFailed false');
  assert.deepEqual(work(state, helloOpen, edited('NEW'), emptied), full(TREE, true), 'emptied file is never a valid saved tree (B20 fixed): not followed, saveFailed true');
  assert.deepEqual(work(state, helloOpen, edited('NEW'), rewritten), full(rewritten, false), 'a program that fitted: new tree, saveFailed false');
  assert.deepEqual(work(state, helloOpen, edited('NEW'), noHello), full(TREE, true), 'the page stores a tree it never saved: not followed, so storedProblem reports it');
  assert.equal(work(state, helloOpen, { type: 'folderClicked', path: 'root/lists' }, TREE), state, 'an event that does not save leaves saveFailed untouched');
});

test('once freed, the next save stores everything and clears saveFailed', () => {
  const state = freed(TREE, true);
  assert.equal(work(state, creating('n.c'), CONFIRMED, TREE), ROOMY, 'a created file ends it');
  assert.equal(work(state, helloOpen, edited('NEW'), TREE), ROOMY, 'an edit ends it');
  assert.equal(work(state, helloOpen, { type: 'folderClicked', path: 'root/lists' }, TREE), state, 'a folder click saves nothing: still freed with warning');
  assert.equal(work(ROOMY, creating('n.c'), CONFIRMED, TREE), ROOMY, 'roomy storage stays roomy');
});
