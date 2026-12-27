// Checks for the debugger's file manager against filesWatch.ts: the stored
// `fileSystem` value read into a tree, and the first difference between the
// model and the stored tree, the rows shown or the dialog shown. Pure, so it
// is unit tested in Node. Every message names the path, the expected and the
// actual value.
import type { Dialog, FileNode, FolderNode, Path, Row, Selection, TreeNode } from './filesWatch.ts';

/** Longest value quoted in a message, so a whole file's data does not flood the trace. */
const MAX_SHOWN = 120;

const show = (value: unknown): string => {
  const text = value === undefined ? 'undefined' : JSON.stringify(value);
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}…` : text;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

type Read<T> = { node: T } | { problem: string };

/** One stored node under `parent` (null for root), keyed by `key`. */
function readNode(raw: unknown, key: string, parent: Path | null, hash: (data: string) => string): Read<TreeNode> {
  const path = parent === null ? 'root' : `${parent}/${key}`;
  if (!isRecord(raw)) return { problem: `${path}: expected an object, got ${show(raw)}` };
  const { type, name } = raw;
  if (type !== 'dir' && type !== 'file') return { problem: `${path}: expected type "dir" or "file", got ${show(type)}` };
  if (typeof name !== 'string' || name === '' || name.includes('/')) {
    return { problem: `${path}: expected a name, not empty and without "/", got ${show(name)}` };
  }
  if (parent === null) {
    if (type !== 'dir' || name !== 'root' || raw.path !== 'root') {
      return { problem: `root: expected a dir called "root" with path "root", got ${show(type)} ${show(name)} with path ${show(raw.path)}` };
    }
    if (raw.parentPath !== undefined && raw.parentPath !== null) {
      return { problem: `root: expected no parentPath, got ${show(raw.parentPath)}` };
    }
  } else {
    if (name !== key) return { problem: `${path}: expected name ${show(key)} (its key), got ${show(name)}` };
    if (raw.path !== path) return { problem: `${path}: expected path ${show(path)}, got ${show(raw.path)}` };
    if (raw.parentPath !== parent) return { problem: `${path}: expected parentPath ${show(parent)}, got ${show(raw.parentPath)}` };
  }
  return type === 'dir' ? readFolder(raw, name, path, hash) : readFile(raw, name, path, hash);
}

function readFolder(raw: Record<string, unknown>, name: string, path: Path, hash: (data: string) => string): Read<FolderNode> {
  // B18: typing with no file open must never add data to a folder.
  if (Object.hasOwn(raw, 'data')) return { problem: `${path}: expected a folder without data, got data ${show(raw.data)}` };
  if (!isRecord(raw.children)) return { problem: `${path}: expected a children object, got ${show(raw.children)}` };
  const children: TreeNode[] = [];
  for (const [key, value] of Object.entries(raw.children)) {
    const read = readNode(value, key, path, hash);
    if ('problem' in read) return read;
    children.push(read.node);
  }
  return { node: { kind: 'folder', name, children } };
}

function readFile(raw: Record<string, unknown>, name: string, path: Path, hash: (data: string) => string): Read<FileNode> {
  if (Object.hasOwn(raw, 'children')) return { problem: `${path}: expected a file without children, got children ${show(raw.children)}` };
  if (typeof raw.data !== 'string') return { problem: `${path}: expected string data, got ${show(raw.data)}` };
  return { node: { kind: 'file', name, text: hash(raw.data) } };
}

/** Reads a stored `fileSystem` value (already JSON.parsed, or anything) into a tree, or says what is broken. `hash` maps a file's data to its text. */
export function readTree(value: unknown, hash: (data: string) => string): { tree: FolderNode } | { problem: string } {
  const read = readNode(value, 'root', null, hash);
  if ('problem' in read) return read;
  return read.node.kind === 'folder' ? { tree: read.node } : { problem: 'root: expected a folder, got a file' };
}

const describeNode = (node: TreeNode): string => `${node.kind} ${show(node.name)}`;

/** The first difference between two folders at `path`, depth first, or null. */
function folderDifference(expected: FolderNode, actual: FolderNode, path: Path): string | null {
  const count = Math.max(expected.children.length, actual.children.length);
  for (let i = 0; i < count; i += 1) {
    const e = expected.children[i];
    const a = actual.children[i];
    const where = `${path}: item ${i + 1}`;
    if (!e || !a) {
      const items = `${expected.children.length} items expected, ${actual.children.length} found`;
      return e ? `${where}: expected ${describeNode(e)}, got nothing (${items})` : `${where}: expected nothing, got ${describeNode(a)} (${items})`;
    }
    if (e.name !== a.name || e.kind !== a.kind) return `${where}: expected ${describeNode(e)}, got ${describeNode(a)}`;
    if (e.kind === 'file' && a.kind === 'file' && e.text !== a.text) {
      return `${path}/${e.name}: expected text ${show(e.text)}, got ${show(a.text)}`;
    }
    if (e.kind === 'folder' && a.kind === 'folder') {
      const below = folderDifference(e, a, `${path}/${e.name}`);
      if (below !== null) return below;
    }
  }
  return null;
}

/** The first difference between two trees, or null. Order counts. */
export function treeDifference(expected: FolderNode, actual: FolderNode): string | null {
  if (expected.name !== actual.name) return `root: expected folder ${show(expected.name)}, got ${show(actual.name)}`;
  return folderDifference(expected, actual, expected.name);
}

export type ShownRow = { name: string; kind: 'file' | 'folder'; depth: number; open: boolean };

const describeRow = (row: ShownRow): string => `${row.kind} ${show(row.name)} at depth ${row.depth}${row.open ? ', open' : ''}`;

/** The first difference between the rows expected and shown, or null. */
export function rowsDifference(expected: readonly Row[], shown: readonly ShownRow[]): string | null {
  const count = Math.max(expected.length, shown.length);
  for (let i = 0; i < count; i += 1) {
    const e = expected[i];
    const s = shown[i];
    const where = `row ${i + 1}${e ? ` (${e.path})` : ''}`;
    if (!e || !s) {
      const rows = `${expected.length} rows expected, ${shown.length} shown`;
      return e ? `${where}: expected ${describeRow(e)}, got nothing (${rows})` : `${where}: expected nothing, got ${describeRow(s)} (${rows})`;
    }
    if (e.name !== s.name || e.kind !== s.kind || e.depth !== s.depth || e.open !== s.open) {
      return `${where}: expected ${describeRow(e)}, got ${describeRow(s)}`;
    }
  }
  return null;
}

/** Only an open file can be edited, even if a folder is selected for Delete. */
export function editorAccessProblem(selection: Selection, readOnly: boolean): string | null {
  if (selection.status === 'file') return readOnly ? `editor: expected ${selection.file} to be editable, got read-only` : null;
  return readOnly ? null : 'editor: expected read-only with no file open, got editable';
}

export type ShownDialog =
  | { status: 'none' }
  | { status: 'create'; what: 'file' | 'folder'; name: string; confirmDisabled: boolean }
  | { status: 'delete'; title: string }
  | { status: 'unknown'; title: string };

function describeDialog(dialog: ShownDialog): string {
  switch (dialog.status) {
    case 'none':
      return 'no dialog';
    case 'create':
      return `the create ${dialog.what} dialog with name ${show(dialog.name)} and Create ${dialog.confirmDisabled ? 'disabled' : 'enabled'}`;
    case 'delete':
      return `the delete dialog titled ${show(dialog.title)}`;
    case 'unknown':
      return `a dialog titled ${show(dialog.title)}`;
    default:
      return dialog satisfies never;
  }
}

/** Whether the dialog shown is the one the model has open: right kind, the name typed, Create disabled exactly while the name is blank. Null when right. */
export function dialogProblem(expected: Dialog, shown: ShownDialog): string | null {
  switch (expected.status) {
    case 'closed':
      return shown.status === 'none' ? null : `expected no dialog, got ${describeDialog(shown)}`;
    case 'delete': {
      const name = expected.path.slice(expected.path.lastIndexOf('/') + 1);
      const title = expected.path === 'root' ? 'Nothing selected to delete' : `Are you sure you want to delete ${expected.what} "${name}"?`;
      return shown.status === 'delete' && shown.title === title ? null : `expected ${show(title)}, got ${describeDialog(shown)}`;
    }
    case 'create': {
      const blank = expected.name.trim() === '';
      const right =
        shown.status === 'create' && shown.what === expected.what && shown.name === expected.name && shown.confirmDisabled === blank;
      if (right) return null;
      const wanted = `the create ${expected.what} dialog with name ${show(expected.name)} and Create ${blank ? 'disabled' : 'enabled'}`;
      return `expected ${wanted}, got ${describeDialog(shown)}`;
    }
    default:
      return expected satisfies never;
  }
}

export type StorageWatch = { status: 'roomy' } | { status: 'full'; lastStored: FolderNode };

/** The stored tree is the model's; while full it may instead be exactly the last one stored. */
export function storedProblem(watch: StorageWatch, expected: FolderNode, stored: FolderNode): string | null {
  const difference = treeDifference(expected, stored);
  if (difference === null) return null;
  if (watch.status === 'roomy') return `stored tree is not the model's: ${difference}`;
  const fromLast = treeDifference(watch.lastStored, stored);
  if (fromLast === null) return null;
  return `storage is full and the stored tree is neither the model's (${difference}) nor the last one stored (${fromLast})`;
}

/** Whether the save-failure warning alert matches the last save outcome. Null when right. */
export function saveWarningProblem(expectedFailed: boolean, shown: boolean): string | null {
  if (expectedFailed === shown) return null;
  return expectedFailed
    ? 'save warning: expected after a failed save, missing'
    : 'save warning: expected hidden when the last save succeeded, shown';
}
