// Guided Bombadil actions for the console's shell commands (2c.2). After
// the tour, the spec's small tree (filesActions.ts) and the root folder,
// they mostly click the console, type a command built from the model
// (shellCommands.ts) whole, in two texts or with a stray letter erased, and
// press Enter, now and then with the caret moved or the line edited by
// ArrowLeft, ArrowRight and Delete first (B12). In between: folder and file rows, Create and Delete in the
// pane, a program written into an empty file, Compile then Ctrl+C, a
// reload, a file opened over a half-typed line, and the theme. While
// compiling they only wait; in a session only Ctrl+C, a reload or a wait, and
// after Ctrl+C only a wait until the prompt is back (a reload would hide a
// lost prompt).
// The lines never entered are in shellCommands.ts; the pane's gates are
// filesActions.ts's.
import { actions, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { reload } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { consoleTargets, enter, inConsole, lineKeys } from './consoleFocus.ts';
import { sendKey } from './consoleKeyDown.ts';
import { showFiles, theme, wait } from './debuggerActions.ts';
import {
  clicks,
  compile,
  createDialogActions,
  deleteDialogActions,
  filesTargets,
  isCompilerLoading,
  programs,
  rowClicks,
  setupActions,
} from './filesActions.ts';
import { filesCell, FOLDER_NAMES } from './filesExtractor.ts';
import { literal } from './filesNames.ts';
import { VALID_TEXTS } from './filesPrograms.ts';
import { isAtOrBelow } from './filesTree.ts';
import { createFolder, EMPTY_TEXT, folderSelected, nodeAt, openText, visibleRows, type FilesWatch, type Path } from './filesWatch.ts';
import { isGated, shellCommands, type CommandKind } from './shellCommands.ts';
import { isAlive } from './shellRun.ts';
import type { ShellWatch } from './shellWatch.ts';

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;
type Prompt = Extract<ShellWatch, { status: 'prompt' }>;

/** Rows shown before the spec collapses folders more: the pane shows about 10. */
const MAX_ROWS = 9;
/** Items in the working folder before rm is likelier than making more. */
const CROWDED = 8;
const MAKING: readonly CommandKind[] = ['mkdir', 'touch', 'touchTwo', 'makeSpaced'];
const REMOVING: readonly CommandKind[] = ['rm', 'rmInFolder', 'rmOpenFile', 'rmSpaced', 'rmSlashes'];
/** Typed after a command now and then, then erased with Backspace. */
const STRAY = '#';

const KIND_WEIGHTS: readonly [CommandKind, number][] = [
  ['mkdir', 6],
  ['mkdirTaken', 4],
  ['mkdirSlash', 2],
  ['makeSpaced', 3],
  ['noOperand', 3],
  ['touch', 7],
  ['touchTwo', 2],
  ['touchTaken', 1],
  ['touchFilled', 3],
  ['touchSlash', 1],
  ['rm', 4],
  ['rmInFolder', 4],
  ['rmOpenFile', 4],
  ['rmSpaced', 1],
  ['rmSlashes', 2],
  ['rmFolder', 2],
  ['rmMissing', 1],
  ['cd', 10],
  ['cdDeep', 10],
  ['cdUp', 7],
  ['cdRoot', 1],
  ['cdFile', 1],
  ['cdMissing', 1],
  ['cdHome', 2],
  ['cdSpaced', 2],
  ['cdSlashes', 5],
  ['ls', 5],
  ['lsFolder', 4],
  ['lsFile', 2],
  ['lsMissing', 2],
  ['lsOptions', 2],
  ['spaced', 3],
  ['pwd', 2],
  ['clear', 2],
  ['unknown', 1],
  ['almost', 3],
  ['blank', 1],
];

const typeText = (text: string): ActionTemplate => ({ TypeText: { text: { Regexp: literal(text) } } });

const interrupt = actions(() => [sendKey('c')]);

/** Typing a line: whole, its first half, or whole with a stray letter to erase. Each text is one TypeText, so the draft is whole before Enter. */
const typing = (lines: readonly string[]) =>
  weighted([
    [6, inConsole(() => lines.map(typeText))],
    [2, inConsole(() => lines.filter((line) => line.length > 1).map((line) => typeText(line.slice(0, Math.ceil(line.length / 2)))))],
    [1, inConsole(() => lines.map((line) => typeText(line + STRAY)))],
  ]);

/** The open file, or null. */
const openFile = (watch: Loaded): Path | null => (watch.selection.status === 'file' ? watch.selection.file : null);

const commandsOf = (watch: Loaded, shell: Prompt) => shellCommands(watch.tree, shell.cwd, openFile(watch));

/** File rows other than the open one. */
const otherFiles = (watch: Loaded, pick: (path: Path) => boolean = () => true) =>
  rowClicks((row) => row.kind === 'file' && row.path !== openFile(watch) && pick(row.path));

/**
 * A half-typed or whole line: Enter once it is a command not gated, wherever
 * the caret is; the rest of one, once the caret is at its end; the caret
 * moved or a character erased; or another file, which keeps the line.
 */
function draftActions(watch: Loaded, shell: Prompt): ActionGenerator<ActionTemplate> {
  const lines = Object.values(commandsOf(watch, shell)).flat();
  const { draft, caret } = shell;
  const whole = lines.includes(draft);
  const rests = lines.filter((line) => line.length > draft.length && line.startsWith(draft)).map((line) => line.slice(draft.length));
  const canGoOn = whole || rests.length > 0;
  const sendable = !isGated(draft);
  return weighted([
    [whole ? 30 : sendable && rests.length === 0 ? 2 : 0, enter],
    [rests.length > 0 && caret === draft.length ? 20 : 0, inConsole(() => rests.map(typeText))],
    ...lineKeys(shell, { backspace: canGoOn ? 1 : 20, left: whole ? 6 : 1, right: whole ? 2 : 20, delete: 1 }),
    [3, otherFiles(watch)],
  ]);
}

/** A command of each kind there is one of, by KIND_WEIGHTS, removing more than making in a crowded folder; a blank line is just Enter. */
function commandActions(watch: Loaded, shell: Prompt): ActionGenerator<ActionTemplate> {
  const commands = commandsOf(watch, shell);
  const folder = nodeAt(watch.tree, shell.cwd);
  const crowded = folder?.kind === 'folder' && folder.children.length > CROWDED;
  // Weights must be whole numbers.
  const scaled = (kind: CommandKind, weight: number): number => {
    // Both stay in root there.
    if (shell.cwd === 'root' && (kind === 'cdUp' || kind === 'cdRoot')) return 3;
    if (REMOVING.includes(kind)) return weight * (crowded ? 3 : shell.cwd === 'root' ? 1 : 2);
    return crowded && MAKING.includes(kind) ? Math.ceil(weight / 4) : weight;
  };
  return weighted(
    KIND_WEIGHTS.map(([kind, weight]): [number, ActionGenerator<ActionTemplate>] => {
      const lines = commands[kind];
      const typed = kind === 'blank' ? weighted([[1, enter], [1, typing(lines.filter((line) => line !== ''))]]) : typing(lines);
      return [lines.length > 0 ? scaled(kind, weight) : 0, typed];
    }),
  );
}

/** With no dialog open and nothing typed: the pane's rows, Create and Delete, a program, Compile, reload and theme. */
function paneActions(watch: Loaded, shell: Prompt): [number, ActionGenerator<ActionTemplate>][] {
  const { selection, expanded } = watch;
  const tooMany = visibleRows(watch).length >= MAX_ROWS;
  const target = createFolder(selection);
  const here = target === shell.cwd;
  const open = openFile(watch);
  const text = openText(watch);
  const folderMode = folderSelected(selection);
  const name = open?.slice(open.lastIndexOf('/') + 1) ?? '';
  // B21: a file named `.` or `..` never compiles.
  const compiles = text !== null && VALID_TEXTS.includes(text) && !FOLDER_NAMES.includes(name) && !isCompilerLoading();
  return [
    [tooMany ? 1 : 4, rowClicks((r) => r.kind === 'folder' && !expanded.includes(r.path))],
    [tooMany ? 8 : 1, rowClicks((r) => r.kind === 'folder' && expanded.includes(r.path) && r.path !== 'root')],
    // Selecting the working folder, so the pane creates where the console lists.
    [here ? 0 : folderMode ? 20 : 6, rowClicks((r) => r.path === shell.cwd && r.path !== 'root')],
    [folderMode ? 1 : 3, otherFiles(watch)],
    [folderMode ? 1 : 4, otherFiles(watch, (path) => isAtOrBelow(path, shell.cwd))],
    [here ? 8 : 2, clicks((t) => t.createFile)],
    [here ? 3 : 1, clicks((t) => t.createFolder)],
    // Deleting the console's own folder leaves it in a dead one.
    [folderMode && selection.folder !== 'root' && isAtOrBelow(shell.cwd, selection.folder) ? 40 : 1, clicks((t) => t.delete)],
    [open === null ? 0 : text === EMPTY_TEXT ? 10 : shell.cwd === 'root' ? 1 : 4, programs(watch)],
    // A session started away from root shows that folder's prompt in its gcc line.
    [compiles ? (shell.cwd === 'root' ? 3 : 12) : 0, compile],
    [shell.cwd === 'root' ? 1 : 3, reload],
    [5, showFiles],
    [1, theme],
  ];
}

/** At the prompt with no dialog open. */
function promptActions(watch: Loaded, shell: Prompt): ActionGenerator<ActionTemplate> {
  if (shell.draft !== '') return draftActions(watch, shell);
  const commands = commandsOf(watch, shell);
  const { selection } = watch;
  // Into the folder selected in the pane, which Delete then removes under the console.
  const intoSelected = folderSelected(selection) ? [...commands.cd, ...commands.cdDeep].filter((line) => `${shell.cwd}/${line.slice('cd '.length)}` === selection.folder) : [];
  const inDeadFolder = !isAlive(watch.tree, shell.cwd);
  return weighted([
    [consoleTargets.current.focused ? 60 : 40, commandActions(watch, shell)],
    [intoSelected.length > 0 ? 40 : 0, typing(intoSelected)],
    [inDeadFolder ? 40 : 0, typing([...commands.ls, ...commands.pwd, ...commands.rmMissing.slice(0, 2)])],
    ...paneActions(watch, shell),
  ]);
}

/** In a session: mostly Ctrl+C, sometimes a wait or a reload. */
const sessionActions = weighted([
  [6, interrupt],
  [3, wait],
  [1, reload],
]);

/** The root folder expanded first, so rows can be clicked. */
const rootClick = rowClicks((r) => r.path === 'root');

/** The shell spec's action generator. */
export const shellActions: ActionGenerator<ActionTemplate> = actions(() => {
  const model = filesCell.current;
  const setup = setupActions(model);
  if (setup !== null || model.status !== 'seeded' || model.watch.status !== 'loaded') return setup ?? ['Wait'];
  const watch = model.watch;
  const { dialog } = watch;
  if (dialog.status === 'create') return createDialogActions(watch, dialog).generate();
  if (dialog.status === 'delete') return deleteDialogActions.generate();
  if (!watch.expanded.includes('root')) return filesTargets.current.rows.length > 0 ? rootClick.generate() : ['Wait'];
  const shell: ShellWatch = model.shell.watch;
  switch (shell.status) {
    case 'compiling':
    case 'stopping':
      return ['Wait'];
    case 'running':
      return sessionActions.generate();
    case 'prompt':
      return promptActions(watch, shell).generate();
    default:
      return shell satisfies never;
  }
});
