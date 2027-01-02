// What a line entered at the console's prompt should do (2c.2), as a pure
// function of the tree and the working folder.
import { isForbiddenName } from './filesNames.ts';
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

/** The line's first word and what follows it, without the spaces around either; '' for none. */
export function parseLine(line: string): { verb: string; arg: string } {
  const [, verb = '', arg = ''] = /^(\S*)\s*([\s\S]*)$/.exec(line.trim()) ?? [];
  return { verb, arg };
}

/** The parts of a path, the empty ones dropped (`/work//sub/`). */
const partsOf = (path: string): string[] => path.split('/').filter((part) => part !== '');

/**
 * The folder or file cd and ls name: `/` and `root` are the root folder, `..`
 * alone the parent (root's is root), and anything else is below `cwd`, each
 * part a child of the one before.
 */
function pathNamed(cwd: Path, arg: string): Path {
  const parts = partsOf(arg);
  const only = parts.length === 1 ? parts[0] : null;
  if (parts.length === 0 || only === ROOT) return ROOT;
  if (only === '..') return parentOf(cwd) ?? cwd;
  return parts.reduce(childPath, cwd);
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

/** Lists a folder, or names a file as typed. Leading options (`-la`) are ignored. */
function ls(tree: FolderNode, cwd: Path, rest: string): ShellResult {
  const arg = rest.replace(/^(?:-\S*(?:\s+|$))+/, '');
  const node = nodeAt(tree, arg === '' ? cwd : pathNamed(cwd, arg));
  if (node?.kind === 'folder') return unchanged(tree, cwd, namesIn(node));
  // A deleted working folder may have a file in its place.
  if (node === null || arg === '') return unchanged(tree, cwd, `ls: ${arg || '.'}: No such file or directory\n`);
  return unchanged(tree, cwd, `${arg}\n`);
}

/** Makes or refuses each name on its own, in order. */
function mkdir(tree: FolderNode, cwd: Path, arg: string): ShellResult {
  const names = arg.split(/\s+/).filter(Boolean);
  if (names.length === 0) return unchanged(tree, cwd, 'mkdir: missing operand\n');
  const folder = nodeAt(tree, cwd);
  const existing = folder?.kind === 'folder' ? new Set(folder.children.map((c) => c.name)) : null;
  const created: TreeNode[] = [];
  let output = '';
  for (const name of names) {
    if (name.includes('/') || isForbiddenName(name)) output += `mkdir: cannot create directory ${name}\n`;
    else if (existing === null) output += `mkdir: ${name}: No such file or directory\n`;
    else if (existing.has(name)) output += `mkdir: ${name}: File exists\n`;
    else {
      existing.add(name);
      created.push({ kind: 'folder', name, children: [] });
    }
  }
  return unchanged(appended(tree, cwd, created), cwd, output);
}

function touch(tree: FolderNode, cwd: Path, arg: string): ShellResult {
  if (arg === '') return unchanged(tree, cwd, 'touch: missing operand\n');
  if (arg.includes('/')) return unchanged(tree, cwd, "Unable to create file: '/' cannot exists in a file name.\n");
  const rawNames = arg.split(/\s+/).filter(Boolean);
  const folder = nodeAt(tree, cwd);
  if (folder?.kind !== 'folder') {
    return unchanged(tree, cwd, rawNames.map((name) => `touch: ${name}: No such file or directory\n`).join(''));
  }
  const output = rawNames.filter(isForbiddenName).map((name) => `Unable to create file: '${name}' is not allowed.\n`).join('');
  const names = [...new Set(rawNames)].filter((name) => !isForbiddenName(name) && !folder.children.some((c) => c.name === name));
  return unchanged(appended(tree, cwd, names.map((name) => ({ kind: 'file', name, text: EMPTY_TEXT }))), cwd, output);
}

/** Always below the working folder: `..` and `root` are only items of that name, but `/` is the root folder. */
function rm(tree: FolderNode, cwd: Path, arg: string): ShellResult {
  if (arg === '') return unchanged(tree, cwd, 'rm: missing operand\n');
  const parts = partsOf(arg);
  const path = parts.length === 0 ? ROOT : parts.reduce(childPath, cwd);
  const node = nodeAt(tree, path);
  if (node === null) return unchanged(tree, cwd, `rm: ${arg}: No such file exists\n`);
  if (node.kind !== 'file') return unchanged(tree, cwd, `rm: ${arg}: is not a file\n`);
  return { tree: withoutNode(tree, path), cwd, output: '', clears: false, removed: path };
}

function cd(tree: FolderNode, cwd: Path, arg: string): ShellResult {
  const path = pathNamed(cwd, arg);
  // Upwards always works, also out of a deleted folder into another.
  if (path === ROOT || path === parentOf(cwd)) return unchanged(tree, path);
  const node = nodeAt(tree, path);
  if (node?.kind === 'folder') return unchanged(tree, path);
  return unchanged(tree, cwd, `cd: ${arg}: ${node ? 'Not a directory' : 'No such file or directory'}\n`);
}

/** What a line entered at the prompt (without the prompt) should do. */
export function runLine(tree: FolderNode, cwd: Path, line: string): ShellResult {
  const { verb, arg } = parseLine(line);
  switch (verb) {
    case '':
      return unchanged(tree, cwd);
    case 'clear':
      return arg === '' ? { ...unchanged(tree, cwd), clears: true } : unchanged(tree, cwd, 'clear: too many arguments\n');
    case 'pwd':
      return unchanged(tree, cwd, arg === '' ? `/${cwd}\n` : 'pwd: too many arguments\n');
    case 'ls':
      return ls(tree, cwd, arg);
    case 'mkdir':
      return mkdir(tree, cwd, arg);
    case 'touch':
      return touch(tree, cwd, arg);
    case 'rm':
      return rm(tree, cwd, arg);
    case 'cd':
      return cd(tree, cwd, arg);
    default:
      return unchanged(tree, cwd, `${verb}: command not found\n`);
  }
}
