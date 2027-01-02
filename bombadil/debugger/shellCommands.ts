// The lines the console spec (2c.2) types at the prompt, built from the
// model, and the few it never enters (isGated). shellRun.ts says what each
// should do. Pure.
import { nodeAt, parentOf } from './filesTree.ts';
import { isDigitsOnly, NAME_PIECES } from './filesNames.ts';
import { EMPTY_TEXT, type FolderNode, type Path, type TreeNode } from './filesWatch.ts';
import { isAlive, parseLine } from './shellRun.ts';

/** Whether a line would make an item with a digits-only name, whose place in the tree the model does not follow. */
export function isGated(line: string): boolean {
  const { verb, arg } = parseLine(line);
  // mkdir judges each name on its own; a `/` anywhere stops the whole touch.
  if (verb === 'mkdir') return arg.split(/\s+/).some(isDigitsOnly);
  return verb === 'touch' && !arg.includes('/') && arg.split(/\s+/).some(isDigitsOnly);
}

export type CommandKind =
  | 'mkdir'
  | 'mkdirTwo'
  | 'mkdirTaken'
  /** A `/` in the name: refused with a message. */
  | 'mkdirSlash'
  /** mkdir and touch with spaces before them, or more than one before a name. */
  | 'makeSpaced'
  /** mkdir, touch or rm alone. */
  | 'noOperand'
  | 'touch'
  | 'touchTwo'
  | 'touchTaken'
  /** A `/` in the name: refused with a message. */
  | 'touchSlash'
  /** An existing file that holds text, which touch must keep. */
  | 'touchFilled'
  | 'rm'
  | 'rmInFolder'
  | 'rmOpenFile'
  | 'rmSpaced'
  /** Empty parts in the path of a file. */
  | 'rmSlashes'
  | 'rmFolder'
  | 'rmMissing'
  | 'cd'
  /** Two folders or more below root, so `cd ..` does not end in root. */
  | 'cdDeep'
  | 'cdUp'
  | 'cdRoot'
  | 'cdFile'
  | 'cdMissing'
  /** cd alone. */
  | 'cdHome'
  | 'cdSpaced'
  /** Empty parts in the path of a folder. */
  | 'cdSlashes'
  | 'ls'
  | 'lsFolder'
  | 'lsFile'
  | 'lsMissing'
  | 'lsOptions'
  /** ls, pwd and clear with spaces around them. */
  | 'spaced'
  | 'pwd'
  | 'clear'
  | 'unknown'
  /** A word that only starts with a command. */
  | 'almost'
  | 'blank';

const UNKNOWN = ['foo', 'cat hello.c', 'CD work'];
const ALMOST = ['lsfoo', 'mkdirx', 'touchy a.c', 'rmdir work', 'cdwork', 'pwdx'];
const MISSING = ['nope.c', 'ghost'];
/** Folders below cwd this deep are named in paths. */
const MAX_DEPTH = 2;

/** Every item below `folder` (at `path`) up to MAX_DEPTH, with its path relative to it. */
function itemsBelow(folder: FolderNode, depth = 1, prefix = ''): { relative: string; node: TreeNode }[] {
  return folder.children.flatMap((node) => {
    const relative = prefix + node.name;
    const below = node.kind === 'folder' && depth < MAX_DEPTH ? itemsBelow(node, depth + 1, `${relative}/`) : [];
    return [{ relative, node }, ...below];
  });
}

/** A plain name: no spaces around it, so the line holds it as it is. */
const isPlain = (name: string): boolean => name !== '' && name.trim() === name;

/** A command with its argument, oddly spaced. */
const spaced = (verb: string, arg: string): string[] => [`${verb}  ${arg}`, ` ${verb} ${arg} `];

/** The same path with empty parts in it. */
const slashed = (path: string): string[] => [`${path}/`, `//${path}`, ...(path.includes('/') ? [path.replace('/', '//')] : [])];

/**
 * The lines worth typing, by what they should do or how they are typed, none of them gated.
 * `openFile`: the file open in the pane, or null.
 */
