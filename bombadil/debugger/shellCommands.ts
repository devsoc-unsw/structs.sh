// The lines the console spec (2c.2) types at the prompt, built from the
// model, and the lines it never enters because the page gets them wrong
// (docs/bombadil-findings.md). The gates live here, in the generator only;
// shellRun.ts says what is right. Pure.
import { nodeAt } from './filesTree.ts';
import { isForbiddenName, NAME_PIECES } from './filesNames.ts';
import { EMPTY_TEXT, type FolderNode, type Path, type TreeNode } from './filesWatch.ts';
import { isAlive, runLine } from './shellRun.ts';

/** The verbs the page recognises by their first letters, in the order it tries them (B23). */
const PAGE_VERBS = ['ls', 'mkdir', 'cd', 'touch', 'rm'] as const;

/** Whether a line does anything at all in the model. */
const doesSomething = (tree: FolderNode, cwd: Path, line: string): boolean => {
  const result = runLine(tree, cwd, line);
  return result.tree !== tree || result.cwd !== cwd || result.output !== '' || result.clears;
};

/** Whether the page gets this line wrong, so the spec never enters it. */
export function isGated(tree: FolderNode, cwd: Path, line: string): boolean {
  const trimmed = line.trim();
  // B28: the page does not trim the start of the line, so a command after a space does nothing.
  if (line.trimStart() !== line && doesSomething(tree, cwd, line)) return true;
  if (trimmed === 'clear' || trimmed === 'pwd') return false;
  const verb = PAGE_VERBS.find((v) => trimmed.startsWith(v));
  if (verb === undefined) return false;
  // B23: any line starting with a verb is that verb, and what follows `verb ` is taken literally.
  if (verb === 'ls') return trimmed !== 'ls';
  const arg = trimmed.slice(verb.length + 1);
  if (!trimmed.startsWith(`${verb} `) || arg === '' || arg.trimStart() !== arg) return true;
  switch (verb) {
    case 'mkdir':
      // '/' is refused without a trailing newline (B24).
      return arg.includes('/') || isForbiddenName(arg);
    case 'touch':
      return !arg.includes('/') && arg.split(/\s+/).some(isForbiddenName);
    case 'rm':
    case 'cd':
      // B26: findNodeByPath drops empty path segments; cd keeps slashes as typed.
      return arg.split('/').includes('');
    default:
      return verb satisfies never;
  }
}

export type CommandKind =
  | 'mkdir'
  | 'mkdirTaken'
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
  | 'rmFolder'
  | 'rmMissing'
  | 'cd'
  /** Two folders or more below root, so `cd ..` does not end in root. */
  | 'cdDeep'
  | 'cdUp'
  | 'cdRoot'
  | 'cdFile'
  | 'cdMissing'
  | 'ls'
  | 'pwd'
  | 'clear'
  | 'unknown'
  | 'blank';

const UNKNOWN = ['foo', 'cat hello.c', 'CD work'];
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

/**
 * The lines worth typing, by what they should do, none of them gated.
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
  const ok = (lines: string[]): string[] => lines.filter((line) => !isGated(tree, cwd, line));
  const extraRmMissing = [
    ...(sampleFile ? [`${MISSING[1]}/${sampleFile}`, `${sampleFile}/x`, ...(cwd !== 'root' ? [`../${sampleFile}`] : [])] : []),
    ...(!alive ? rootFiles : []),
  ];
  const extraCdMissing = sampleFile ? [`${MISSING[1]}/${sampleFile}`, `../${sampleFile}`] : [];
  return {
    mkdir: ok(fresh.map((name) => `mkdir ${name}`)),
    mkdirTaken: ok(taken.map((name) => `mkdir ${name}`)),
    touch: ok(single.map((name) => `touch ${name}`)),
    touchTwo: ok([...fresh.filter((name) => /\s/.test(name)), ...single.slice(1).map((name, i) => `${single[i]} ${name}`)].map((names) => `touch ${names}`)),
    touchTaken: ok(taken.filter((name) => !/\s/.test(name)).map((name) => `touch ${name}`)),
    touchSlash: ok(single.slice(0, 1).map((name) => `touch ${MISSING[1]}/${name}`)),
    touchFilled: ok(filled.filter((name) => isPlain(name) && !/\s/.test(name)).map((name) => `touch ${name}`)),
    rm: ok(files.filter((path) => !path.includes('/')).map((path) => `rm ${path}`)),
    rmInFolder: ok(files.filter((path) => path.includes('/')).map((path) => `rm ${path}`)),
    rmOpenFile: ok(open !== null && files.includes(open) ? [`rm ${open}`] : []),
    rmFolder: ok(folders.map((path) => `rm ${path}`)),
    rmMissing: ok([...MISSING, ...folders.map((path) => `${path}/${MISSING[0]}`), ...extraRmMissing].map((path) => `rm ${path}`)),
    cd: ok(folders.filter((path) => isChild(path) && !isDeep(path)).map((path) => `cd ${path}`)),
    cdDeep: ok(folders.filter((path) => isChild(path) && isDeep(path)).map((path) => `cd ${path}`)),
    cdUp: ok(['cd ..']),
    cdRoot: ok(['cd root']),
    cdFile: ok(files.filter(isChild).map((path) => `cd ${path}`)),
    cdMissing: ok([...MISSING, ...folders.flatMap((path) => [`${path}/${MISSING[1]}`, `../${path}`]), ...extraCdMissing].map((path) => `cd ${path}`)),
    ls: ok(['ls']),
    pwd: ok(['pwd']),
    clear: ok(['clear']),
    unknown: ok(UNKNOWN),
    blank: ok(['', '   ']),
  };
}
