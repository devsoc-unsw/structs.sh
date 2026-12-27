// The console at the prompt (2c.2) as a pure reducer: the working folder,
// the line typed so far and the console's lines, from the keys the spec
// sends and the session the page starts and ends. A running program's lines
// are consoleWatch.ts's (2b.3).
import type { FolderNode, Path } from './filesWatch.ts';
import { promptOf, runLine, type ShellResult } from './shellRun.ts';

/** `open`: the last line did not end with a newline, so text goes on in it. */
export type ConsoleText = { lines: readonly string[]; open: boolean };

const EMPTY_CONSOLE: ConsoleText = { lines: [], open: false };

/** Text added to the console: newlines split it, empty lines are dropped; an open last line is continued. */
export function appendText(shown: ConsoleText, text: string): ConsoleText {
  const lines = [...shown.lines];
  let { open } = shown;
  let added = false;
  text.split('\n').forEach((part, i) => {
    if (i > 0) open = false;
    if (part === '') return;
    if (open) lines[lines.length - 1] += part;
    else lines.push(part);
    open = true;
    added = true;
  });
  return !added && open === shown.open ? shown : { lines, open };
}

export type ShellWatch =
  | { status: 'prompt'; cwd: Path; draft: string; text: ConsoleText }
  /** The console emptied, the prompt still there, the session not started. */
  | { status: 'compiling'; cwd: Path; draft: string; text: ConsoleText }
  /** The lines belong to the program (2b.3). */
  | { status: 'running'; cwd: Path }
  /** Ctrl+C pressed in a session, the prompt not back yet. */
  | { status: 'stopping'; cwd: Path };

export type ShellEvent =
  /** Appends to the draft. */
  | { type: 'typed'; text: string }
  /** Backspace: the last code point; never the prompt. */
  | { type: 'erased' }
  /** Enter. */
  | { type: 'submitted'; tree: FolderNode }
  /** Another file opened: the draft is dropped. */
  | { type: 'fileOpened' }
  /** Compile clicked with a file open that compiles. */
  | { type: 'compiled' }
  | { type: 'sessionStarted' }
  /** Ctrl+C. */
  | { type: 'interrupted' }
  /** The prompt is back; the lines the console must show then. */
  | { type: 'sessionEnded'; lines: readonly string[] };

export const FRESH_SHELL: ShellWatch = { status: 'prompt', cwd: 'root', draft: '', text: EMPTY_CONSOLE };

type Typing = Extract<ShellWatch, { status: 'prompt' | 'compiling' }>;

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

const withDraft = (state: Typing, draft: string): Typing => (draft === state.draft ? state : { ...state, draft });

type DraftEvent = Extract<ShellEvent, { type: 'typed' | 'erased' | 'fileOpened' }>;

/** The draft after a typing event, as the page follows it at the prompt and while compiling. */
function onDraft(state: Typing, event: DraftEvent): Typing {
  switch (event.type) {
    case 'typed':
      return withDraft(state, state.draft + event.text);
    case 'erased':
      return withDraft(state, Array.from(state.draft).slice(0, -1).join(''));
    case 'fileOpened':
      return withDraft(state, '');
    default:
      return assertNever(event);
  }
}

function compiled(state: Typing): Typing {
  if (state.status === 'compiling' && state.text.lines.length === 0 && !state.text.open) return state;
  return { status: 'compiling', cwd: state.cwd, draft: state.draft, text: EMPTY_CONSOLE };
}

const ended = (cwd: Path, lines: readonly string[]): ShellWatch => ({ status: 'prompt', cwd, draft: '', text: { lines, open: false } });

function submitted(state: Extract<ShellWatch, { status: 'prompt' }>, tree: FolderNode): ShellWatch {
  const result = runLine(tree, state.cwd, state.draft);
  const echoed = appendText(state.text, `${promptOf(state.cwd)}${state.draft}\n`);
  const text = result.clears ? EMPTY_CONSOLE : appendText(echoed, result.output);
  return { status: 'prompt', cwd: result.cwd, draft: '', text };
}

function atPrompt(state: Extract<ShellWatch, { status: 'prompt' }>, event: ShellEvent): ShellWatch {
  switch (event.type) {
    case 'submitted':
      return submitted(state, event.tree);
    case 'compiled':
      return compiled(state);
    case 'sessionStarted':
    case 'interrupted':
    case 'sessionEnded':
      return state;
    case 'typed':
    case 'erased':
    case 'fileOpened':
      return onDraft(state, event);
    default:
      return assertNever(event);
  }
}

function whileCompiling(state: Extract<ShellWatch, { status: 'compiling' }>, event: ShellEvent): ShellWatch {
  switch (event.type) {
    case 'compiled':
      return compiled(state);
    case 'sessionStarted':
      return { status: 'running', cwd: state.cwd };
    case 'sessionEnded':
      return ended(state.cwd, event.lines);
    // Enter and Ctrl+C while compiling: the generator never presses them.
    case 'submitted':
    case 'interrupted':
      return state;
    case 'typed':
    case 'erased':
    case 'fileOpened':
      return onDraft(state, event);
    default:
      return assertNever(event);
  }
}

/** In a session, also while it stops. */
function inSession(state: Extract<ShellWatch, { status: 'running' | 'stopping' }>, event: ShellEvent): ShellWatch {
  switch (event.type) {
    case 'interrupted':
      return state.status === 'stopping' ? state : { status: 'stopping', cwd: state.cwd };
    case 'compiled':
      return { status: 'compiling', cwd: state.cwd, draft: '', text: EMPTY_CONSOLE };
    case 'sessionEnded':
      return ended(state.cwd, event.lines);
    case 'typed':
    case 'erased':
    case 'submitted':
    case 'fileOpened':
    case 'sessionStarted':
      return state;
    default:
      return assertNever(event);
  }
}

/** The watch after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: ShellWatch, event: ShellEvent): ShellWatch {
  switch (state.status) {
    case 'prompt':
      return atPrompt(state, event);
    case 'compiling':
      return whileCompiling(state, event);
    case 'running':
    case 'stopping':
      return inSession(state, event);
    default:
      return assertNever(state);
  }
}

/** What the submitted event did, or null when Enter would not run a command (compiling, or in a session). */
export function submitResult(state: ShellWatch, tree: FolderNode): ShellResult | null {
  return state.status === 'prompt' ? runLine(tree, state.cwd, state.draft) : null;
}
