// Pure checks for the debugger page (/debugger): parsers for the compiler
// status and console text, and the predicates debuggerProperties.ts asserts.
// They run in Node too, so they are unit tested there.
import type { CompileWatch, Program } from './compileWatch.ts';
import { isOtherFileOpen, type EditorWatch } from './editorWatch.ts';
import { endLineOf, STOPPED_LINE, type StepWatch } from './stepWatch.ts';

export type CompilerLoad =
  | { kind: 'quiet' }
  | { kind: 'loading'; percent: number }
  | { kind: 'invalid'; text: string };

/** null status -> quiet; "Loading compiler 42%" -> loading; anything else, or a percent outside 0..100, -> invalid. */
export function parseCompilerLoad(statusText: string | null): CompilerLoad {
  if (statusText === null) return { kind: 'quiet' };
  const match = /^Loading compiler (\d+)%$/.exec(statusText);
  const percent = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
    return { kind: 'invalid', text: statusText };
  }
  return { kind: 'loading', percent };
}

// The console prompt is `structs.sh/<path> % `, followed by the command.
const SESSION_COMMAND = /^structs\.sh\/.*? % gcc -g (.+) -o a$/;

/** Whether a console line is a `<prompt> % gcc -g NAME -o a` command. */
export const isSessionCommand = (line: string): boolean => SESSION_COMMAND.test(line);

