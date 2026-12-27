// Bombadil extraction for the console's shell commands (2c.2). It keeps the
// shell watch (shellWatch.ts) and how far the file pane lags (treeLag.ts,
// B25) as module state, which resets on reload as the page's does.
// filesExtractor.ts calls followShell in its follow, after the pane events,
// so there is one model of the tree: a command's tree goes back to it as a
// `shellRan` event.
import type { State } from '@antithesishq/bombadil/browser';
import { readConsoleInput, isConsoleFocused } from './consoleExtractor.ts';
import { readDebugger } from './debuggerExtractor.ts';
import { clickLabel, CUSTOM_ACTIONS, customActionOf } from './editorExtractor.ts';
import { rowsDifference, type ShownRow } from './filesChecks.ts';
import { childPath } from './filesTree.ts';
import { createFolder, nodeAt, parentOf, visibleRows, type FilesEvent, type FilesWatch, type FolderNode, type Path } from './filesWatch.ts';
import { consoleDifference, gccLineOf, sessionLineProblem } from './shellChecks.ts';
import type { ShellResult } from './shellRun.ts';
import { FRESH_SHELL, submitResult, transition, type ShellEvent, type ShellWatch } from './shellWatch.ts';
import { STOPPED_LINE } from './stepRuns.ts';
import { transition as lagTransition, type TreeLag } from './treeLag.ts';

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;
type ShellRan = Extract<FilesEvent, { type: 'shellRan' }>;

export type ShellModel = {
  watch: ShellWatch;
  lag: TreeLag;
  /** consoleDifference, or the console missing from a rendered page. */
  consoleShown: string | null;
  sessionLine: string | null;
};

let shell: ShellWatch = FRESH_SHELL;
let lag: TreeLag = { status: 'current' };
/** The file compiled last, for its gcc line. */
let compiledName = '';
/** Items the pane created in the console's working folder, until listed. */
let paneMade: Path[] = [];

const ENTER = 13;
const BACKSPACE = 8;
const PROMPT_START = 'structs.sh/';

/** What the last action typed into the console, with Enter as 'enter': real keys count only while its input has focus. */
function typingOf(state: State): Exclude<ShellEvent, { type: 'submitted' }> | 'enter' | null {
  const action = state.lastAction;
  if (!action || typeof action !== 'object' || !isConsoleFocused(state.document)) return null;
  if ('TypeText' in action) return { type: 'typed', text: String(action.TypeText.text) };
  if (!('PressKey' in action)) return null;
  const { code } = action.PressKey;
  return code === ENTER ? 'enter' : code === BACKSPACE ? { type: 'erased' } : null;
}

const itemsIn = (tree: FolderNode, path: Path): number => {
  const folder = nodeAt(tree, path);
  return folder?.kind === 'folder' ? folder.children.length : 0;
};

const openPath = (watch: Loaded): Path | null =>
  watch.selection.status === 'file' ? watch.selection.file : null;

/** Words for the trace, so a run's coverage can be counted. */
function commandWords(line: string, result: ShellResult, before: Loaded, cwd: Path): string[] {
  const [verb = '', ...rest] = line.trim().split(/\s+/);
  const arg = rest.join(' ');
  if (verb === '') return ['blank'];
  const changed = result.tree !== before.tree;
  switch (verb) {
    case 'ls':
      return result.output.trim() === '' ? ['lsNothing'] : ['ls'];
    case 'mkdir':
      return [changed ? 'mkdir' : 'mkdirRefused'];
    case 'touch': {
      const made = itemsIn(result.tree, cwd) - itemsIn(before.tree, cwd);
      return [made === 0 ? 'touchTaken' : made === 1 ? 'touch' : 'touchTwo'];
    }
    case 'rm':
      if (result.removed === null) return ['rmRefused'];
      return ['rm', ...(arg.includes('/') ? ['rmInFolder'] : []), ...(result.removed === openPath(before) ? ['rmOpenFile'] : [])];
    case 'cd':
      if (result.output !== '') return ['cdRefused'];
      if (arg === '..') return ['cdUp'];
      return [arg === 'root' ? 'cdRoot' : 'cd'];
    case 'pwd':
    case 'clear':
      return [rest.length === 0 ? verb : 'unknown'];
    default:
      return ['unknown'];
  }
}

