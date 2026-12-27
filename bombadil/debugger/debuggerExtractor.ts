// Bombadil extractors for the debugger page (/debugger): the Controls bar,
// the console, the highlighted line, the file tree, and the session model,
// which follows the open file (editorWatch.ts) and each Compile click
// (compileWatch.ts) from the actions taken.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { isDisabledControl } from '../visualiser/extractors.ts';
import { IDLE_WATCH, transition, type CompileWatch, type Program } from './compileWatch.ts';
import { parseCompilerLoad, readOutcome, type DebuggerSnapshot } from './debuggerChecks.ts';
import type { PageAction } from './editorChecks.ts';
import {
  aceEditorOf,
  clickLabel,
  CONSOLE,
  CUSTOM_ACTIONS,
  customActionOf,
  editorEventOf,
  editorTextOf,
  pageActionOf,
  readStoredFiles,
  type AceEditor,
} from './editorExtractor.ts';
import { NO_FILE, transition as editorTransition, type EditorWatch } from './editorWatch.ts';
import { E2E_FOLDER, E2E_PROGRAM_NAMES, programOfFile } from './programs.ts';

/** Selectors for the debugger's controls, shared with debuggerActions.ts. */
export const DEBUGGER_SELECTORS = {
  compile: '.Onboarding-compileButton',
  play: '.Onboarding-playButton',
  console: CONSOLE,
  fileTree: '.Onboarding-rootContent',
  tourSkip: '.react-joyride__tooltip button[data-action="skip"]',
  theme: 'button.darkmodeButton',
} as const;

/** The highlighted source line, or null. Before the first step the marker sits on row -1. */
function highlightedLine(editor: AceEditor | null): number | null {
  const markers = Object.values(editor?.session.getMarkers(false) ?? {});
  const marker = markers.find((m) => m.clazz === 'current-line-marker');
  return marker && marker.range.start.row >= 0 ? marker.range.start.row + 1 : null;
}

/**
 * The timeline slider's last index and current index. With no steps the slider
 * has max -1 but shows index 0, as MUI clamps the value it renders.
 */
function readTimeline(slider: Element | null): { max: number; index: number } {
  const input = slider?.querySelector('input[type="range"]');
  const numberIn = (name: string) => parseFloat(input?.getAttribute(name) ?? '');
  const max = numberIn('max');
  return { max, index: max === -1 ? -1 : numberIn('aria-valuenow') };
}

/** One entry per console line: the leaf divs of the console's first child. */
function consoleLines(doc: Document): string[] {
  const lines = doc.querySelector(DEBUGGER_SELECTORS.console)?.firstElementChild;
  return lines ? Array.from(lines.children, (line) => line.textContent ?? '') : [];
}

/** The Controls bar, console and highlighted line, as debuggerCell extracts them. */
export function readDebugger(doc: Document): DebuggerSnapshot {
  const compile = doc.querySelector(DEBUGGER_SELECTORS.compile);
  const bar = compile?.parentElement;
  if (!compile || !bar) return { kind: 'absent' };
  const disabled = (el: Element | null | undefined) => !el || isDisabledControl(el);
  const timeline = readTimeline(bar.querySelector('.MuiSlider-root'));
  return {
    kind: 'present',
    compilerLoad: parseCompilerLoad(bar.querySelector('[role="status"]')?.textContent ?? null),
    compileDisabled: isDisabledControl(compile),
    playDisabled: disabled(bar.querySelector(DEBUGGER_SELECTORS.play)),
    backDisabled: disabled(bar.querySelector('[data-testid="UndoIcon"]')?.closest('button')),
    forwardDisabled: disabled(bar.querySelector('[data-testid="RedoIcon"]')?.closest('button')),
    timelineMax: timeline.max,
    timelineIndex: timeline.index,
    consoleLines: consoleLines(doc),
    highlightedLine: highlightedLine(aceEditorOf(doc)),
  };
}

const COMPILING_CUSTOM_ACTIONS: readonly string[] = [
  CUSTOM_ACTIONS.stepThenCompile,
  CUSTOM_ACTIONS.playThenCompile,
  CUSTOM_ACTIONS.enterThenCompile,
  CUSTOM_ACTIONS.compileThenInterrupt,
];

/** Custom actions that click Compile on the open file after (or before) another control; playThenMove only for its 'compile' move. */
const isCompilingCustomAction = (action: Action): boolean => {
  const custom = customActionOf(action);
  if (custom?.name === CUSTOM_ACTIONS.playThenMove) return custom.args[1] === 'compile';
  return custom !== null && COMPILING_CUSTOM_ACTIONS.includes(custom.name);
};

/** Whether the last action pressed Ctrl+C in the console, which drops a running compile. */
function isInterrupt(action: Action | null): boolean {
  const custom = customActionOf(action);
  if (custom?.name === CUSTOM_ACTIONS.sendKey) return custom.args[0] === 'c';
  return custom?.name === CUSTOM_ACTIONS.stepThenInterrupt || custom?.name === CUSTOM_ACTIONS.compileThenInterrupt;
}

/** `text` is the source compiled. */
type CompileRequest = { kind: 'none' } | { kind: 'compile'; program: Program | null; text: string };

/**
 * What the last action compiled. supersedeCompile opens a file and compiles
 * it in one go, so its program comes from that file's stored text; a Compile
 * click, also within stepThenCompile, playThenCompile or playThenMove,
 * compiles the open file as Ace shows it.
 */