/** File names from console lines that are a `<prompt> % gcc -g NAME -o a` command, in order. */
export function parseSessionCommands(consoleLines: readonly string[]): string[] {
  return consoleLines.flatMap((line) => {
    const match = SESSION_COMMAND.exec(line);
    return match ? [match[1]] : [];
  });
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Lines like `NAME:LINE:COL: error: ...` or `NAME:LINE:COL: fatal error: ...` for exactly this file. */
export function compileErrorsFor(fileName: string, consoleLines: readonly string[]): string[] {
  const pattern = new RegExp(`^${escapeRegExp(fileName)}:\\d+:\\d+: (?:fatal )?error:`);
  return consoleLines.filter((line) => pattern.test(line));
}

const ANY_COMPILE_ERROR = /^[^:]+:\d+:\d+: (?:fatal )?error:/;

// clang reports errors inside headers by path; program names never hold a `/`.
const HEADER_COMPILE_ERROR = /^[^:]*\/[^:]*:\d+:\d+: (?:fatal )?error:/;

/**
 * This program's own error lines. For hand-typed (`either`) code, errors
 * inside headers count too, since broken code can make clang fail there.
 */
function ownErrors(program: Program, consoleLines: readonly string[]): string[] {
  const own = new Set(compileErrorsFor(program.name, consoleLines));
  return consoleLines.filter(
    (line) =>
      own.has(line) || (program.expected === 'either' && HEADER_COMPILE_ERROR.test(line)),
  );
}

/** Whether every clang error line is this program's own. Others are left over from a superseded compile. */
const hasOnlyOwnErrors = (program: Program, consoleLines: readonly string[]): boolean =>
  consoleLines.filter((line) => ANY_COMPILE_ERROR.test(line)).length ===
  ownErrors(program, consoleLines).length;

const ENGINE_FAILURES = ['The compiler failed', 'The program runner failed'];

/** True when a console line reports a broken compiler or program runner. */
export function hasEngineFailure(consoleLines: readonly string[]): boolean {
  return consoleLines.some((line) => ENGINE_FAILURES.some((failure) => line.includes(failure)));
}

export type DebuggerSnapshot =
  | { kind: 'absent' }
  | {
      kind: 'present';
      compilerLoad: CompilerLoad;
      compileDisabled: boolean;
      playDisabled: boolean;
      backDisabled: boolean;
      forwardDisabled: boolean;
      timelineMax: number;
      timelineIndex: number;
      consoleLines: string[];
      highlightedLine: number | null;
    };

type PresentSnapshot = Extract<DebuggerSnapshot, { kind: 'present' }>;

/** No session on screen: step controls idle, empty timeline, nothing highlighted. */
const isSessionCleared = (page: PresentSnapshot): boolean =>
  page.playDisabled &&
  page.backDisabled &&
  page.forwardDisabled &&
  page.timelineMax === -1 &&
  page.highlightedLine === null;

/** Which way a running compile has gone, or null while undecided (and when absent). */
export function readOutcome(program: Program, page: DebuggerSnapshot): 'started' | 'rejected' | null {
  if (page.kind === 'absent') return null;
  if (!page.playDisabled) return 'started';
  const failed =
    ownErrors(program, page.consoleLines).length > 0 ||
    hasEngineFailure(page.consoleLines);
  return failed ? 'rejected' : null;
}

/** Structural agreement of Compile, the compiler status, the step buttons and the timeline. */
export function areControlsConsistent(page: DebuggerSnapshot): boolean {
  if (page.kind === 'absent') return true;
  const { timelineMax: max, timelineIndex: index } = page;
  if (page.compileDisabled || page.compilerLoad.kind === 'invalid') return false;
  if (!Number.isInteger(max) || max < -1) return false;
  if (!Number.isInteger(index) || index < -1 || index > max) return false;
  if (index <= 0 && !page.backDisabled) return false;
  if (max === -1 && page.playDisabled) {
    return page.forwardDisabled && page.highlightedLine === null;
  }
  return true;
}

/**
 * While compiling, the session is cleared and the console is empty: any text
 * is a stale or unrecognised result. A compile cancelled by Ctrl+C leaves the
 * page so for as long as it lasts.
 */
export function isCompilingPageReset(watch: CompileWatch, page: DebuggerSnapshot): boolean {
  if ((watch.status !== 'compiling' && watch.status !== 'cancelled') || page.kind === 'absent') return true;
  return isSessionCleared(page) && page.consoleLines.length === 0;
}

/**
 * A session is on: Play is enabled, its program was stepped to an end the
 * console reports (one without steps never ran), or Ctrl+C stopped it, even
 * before any step.
 */
const isSessionOn = (page: PresentSnapshot): boolean =>
  !page.playDisabled ||
  (page.timelineMax >= 0 && page.consoleLines.some((line) => endLineOf(line) !== null)) ||
  page.consoleLines.includes(STOPPED_LINE);

/**
 * A settled compile went the way its program should: a session starts, or
 * clang reports its error. Hand-typed (`either`) code may do either.
 */
export function isOutcomeExpected(watch: CompileWatch, page: DebuggerSnapshot): boolean {
  if (page.kind === 'absent') return true;
  const lines = page.consoleLines;
  switch (watch.status) {
    case 'idle':
    case 'compiling':
    // isCompilingPageReset judges a cancelled compile's page.
    case 'cancelled':
      return true;
    case 'started':
      return (
        watch.program.expected !== 'compileError' &&
        isSessionOn(page) &&
        ownErrors(watch.program, lines).length === 0 &&
        hasOnlyOwnErrors(watch.program, lines) &&
        !hasEngineFailure(lines)
      );
    case 'rejected':
      return (
        watch.program.expected !== 'starts' &&
        ownErrors(watch.program, lines).length > 0 &&
        hasOnlyOwnErrors(watch.program, lines) &&
        page.playDisabled &&
        page.backDisabled &&
        page.forwardDisabled &&
        page.timelineMax === -1 &&
        parseSessionCommands(lines).length === 0 &&
        !hasEngineFailure(lines)
      );
    default:
      return watch satisfies never;
  }
}

/**
 * A started session's console names only the compiled program, once. No line
 * yet is fine: the page prints it just after the session starts, which
 * sessionCommandPrinted (debuggerProperties.ts) waits for. Opening another
 * file, during the compile, the session or after it, never adds a line.
 */
export function isSessionCommandForProgram(watch: CompileWatch, page: DebuggerSnapshot): boolean {
  if (watch.status !== 'started' || page.kind === 'absent') return true;
  const commands = parseSessionCommands(page.consoleLines);
  return commands.length === 0 || (commands.length === 1 && commands[0] === watch.program.name);
}

/**
 * While the editor shows a file other than the session's, no line is
 * highlighted, also after the session ends. The highlight changes in the same
 * render as the text, which editorTextSaved also expects to follow a file click
 * at once. In the session's own file observe (stepWatch.ts) checks the line.
 */
export function isHighlightInOwnFile(watch: StepWatch, editor: EditorWatch, page: DebuggerSnapshot): boolean {
  if (!('program' in watch) || page.kind === 'absent') return true;
  return page.highlightedLine === null || !isOtherFileOpen(editor, watch.program.name);
}
