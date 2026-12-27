// What localStorage holds of the file tree while it is full, and whether the
// last save failed, as a pure reducer (2c.1). A save fits only when it is no
// longer than what is stored, so the stored tree may lag behind the page's.
import { treeDifference } from './filesChecks.ts';
import type { FilesEvent, FilesWatch, FolderNode } from './filesWatch.ts';

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;

/** `freed`: the filler is gone, until the next save stores everything. */
export type FilesStorage =
  | { status: 'roomy' }
  | { status: 'full'; lastStored: FolderNode; saveFailed: boolean }
  | { status: 'freed'; lastStored: FolderNode; saveFailed: boolean };

export type StorageEvent =
  | { type: 'filled'; tree: FolderNode }
  | { type: 'freed' }
  /** One file manager event, and the tree now stored (null when unreadable). */
  | { type: 'worked'; event: FilesEvent; before: Loaded; after: Loaded; stored: FolderNode | null };

export const ROOMY: FilesStorage = { status: 'roomy' };

/** Whether the last save failed, so the save-failure warning should be visible. */
export const isSaveFailed = (state: FilesStorage): boolean => state.status !== 'roomy' && state.saveFailed;

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/**
 * The trees the page saves for one event, in order. Duplicate creates save
 * the same tree. Invalid names and Delete at root do not attempt a save.
 */
export function savedTrees(event: FilesEvent, before: Loaded, after: Loaded): FolderNode[] {
  if (after === before) return [];
  if (event.type === 'confirmed' && before.dialog.status === 'delete' && before.dialog.path === 'root') return [];
  if (event.type === 'confirmed' || event.type === 'shellRan' || event.type === 'edited') return [after.tree];
  return [];
}

/**
 * While full, a delete with nothing unsaved is shorter, so it must be stored;
 * otherwise the stored tree is followed when it matches the tree saved, and a
 * save that did not fit sets `saveFailed`.
 */
function afterWork(state: Extract<FilesStorage, { status: 'full' }>, event: Extract<StorageEvent, { type: 'worked' }>): FilesStorage {
  const { before, after, stored } = event;
  const saved = savedTrees(event.event, before, after);
  if (saved.length === 0) return state;
  const isDelete = event.event.type === 'confirmed' && before.dialog.status === 'delete' && after.tree !== before.tree;
  if (isDelete && treeDifference(state.lastStored, before.tree) === null) {
    return { ...state, lastStored: after.tree, saveFailed: false };
  }
  const fitted = stored && saved.findLast((tree) => treeDifference(tree, stored) === null);
  return fitted ? { ...state, lastStored: fitted, saveFailed: false } : { ...state, saveFailed: true };
}

/** The storage after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: FilesStorage, event: StorageEvent): FilesStorage {
  switch (event.type) {
    case 'filled':
      if (state.status === 'full') return state;
      return state.status === 'freed'
        ? { status: 'full', lastStored: state.lastStored, saveFailed: state.saveFailed }
        : { status: 'full', lastStored: event.tree, saveFailed: false };
    case 'freed':
      return state.status === 'full' ? { status: 'freed', lastStored: state.lastStored, saveFailed: state.saveFailed } : state;
    case 'worked':
      if (state.status === 'full') return afterWork(state, event);
      if (state.status === 'freed' && savedTrees(event.event, event.before, event.after).length > 0) return ROOMY;
      return state;
    default:
      return assertNever(event);
  }
}
