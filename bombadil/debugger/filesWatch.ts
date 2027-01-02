// The debugger's file manager as a pure reducer: the tree, which folders are
// expanded, what is selected (the open file and the folder Create puts
// things in) and the dialog open, from the clicks and keys the spec sends.
import { isForbiddenName } from './filesNames.ts';
import { childPath, isAtOrBelow, nodeAt, parentOf, withFolder, withoutNode } from './filesTree.ts';

export { nodeAt, parentOf };

/** Names joined by '/', from 'root'. */
export type Path = string;
/** `text`: any string; the live wiring passes textHash values. */
export type FileNode = { kind: 'file'; name: string; text: string };
/** `children` in stored order. */
export type FolderNode = { kind: 'folder'; name: string; children: readonly TreeNode[] };
export type TreeNode = FileNode | FolderNode;

/** Create uses folder. Selecting a folder changes the Delete target but keeps the editor open. */
export type Selection =
  | { status: 'folder'; folder: Path }
  | { status: 'file'; file: Path; folder: Path; target: 'file' | 'folder' };

export type Dialog =
  | { status: 'closed' }
  | { status: 'create'; what: 'file' | 'folder'; name: string }
  | { status: 'delete'; what: 'file' | 'folder'; path: Path };

export type FilesWatch =
  | { status: 'unloaded' }
  | { status: 'loaded'; tree: FolderNode; expanded: readonly Path[]; selection: Selection; dialog: Dialog };

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;

/**
 * `loaded`: a fresh page (collapsed, nothing selected, dialog closed).
 * `typedName` appends; `erasedName` (Backspace) drops the last code point.
 * `cancelled`: Cancel, Escape or a click outside; `confirmed`: the dialog's
 * Create or Delete button. `edited`: the open file's whole text replaced.
 * `shellRan` applies with a dialog open too.
 */
export type FilesEvent =
  | { type: 'loaded'; tree: FolderNode }
  | { type: 'folderClicked'; path: Path }
  | { type: 'fileClicked'; path: Path }
  | { type: 'createClicked'; what: 'file' | 'folder' }
  | { type: 'deleteClicked' }
  | { type: 'typedName'; text: string }
  | { type: 'erasedName' }
  | { type: 'cancelled' }
  | { type: 'confirmed' }
  | { type: 'edited'; text: string }
  /** A console command replaced the tree; `removed`: the file rm took away (2c.2). */
  | { type: 'shellRan'; tree: FolderNode; removed: Path | null };

export const NO_FILES: FilesWatch = { status: 'unloaded' };

/** A new file's text: textHash('') from editorExtractor.ts, which cannot load in Node. */
export const EMPTY_TEXT = '0:811c9dc5';

const CLOSED: Dialog = { status: 'closed' };
const ROOT_SELECTED: Selection = { status: 'folder', folder: 'root' };

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/** The folder Create would use. */
export function createFolder(selection: Selection): Path {
  return selection.folder;
}

export type CreateOutcome = 'creates' | 'exists' | 'blank' | 'invalid' | 'nowhere';

/** What the create dialog's Create button would do, or null when no create dialog is open. */
export function createOutcome(state: FilesWatch): CreateOutcome | null {
  if (state.status !== 'loaded' || state.dialog.status !== 'create') return null;
  const { name } = state.dialog;
  if (name.trim() === '') return 'blank';
  if (isForbiddenName(name) || name.includes('/')) return 'invalid';
  const folder = nodeAt(state.tree, createFolder(state.selection));
  if (folder?.kind !== 'folder') return 'nowhere';
  return folder.children.some((c) => c.name === name) ? 'exists' : 'creates';
}

/** Both expanding and collapsing select the folder. */
function selectFolder(selection: Selection, folder: Path): Selection {
  switch (selection.status) {
    case 'folder':
      return { status: 'folder', folder };
    case 'file':
      return { ...selection, folder, target: 'folder' };
    default:
      return assertNever(selection);
  }
}

function onFolderClicked(state: Loaded, path: Path): Loaded {
  if (nodeAt(state.tree, path)?.kind !== 'folder') return state;
  const expanded = state.expanded.includes(path)
    ? state.expanded.filter((p) => !isAtOrBelow(p, path))
    : [...state.expanded, path];
  return { ...state, expanded, selection: selectFolder(state.selection, path) };
}

function onFileClicked(state: Loaded, path: Path): Loaded {
  const folder = parentOf(path);
  if (folder === null || nodeAt(state.tree, path)?.kind !== 'file') return state;
  const { selection } = state;
  if (selection.status === 'file' && selection.target === 'file' && selection.file === path) return state;
  return { ...state, selection: { status: 'file', file: path, folder, target: 'file' } };
}

function onCreate(state: Loaded, dialog: Extract<Dialog, { status: 'create' }>): Loaded {
  const outcome = createOutcome(state);
  if (outcome === 'blank' || outcome === 'invalid') return state;
  if (outcome !== 'creates') return { ...state, dialog: CLOSED };
  const folderPath = createFolder(state.selection);
  const node: TreeNode =
    dialog.what === 'file' ? { kind: 'file', name: dialog.name, text: EMPTY_TEXT } : { kind: 'folder', name: dialog.name, children: [] };
  const tree = withFolder(state.tree, folderPath, (folder) => ({ ...folder, children: [...folder.children, node] }));
  return { ...state, tree, dialog: CLOSED };
}