/** Enter at the prompt: the command run on the tree, its shellRan event and its words. */
function submit(files: Loaded): { ran: ShellRan | null; did: string[] } {
  const line = shell.status === 'prompt' ? shell.draft : '';
  const cwd = shell.cwd;
  const result = submitResult(shell, files.tree);
  shell = transition(shell, { type: 'submitted', tree: files.tree });
  if (result === null) return { ran: null, did: [] };
  lag = lagTransition(lag, { type: 'shellRan', before: files.tree, after: result.tree, printed: result.output !== '' });
  const did = commandWords(line, result, files, cwd);
  if (did[0] === 'ls' && paneMade.some((path) => parentOf(path) === cwd && nodeAt(result.tree, path) !== null)) {
    did.push('lsPaneItem');
    paneMade = [];
  }
  return { ran: result.tree === files.tree ? null : { type: 'shellRan', tree: result.tree, removed: result.removed }, did };
}

/** The item the pane's dialog just created, or null. */
function paneCreated(before: Loaded, after: Loaded): Path | null {
  if (before.dialog.status !== 'create' || after.tree === before.tree) return null;
  return childPath(createFolder(before.selection), before.dialog.name);
}

/**
 * This state's console events, after the pane's (`before` and `after` the
 * pane events of the same action). `compiled`: the name of the valid file
 * Compile was clicked on, or null. Returns the command's tree to apply and
 * what it did.
 */
export function followShell(state: State, before: Loaded, after: Loaded, compiled: string | null): { ran: ShellRan | null; did: string[] } {
  const did: string[] = [];
  const opened = openPath(after) !== null && openPath(after) !== openPath(before);
  const expanded = after.expanded.length > before.expanded.length;
  const compileClicked = clickLabel(state.lastAction) === 'Compile';
  if (opened) shell = transition(shell, { type: 'fileOpened' });
  if (opened || expanded || compileClicked || before.dialog.status !== after.dialog.status) lag = lagTransition(lag, { type: 'redrawn' });
  const made = paneCreated(before, after);
  if (made !== null && parentOf(made) === shell.cwd) {
    paneMade.push(made);
    did.push('createdInCwd');
  }
  if (compiled !== null) {
    compiledName = compiled;
    shell = transition(shell, { type: 'compiled' });
  }
  const typing = typingOf(state);
  if (typing !== null && typing !== 'enter') shell = transition(shell, typing);
  let ran: ShellRan | null = null;
  if (typing === 'enter') {
    const submitted = submit(after);
    ran = submitted.ran;
    did.push(...submitted.did);
  }
  const custom = customActionOf(state.lastAction);
  if (shell.status === 'running' && custom?.name === CUSTOM_ACTIONS.sendKey && custom.args[0] === 'c') {
    shell = transition(shell, { type: 'interrupted' });
    did.push('interrupted');
  }
  const input = readConsoleInput(state.document);
  if (shell.status === 'compiling' && input && !input.value.startsWith(PROMPT_START)) {
    shell = transition(shell, { type: 'sessionStarted' });
    did.push(shell.cwd === 'root' ? 'sessionStarted' : 'sessionStartedAway');
  } else if ((shell.status === 'running' || shell.status === 'stopping') && input?.value.startsWith(PROMPT_START)) {
    // Nothing steps here, so the program itself prints nothing, and only Ctrl+C ends it.
    const stopped = shell.status === 'stopping' ? [STOPPED_LINE] : [];
    shell = transition(shell, { type: 'sessionEnded', lines: [gccLineOf(shell.cwd, compiledName), ...stopped] });
    did.push(shell.cwd === 'root' ? 'sessionEnded' : 'sessionEndedAway');
  }
  return { ran, did };
}

/** The shell model and what the console shows against it. */
export function shellModel(doc: Document): ShellModel {
  const page = readDebugger(doc);
  const input = readConsoleInput(doc);
  const lines = page.kind === 'present' ? page.consoleLines : [];
  const missing = page.kind === 'present' ? 'console: expected on the page, missing' : null;
  return {
    watch: shell,
    lag,
    consoleShown: input ? consoleDifference(shell, { ...input, lines }) : missing,
    sessionLine: sessionLineProblem(shell, compiledName, lines),
  };
}

/** The first difference in the rows shown: the model's rows, or while the pane is behind (B25) the rows of the tree before. */
export function shownRowsProblem(files: Loaded, rows: readonly ShownRow[]): string | null {
  const now = rowsDifference(visibleRows(files), rows);
  if (now === null || lag.status === 'current') return now;
  const behind = rowsDifference(visibleRows({ ...files, tree: lag.tree }), rows);
  return behind === null ? null : `${now} (nor the tree before the last command: ${behind})`;
}
