// Helpers shared by the filesWatch.ts unit tests (filesWatch.test.mjs and
// filesWatchQueries.test.mjs): frozen inputs, one assertion per transition, and
// builders for trees, selections, dialogs, states and events. A tree is the
// file manager as the model sees it: folders hold their children in stored order,
// a file's text is opaque (the live wiring passes textHash values).
import assert from 'node:assert/strict';
import { EMPTY_TEXT, transition } from './filesWatch.ts';

export const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
export const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

// Trees -----------------------------------------------------------------------
export const file = (name, text = EMPTY_TEXT) => ({ kind: 'file', name, text });
export const folder = (name, ...children) => ({ kind: 'folder', name, children });
export const root = (...children) => folder('root', ...children);

/**
 * A tree like the one setup writes (texts stand in for textHash values):
 * root > work (hello.c, counter.c), lists (linked_list.c), empty (nothing).
 */
export const TREE = deepFreeze(root(
  folder('work', file('hello.c', 'H'), file('counter.c', 'C')),
  folder('lists', file('linked_list.c', 'L')),
  folder('empty'),
));

/** Folder `path` ('root/...') of `tree`, rebuilt with `change` applied to its children. */
const changeChildren = (tree, path, change) => {
  const [, ...names] = path.split('/');
  const walk = (node, rest) => {
    if (rest.length === 0) return { ...node, children: change(node.children) };
    return { ...node, children: node.children.map((child) => (child.name === rest[0] && child.kind === 'folder' ? walk(child, rest.slice(1)) : child)) };
  };
  return walk(tree, names);
};
/** `tree` with `node` appended last in the folder at `folderPath`. */
export const withChild = (tree, folderPath, node) => changeChildren(tree, folderPath, (children) => [...children, node]);
/** `tree` without the node at `path`. */
export const without = (tree, path) => {
  const cut = path.lastIndexOf('/');
  const name = path.slice(cut + 1);
  return changeChildren(tree, path.slice(0, cut), (children) => children.filter((child) => child.name !== name));
};
/** `tree` with the file at `path` holding `text`. */
export const withText = (tree, path, text) => {
  const cut = path.lastIndexOf('/');
  const name = path.slice(cut + 1);
  return changeChildren(tree, path.slice(0, cut), (children) =>
    children.map((child) => (child.name === name && child.kind === 'file' ? { ...child, text } : child)));
};

// Selections, dialogs, states ---------------------------------------------------
export const inFolder = (folderPath) => ({ status: 'folder', folder: folderPath });
export const ROOT_SELECTED = inFolder('root');
const parentPath = (path) => path.slice(0, path.lastIndexOf('/'));
export const onFile = (file) => ({ status: 'file', file, folder: parentPath(file), target: 'file' });
export const onFolderWithFile = (folder, file) => ({ status: 'file', file, folder, target: 'folder' });

export const CLOSED = { status: 'closed' };
export const creating = (what, name = '') => ({ status: 'create', what, name });
export const deleting = (what, path) => ({ status: 'delete', what, path });

export const UNLOADED = { status: 'unloaded' };
export const loaded = ({ tree = TREE, expanded = [], selection = ROOT_SELECTED, dialog = CLOSED } = {}) =>
  ({ status: 'loaded', tree, expanded, selection, dialog });

// Events ----------------------------------------------------------------------
export const load = (tree = TREE) => ({ type: 'loaded', tree });
export const clickFolder = (path) => ({ type: 'folderClicked', path });
export const clickFile = (path) => ({ type: 'fileClicked', path });
export const clickCreate = (what) => ({ type: 'createClicked', what });
export const DELETE_CLICKED = { type: 'deleteClicked' };
export const typed = (text) => ({ type: 'typedName', text });
export const ERASED = { type: 'erasedName' };
export const CANCELLED = { type: 'cancelled' };
export const CONFIRMED = { type: 'confirmed' };
export const edited = (text) => ({ type: 'edited', text });

/** One of every event, for "ignores everything but" loops. */
export const EVERY_EVENT = [
  load(), clickFolder('root'), clickFile('root/work/hello.c'), clickCreate('file'), clickCreate('folder'),
  DELETE_CLICKED, typed('a.c'), ERASED, CANCELLED, CONFIRMED, edited('X'),
];

// Assertions ------------------------------------------------------------------
const call = (state, event) => `transition(${show(state)}, ${show(event)})`;
/** `expanded` is a set of paths: compare it sorted, so its order is free. */
const comparable = (state) =>
  state && state.status === 'loaded' && Array.isArray(state.expanded) ? { ...state, expanded: [...state.expanded].sort() } : state;

/** Frozen state and event: the reducer must never mutate its inputs. Returns the new state. */
export const expectNext = (state, event, expected, why) => {
  const [s, e] = [deepFreeze(state), deepFreeze(event)];
  const actual = transition(s, e);
  assert.deepEqual(comparable(actual), comparable(expected), `${call(s, e)} should be ${show(expected)} (expanded in any order) because ${why}; got ${show(actual)}`);
  return actual;
};
/** Ignored events return the very same state object, not a copy. */
export const expectSame = (state, event, why) => {
  const [s, e] = [deepFreeze(state), deepFreeze(event)];
  const actual = transition(s, e);
  assert.equal(actual, s, `${call(s, e)} should return the same state object because ${why}; got ${show(actual)}${actual === s ? '' : ' (a different object)'}`);
  return actual;
};
/** Rows of [event, expected state or SAME, why] applied in turn from `start`. Returns the last state. */
export const SAME = Symbol('the same state object');
export const play = (start, steps) => {
  let s = start;
  for (const [event, expected, why] of steps) s = expected === SAME ? expectSame(s, event, why) : expectNext(s, event, expected, why);
  return s;
};