export function folderSelected(selection: Selection): boolean {
  return selection.status === 'folder' || selection.target === 'folder';
}

function deleteDialog(selection: Selection): Extract<Dialog, { status: 'delete' }> {
  return selection.status === 'file' && selection.target === 'file'
    ? { status: 'delete', what: 'file', path: selection.file }
    : { status: 'delete', what: 'folder', path: selection.folder };
}

function onDelete(state: Loaded, { path, what }: Extract<Dialog, { status: 'delete' }>): Loaded {
  if (path === 'root') return { ...state, dialog: CLOSED };
  const { selection } = state;
  const keepOpen = what === 'folder' && selection.status === 'file' && !isAtOrBelow(selection.file, path);
  return {
    ...state,
    tree: withoutNode(state.tree, path),
    expanded: what === 'folder' ? state.expanded.filter((p) => !isAtOrBelow(p, path)) : state.expanded,
    selection: keepOpen ? selectFolder(selection, 'root') : ROOT_SELECTED,
    dialog: CLOSED,
  };
}

function onConfirmed(state: Loaded): Loaded {
  const { dialog } = state;
  switch (dialog.status) {
    case 'closed':
      return state;
    case 'create':
      return onCreate(state, dialog);
    case 'delete':
      return onDelete(state, dialog);
    default:
      return assertNever(dialog);
  }
}

/** The name typed so far changed by `change`; ignored outside a create dialog. */
function withName(state: Loaded, change: (name: string) => string): Loaded {
  if (state.dialog.status !== 'create') return state;
  const name = change(state.dialog.name);
  return name === state.dialog.name ? state : { ...state, dialog: { ...state.dialog, name } };
}

function onEdited(state: Loaded, text: string): Loaded {
  const { selection } = state;
  if (selection.status !== 'file') return state;
  const file = nodeAt(state.tree, selection.file);
  if (file?.kind !== 'file' || file.text === text) return state;
  const tree = withFolder(state.tree, parentOf(selection.file) ?? '', (folder) => ({
    ...folder,
    children: folder.children.map((c) => (c === file ? { ...file, text } : c)),
  }));
  return { ...state, tree };
}

/** rm of the open file clears selection back to root, as Delete does. */
function onShellRan(state: Loaded, tree: FolderNode, removed: Path | null): Loaded {
  if (tree === state.tree) return state;
  const { selection } = state;
  const deleted = selection.status === 'file' && selection.file === removed;
  return { ...state, tree, selection: deleted ? ROOT_SELECTED : selection };
}

const fresh = (tree: FolderNode): Loaded => ({ status: 'loaded', tree, expanded: [], selection: ROOT_SELECTED, dialog: CLOSED });

/** Events a modal dialog blocks. */
const PAGE_EVENTS: readonly FilesEvent['type'][] = ['folderClicked', 'fileClicked', 'createClicked', 'deleteClicked', 'edited'];

function onLoaded(state: Loaded, event: Exclude<FilesEvent, { type: 'loaded' }>): Loaded {
  if (PAGE_EVENTS.includes(event.type) && state.dialog.status !== 'closed') return state;
  switch (event.type) {
    case 'folderClicked':
      return onFolderClicked(state, event.path);
    case 'fileClicked':
      return onFileClicked(state, event.path);
    case 'createClicked':
      return { ...state, dialog: { status: 'create', what: event.what, name: '' } };
    case 'deleteClicked':
      return { ...state, dialog: deleteDialog(state.selection) };
    case 'typedName':
      return withName(state, (name) => name + event.text);
    case 'erasedName':
      return withName(state, (name) => Array.from(name).slice(0, -1).join(''));
    case 'cancelled':
      return state.dialog.status === 'closed' ? state : { ...state, dialog: CLOSED };
    case 'confirmed':
      return onConfirmed(state);
    case 'edited':
      return onEdited(state, event.text);
    case 'shellRan':
      return onShellRan(state, event.tree, event.removed);
    default:
      return assertNever(event);
  }
}

/** The watch after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: FilesWatch, event: FilesEvent): FilesWatch {
  if (event.type === 'loaded') return fresh(event.tree);
  switch (state.status) {
    case 'unloaded':
      return state;
    case 'loaded':
      return onLoaded(state, event);
    default:
      return assertNever(state);
  }
}

/** The open file's text, or null unless a file is open (not deleted). */
export function openText(state: FilesWatch): string | null {
  if (state.status !== 'loaded' || state.selection.status !== 'file') return null;
  const file = nodeAt(state.tree, state.selection.file);
  return file?.kind === 'file' ? file.text : null;
}

export type Row = { path: Path; name: string; kind: 'file' | 'folder'; depth: number; open: boolean };

/** The rows the tree pane shows, top to bottom. */
export function visibleRows(state: FilesWatch): readonly Row[] {
  if (state.status === 'unloaded') return [];
  const { selection, expanded } = state;
  const highlighted = selection.status === 'file' ? selection.file : null;
  const rows: Row[] = [];
  const visit = (node: TreeNode, path: Path, depth: number) => {
    rows.push({ path, name: node.name, kind: node.kind, depth, open: node.kind === 'file' && path === highlighted });
    if (node.kind === 'folder' && expanded.includes(path)) {
      for (const child of node.children) visit(child, childPath(path, child.name), depth + 1);
    }
  };
  visit(state.tree, state.tree.name, 0);
  return rows;
}
