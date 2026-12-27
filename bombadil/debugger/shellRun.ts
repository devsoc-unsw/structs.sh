// What a line entered at the console's prompt should do (2c.2), as a pure
// function of the tree and the working folder. Where a client bug makes the
// page wrong (B23, B24, B26 in docs/bombadil-findings.md) this says
// what is right; the spec never types those lines.
import { childPath, nodeAt, parentOf, withFolder, withoutNode } from './filesTree.ts';
import { EMPTY_TEXT, type FolderNode, type Path, type TreeNode } from './filesWatch.ts';

export const promptOf = (cwd: Path): string => `structs.sh/${cwd} % `;

export type ShellResult = {
  /** The same object when nothing changed. */
  tree: FolderNode;
  /** Likewise. */
  cwd: Path;
  /** Exactly what is printed after the echo, newlines included as the page prints them. */
  output: string;
  /** The whole console is emptied, echo included. */
  clears: boolean;
  /** The file rm took away. */
  removed: Path | null;
};

export const isAlive = (tree: FolderNode, cwd: Path): boolean => nodeAt(tree, cwd)?.kind === 'folder';

const ROOT = 'root';

/** The node at `relative` below `cwd`, each part a child of the one before; an empty part misses (B22). */
function nodeBelow(tree: FolderNode, cwd: Path, relative: string): { node: TreeNode; path: Path } | null {
  const parts = relative.split('/');
  if (parts.includes('')) return null;
  const path = parts.reduce(childPath, cwd);
  const node = nodeAt(tree, path);
  return node && { node, path };
}

const namesIn = (folder: FolderNode): string =>
  `${folder.children
    .map((c) => c.name.trim())
    .filter((name) => name !== '')
    .join(' ')}\n`;

/** The result that changes nothing. */
const unchanged = (tree: FolderNode, cwd: Path, output = ''): ShellResult => ({ tree, cwd, output, clears: false, removed: null });

const appended = (tree: FolderNode, cwd: Path, nodes: TreeNode[]): FolderNode =>
  nodes.length === 0 ? tree : withFolder(tree, cwd, (folder) => ({ ...folder, children: [...folder.children, ...nodes] }));

function ls(tree: FolderNode, cwd: Path, arg: string): ShellResult {
  if (!isAlive(tree, cwd)) return unchanged(tree, cwd, 'ls: .: No such file or directory\n');
  const found = arg === '' ? { node: nodeAt(tree, cwd) } : nodeBelow(tree, cwd, arg);
  return unchanged(tree, cwd, found?.node?.kind === 'folder' ? namesIn(found.node) : '');
}

function mkdir(tree: FolderNode, cwd: Path, name: string): ShellResult {
  if (name === '') return unchanged(tree, cwd, 'mkdir: missing operand\n');
  if (name.includes('/')) return unchanged(tree, cwd, `mkdir: cannot create directory ${name}`);
  if (name === '__proto__') return unchanged(tree, cwd, `mkdir: cannot create directory ${name}\n`);
  const folder = nodeAt(tree, cwd);
  if (folder?.kind !== 'folder') return unchanged(tree, cwd, `mkdir: ${name}: No such file or directory\n`);
  if (folder.children.some((c) => c.name === name)) return unchanged(tree, cwd, 'failed to create a new directory, directory exists');
  return unchanged(appended(tree, cwd, [{ kind: 'folder', name, children: [] }]), cwd);
}

function touch(tree: FolderNode, cwd: Path, arg: string): ShellResult {
  if (arg === '') return unchanged(tree, cwd);
  if (arg.includes('/')) return unchanged(tree, cwd, "Unable to create file: '/' cannot exists in a file name.\n");
  const rawNames = arg.split(/\s+/).filter(Boolean);
  const folder = nodeAt(tree, cwd);
  if (folder?.kind !== 'folder') {
    return unchanged(tree, cwd, rawNames.map((name) => `touch: ${name}: No such file or directory\n`).join(''));
  }
  const output = "Unable to create file: '__proto__' is not allowed.\n".repeat(rawNames.filter((name) => name === '__proto__').length);
  const names = [...new Set(rawNames)].filter((name) => name !== '__proto__' && !folder.children.some((c) => c.name === name));
  return unchanged(appended(tree, cwd, names.map((name) => ({ kind: 'file', name, text: EMPTY_TEXT }))), cwd, output);
}

function rm(tree: FolderNode, cwd: Path, arg: string): ShellResult {
  if (arg === '') return unchanged(tree, cwd);
  const found = isAlive(tree, cwd) ? nodeBelow(tree, cwd, arg) : null;
  if (!found) return unchanged(tree, cwd, `rm: ${arg}: No such file exists\n`);
  if (found.node.kind !== 'file') return unchanged(tree, cwd, `rm: ${arg}: is not a file\n`);
  return { tree: withoutNode(tree, found.path), cwd, output: '', clears: false, removed: found.path };
}

function cd(tree: FolderNode, cwd: Path, arg: string): ShellResult {
  if (arg === '') return unchanged(tree, cwd);
  if (arg === '..') return unchanged(tree, parentOf(cwd) ?? cwd);
  if (arg === ROOT) return unchanged(tree, ROOT);
  const parts = arg.split('/').filter((part) => part !== '');
  // B26: empty parts are dropped, and `/` alone is root.
  if (parts.length === 0) return unchanged(tree, ROOT);
  const missing = unchanged(tree, cwd, `cd: ${arg}: No such file or directory\n`);
  if (!isAlive(tree, cwd)) return missing;
  const path = parts.reduce(childPath, cwd);
  const node = nodeAt(tree, path);
  if (node?.kind === 'file') return unchanged(tree, cwd, `cd: ${arg}: Not a directory\n`);
  return node ? unchanged(tree, path) : missing;
}

/** What a line entered at the prompt (without the prompt) should do. */
export function runLine(tree: FolderNode, cwd: Path, line: string): ShellResult {
  const trimmed = line.trim();
  const match = /^(\S+)(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (!match) return unchanged(tree, cwd);
  const [, verb, rest = ''] = match;
  switch (verb) {
    case 'clear':
      return rest === '' ? { ...unchanged(tree, cwd), clears: true } : unchanged(tree, cwd);
    case 'pwd':
      return unchanged(tree, cwd, rest === '' ? `/${cwd}\n` : '');
    case 'ls':
      return ls(tree, cwd, rest);
    case 'mkdir':
      return mkdir(tree, cwd, rest);
    case 'touch':
      return touch(tree, cwd, rest);
    case 'rm':
      return rm(tree, cwd, rest);
    case 'cd':
      return cd(tree, cwd, rest);
    default:
      return unchanged(tree, cwd);
  }
}
