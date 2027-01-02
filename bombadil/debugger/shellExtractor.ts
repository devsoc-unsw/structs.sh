// Bombadil extraction for the console's shell commands (2c.2). It keeps the
// shell watch (shellWatch.ts) as module state, which resets on reload as the
// page's does.
// filesExtractor.ts calls followShell in its follow, after the pane events,
// so there is one model of the tree: a command's tree goes back to it as a
// `shellRan` event.
import type { State } from '@antithesishq/bombadil/browser';
import { lineEventOf, readConsoleInput } from './consoleExtractor.ts';
import { readDebugger } from './debuggerExtractor.ts';
import { CUSTOM_ACTIONS, customActionOf } from './editorExtractor.ts';
import { childPath } from './filesTree.ts';
import { createFolder, nodeAt, parentOf, type FilesEvent, type FilesWatch, type FolderNode, type Path } from './filesWatch.ts';
import { caretDifference, consoleDifference, gccLineOf, isSessionOver, isSessionShown, sessionLineProblem } from './shellChecks.ts';
import { parseLine, type ShellResult } from './shellRun.ts';
import { FRESH_SHELL, submitResult, transition, type ShellWatch } from './shellWatch.ts';
import { STOPPED_LINE } from './stepRuns.ts';

type Loaded = Extract<FilesWatch, { status: 'loaded' }>;
type ShellRan = Extract<FilesEvent, { type: 'shellRan' }>;

export type ShellModel = {
  watch: ShellWatch;
  /** consoleDifference, or the console missing from a rendered page. */
  consoleShown: string | null;
  /** caretDifference, null while the console is not on the page. */
  caretShown: string | null;
  sessionLine: string | null;
};

let shell: ShellWatch = FRESH_SHELL;
/** The file compiled last, for its gcc line. */
let compiledName = '';
/** Items the pane created in the console's working folder, until listed. */
let paneMade: Path[] = [];

const itemsIn = (tree: FolderNode, path: Path): number => {
  const folder = nodeAt(tree, path);
  return folder?.kind === 'folder' ? folder.children.length : 0;
};

const openPath = (watch: Loaded): Path | null =>
  watch.selection.status === 'file' ? watch.selection.file : null;

/** The word for what an ls did. */
function lsWord(arg: string, { output }: ShellResult): string {
  if (output.startsWith('ls: ')) return 'lsRefused';
  if (output.trim() === '') return 'lsNothing';
  if (arg === '') return 'ls';
  return output === `${arg}\n` ? 'lsFile' : 'lsPath';
}

/** Words for the trace, so a run's coverage can be counted. */
function commandWords(line: string, result: ShellResult, before: Loaded, cwd: Path): string[] {
  const { verb, arg } = parseLine(line);
  const spaced = /^\s+\S|\S\s{2,}\S/.test(line) ? ['spaced'] : [];
  switch (verb) {
    case '':
      return ['blank'];
    case 'ls':
      return [lsWord(arg, result), ...spaced];
    case 'mkdir': {
      const made = itemsIn(result.tree, cwd) - itemsIn(before.tree, cwd);
      return [arg === '' ? 'noOperand' : made === 0 ? 'mkdirRefused' : made === 1 ? 'mkdir' : 'mkdirTwo', ...spaced];
    }
    case 'touch': {
      const made = itemsIn(result.tree, cwd) - itemsIn(before.tree, cwd);
      return [arg === '' ? 'noOperand' : made === 0 ? 'touchTaken' : made === 1 ? 'touch' : 'touchTwo', ...spaced];
    }
    case 'rm':
      if (result.removed === null) return [arg === '' ? 'noOperand' : 'rmRefused', ...spaced];
      return ['rm', ...(arg.includes('/') ? ['rmInFolder'] : []), ...(result.removed === openPath(before) ? ['rmOpenFile'] : []), ...spaced];
    case 'cd':
      if (result.output !== '') return ['cdRefused', ...spaced];
      if (arg === '' || arg === '..') return [arg === '' ? 'cdHome' : 'cdUp', ...spaced];
      return [arg === 'root' ? 'cdRoot' : 'cd', ...(/^\/|\/\/|\/$/.test(arg) ? ['cdSlashes'] : []), ...spaced];
    case 'pwd':
    case 'clear':
      return [arg === '' ? verb : 'unknown', ...spaced];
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
  const made = paneCreated(before, after);
  if (made !== null && parentOf(made) === shell.cwd) {
    paneMade.push(made);
    did.push('createdInCwd');
  }
  if (compiled !== null) {
    compiledName = compiled;
    shell = transition(shell, { type: 'compiled' });
  }
  const typing = lineEventOf(state.lastAction, state.document);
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
  const page = readDebugger(state.document);
  if (shell.status === 'compiling' && input && isSessionShown(input.value, page)) {
    shell = transition(shell, { type: 'sessionStarted' });
    did.push(shell.cwd === 'root' ? 'sessionStarted' : 'sessionStartedAway');
  } else if ((shell.status === 'running' || shell.status === 'stopping') && input && isSessionOver(input.value, page)) {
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
    consoleShown: input ? consoleDifference(shell, { ...input, lines }) : missing,
    caretShown: input && caretDifference(shell, input),
    sessionLine: sessionLineProblem(shell, compiledName, lines),
  };
}