function compileRequestOf(
  action: Action | null,
  openProgram: Program | null,
  { document: doc, window: win }: State,
): CompileRequest {
  const openFile = { kind: 'compile', program: openProgram, text: editorTextOf(doc) } as const;
  if (action && typeof action === 'object' && 'Custom' in action) {
    if (isCompilingCustomAction(action)) return openFile;
    if (action.Custom.name !== CUSTOM_ACTIONS.supersede) return { kind: 'none' };
    const event = editorEventOf(action, doc);
    if (event?.type !== 'fileOpened') return { kind: 'compile', program: null, text: '' };
    const text = readStoredFiles(win)[event.name] ?? '';
    return { kind: 'compile', program: programOfFile(event.name, text), text };
  }
  return clickLabel(action) === 'Compile' ? openFile : { kind: 'none' };
}

/** The Controls bar, console and highlighted line. */
export const debuggerCell = extract((state): DebuggerSnapshot => readDebugger(state.document));

/** What the spec knows about the page beyond the DOM, rebuilt from the actions taken. */
export type SessionModel = {
  /** The last action, classified. */
  action: PageAction;
  editor: EditorWatch;
  /** The open file as Ace shows it, when it is one of programs.ts. */
  openProgram: Program | null;
  compile: CompileWatch;
  /** A compile was rejected since the last tab click or reload (B5). */
  tabBlankedByError: boolean;
};

// Extractors run once per state and their module state resets on reload,
// as the page's open file and compile do.
let editor: EditorWatch = NO_FILE;
let watch: CompileWatch = IDLE_WATCH;
let lastRequestId = 0;
let tabBlankedByError = false;
let compiledText = '';
let otherFileOpened = false;

/**
 * The compile watch, the source last compiled and whether this state's action
 * selected a file other than the one open (which clears the console's
 * draft, B3), as sessionCell left them for this state. Only extractors
 * registered after sessionCell (in modules importing this one) may read it,
 * as extractors run in registration order.
 */
export const compiledSession = (): { watch: CompileWatch; text: string; otherFileOpened: boolean } => ({
  watch,
  text: compiledText,
  otherFileOpened,
});

/** The compile watch after this state's action and what the page shows. */
function nextWatch(state: State, openProgram: Program | null, opened: string | null): CompileWatch {
  const request = compileRequestOf(state.lastAction, openProgram, state);
  let next = watch;
  if (request.kind === 'compile') {
    lastRequestId += 1;
    compiledText = request.text;
    next = transition(next, { type: 'compileClicked', requestId: lastRequestId, program: request.program });
  } else if (opened !== null) {
    next = transition(next, { type: 'fileOpened', name: opened });
  }
  if (isInterrupt(state.lastAction)) next = transition(next, { type: 'interrupted' });
  if (next.status === 'compiling') {
    const outcome = readOutcome(next.program, readDebugger(state.document));
    if (outcome !== null) next = transition(next, { type: 'settled', requestId: next.requestId, outcome });
  }
  return next;
}

/** A compile was rejected in this state; it can be clicked and rejected within one. */
const isNewlyRejected = (before: CompileWatch, after: CompileWatch): boolean =>
  after.status === 'rejected' && (before.status !== 'rejected' || before.requestId !== after.requestId);

/**
 * A compile that could fail stopped being followed before it settled, as when
 * another Compile supersedes it: its error may still land and blank the tab.
 */
const isUnfollowedFailure = (before: CompileWatch, after: CompileWatch): boolean =>
  before.status === 'compiling' &&
  before.program.expected !== 'starts' &&
  (after.status === 'idle' || after.requestId !== before.requestId);

function nextModel(state: State): SessionModel {
  const action = pageActionOf(state.lastAction, state.document);
  const event = editorEventOf(state.lastAction, state.document);
  const openBefore = editor.status === 'open' ? editor.name : null;
  if (event !== null) editor = editorTransition(editor, event);
  const openProgram =
    editor.status === 'open' ? programOfFile(editor.name, editorTextOf(state.document)) : null;
  const opened = event?.type === 'fileOpened' ? event.name : null;
  otherFileOpened = opened !== null && opened !== openBefore;
  const before = watch;
  watch = nextWatch(state, openProgram, opened);
  if (action === 'tab' || action === 'reload') tabBlankedByError = false;
  if (isNewlyRejected(before, watch) || isUnfollowedFailure(before, watch)) tabBlankedByError = true;
  return { action, editor, openProgram, compile: watch, tabBlankedByError };
}

/** The session model: last action, open file, compile watch and the B5 flag. */
export const sessionCell = extract((state): SessionModel => nextModel(state));

/** Whether the last action clicked the onboarding tour's Skip button. */
export const tourSkipClickedCell = extract(
  (state): boolean => clickLabel(state.lastAction) === 'Skip',
);

/** Whether the onboarding tour's tooltip is shown. */
export const tourOpenCell = extract(
  (state): boolean => state.document.querySelector(DEBUGGER_SELECTORS.tourSkip) !== null,
);

/** Whether localStorage holds the e2e folder with every e2e program. */
export const fileSystemSeededCell = extract((state): boolean => {
  try {
    const raw = state.window.localStorage.getItem('fileSystem');
    const root = raw ? (JSON.parse(raw) as { children?: Record<string, unknown> }) : null;
    const folder = root?.children?.[E2E_FOLDER] as { children?: Record<string, unknown> } | undefined;
    return E2E_PROGRAM_NAMES.every((name) => folder?.children?.[name] !== undefined);
  } catch {
    return false;
  }
});

/** Whether the page is on the debugger route. */
export const debuggerRouteCell = extract((state): boolean =>
  /^\/debugger(?:\/|$)/.test(state.window.location.pathname),
);