export function shellCommands(tree: FolderNode, cwd: Path, openFile: Path | null): Record<CommandKind, string[]> {
  const folder = nodeAt(tree, cwd);
  const alive = isAlive(tree, cwd);
  const items = folder?.kind === 'folder' ? itemsBelow(folder) : [];
  const here = items.filter((item) => !item.relative.includes('/'));
  const taken = here.map((item) => item.node.name).filter(isPlain);
  const filled = here.filter(({ node }) => node.kind === 'file' && node.text !== EMPTY_TEXT).map(({ node }) => node.name);
  const fresh = NAME_PIECES.filter((name) => isPlain(name) && !name.includes('/') && !taken.includes(name));
  const single = fresh.filter((name) => !/\s/.test(name));
  const files = items.filter((item) => item.node.kind === 'file' && item.relative.split('/').every(isPlain)).map((item) => item.relative);
  const folders = items.filter((item) => item.node.kind === 'folder' && item.relative.split('/').every(isPlain)).map((item) => item.relative);
  const rootFiles = tree.children.filter((c) => c.kind === 'file' && isPlain(c.name)).map((c) => c.name);
  const sampleFile = files[0] ?? rootFiles[0] ?? null;
  const open = openFile?.startsWith(`${cwd}/`) ? openFile.slice(cwd.length + 1) : null;
  const isDeep = (path: string): boolean => cwd !== 'root' || path.includes('/');
  // These two operands navigate even if a child has the same name.
  const isChild = (path: string): boolean => path !== 'root' && path !== '..';
  const childFolders = folders.filter(isChild);
  const childFiles = files.filter(isChild);
  const parent = parentOf(cwd) ?? cwd;
  const above = ['/', 'root', ...(isAlive(tree, parent) ? ['..', '../'] : [])];
  const ok = (lines: string[]): string[] => lines.filter((line) => !isGated(line));
  const extraRmMissing = [
    ...(sampleFile ? [`${MISSING[1]}/${sampleFile}`, `${sampleFile}/x`, ...(cwd !== 'root' ? [`../${sampleFile}`] : [])] : []),
    ...(!alive ? rootFiles : []),
  ];
  const extraCdMissing = sampleFile ? [`${MISSING[1]}/${sampleFile}`, `../${sampleFile}`] : [];
  return {
    mkdir: ok(single.map((name) => `mkdir ${name}`)),
    mkdirTwo: ok([...fresh.filter((name) => /\s/.test(name)), ...single.slice(1).map((name, i) => `${single[i]} ${name}`)].map((names) => `mkdir ${names}`)),
    mkdirTaken: ok(taken.filter((name) => !/\s/.test(name)).map((name) => `mkdir ${name}`)),
    mkdirSlash: ok(['a/b', '/x', ...folders.filter((path) => !/\s/.test(path)).map((path) => `${path}/x`)].map((name) => `mkdir ${name}`)),
    makeSpaced: ok([...single.flatMap((name) => spaced('mkdir', name)), ...single.flatMap((name) => spaced('touch', name))]),
    noOperand: ok(['mkdir', 'touch', 'rm', 'mkdir ', 'touch  ', ' rm']),
    touch: ok(single.map((name) => `touch ${name}`)),
    touchTwo: ok([...fresh.filter((name) => /\s/.test(name)), ...single.slice(1).map((name, i) => `${single[i]} ${name}`)].map((names) => `touch ${names}`)),
    touchTaken: ok(taken.filter((name) => !/\s/.test(name)).map((name) => `touch ${name}`)),
    touchSlash: ok(single.slice(0, 1).map((name) => `touch ${MISSING[1]}/${name}`)),
    touchFilled: ok(filled.filter((name) => isPlain(name) && !/\s/.test(name)).map((name) => `touch ${name}`)),
    rm: ok(files.filter((path) => !path.includes('/')).map((path) => `rm ${path}`)),
    rmInFolder: ok(files.filter((path) => path.includes('/')).map((path) => `rm ${path}`)),
    rmOpenFile: ok(open !== null && files.includes(open) ? [`rm ${open}`] : []),
    rmSpaced: ok(files.flatMap((path) => spaced('rm', path))),
    rmSlashes: ok(files.flatMap(slashed).map((path) => `rm ${path}`)),
    rmFolder: ok(['/', ...folders, ...folders.map((path) => `${path}/`)].map((path) => `rm ${path}`)),
    rmMissing: ok([...MISSING, ...folders.map((path) => `${path}/${MISSING[0]}`), ...extraRmMissing].map((path) => `rm ${path}`)),
    cd: ok(childFolders.filter((path) => !isDeep(path)).map((path) => `cd ${path}`)),
    cdDeep: ok(childFolders.filter(isDeep).map((path) => `cd ${path}`)),
    cdUp: ok(['cd ..']),
    cdRoot: ok(['cd root']),
    cdFile: ok(childFiles.map((path) => `cd ${path}`)),
    cdMissing: ok([...MISSING, ...folders.flatMap((path) => [`${path}/${MISSING[1]}`, `../${path}`]), ...extraCdMissing].map((path) => `cd ${path}`)),
    cdHome: ok(['cd', 'cd  ', ' cd']),
    cdSpaced: ok(childFolders.flatMap((path) => spaced('cd', path))),
    cdSlashes: ok(childFolders.flatMap(slashed).map((path) => `cd ${path}`)),
    ls: ok(['ls']),
    lsFolder: ok([...above, ...childFolders.flatMap((path) => [path, ...slashed(path)])].map((path) => `ls ${path}`)),
    lsFile: ok(childFiles.flatMap((path) => [path, ...slashed(path)]).map((path) => `ls ${path}`)),
    lsMissing: ok([...MISSING, `${MISSING[1]}/`, ...folders.map((path) => `${path}/${MISSING[0]}`)].map((path) => `ls ${path}`)),
    lsOptions: ok(['ls -l', 'ls -la', ...childFolders.map((path) => `ls -l ${path}`)]),
    spaced: ok([' ls', 'ls  ', '  pwd', ' clear ']),
    pwd: ok(['pwd']),
    clear: ok(['clear']),
    unknown: ok(UNKNOWN),
    almost: ok(ALMOST),
    blank: ok(['', '   ']),
  };
}
