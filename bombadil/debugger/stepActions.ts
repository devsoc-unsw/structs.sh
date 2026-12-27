// Guided Bombadil actions for stepping through debugger sessions (2b.1).
// After the tour, seeding and the root folder (debuggerActions.ts) they open
// every folder, as the short e2e programs are in one of them, then open
// a program and compile it, then mostly step forward, so short programs end
// several times a minute, and step back and forward again, also after the
// end. Now and then they open another file, edit, toggle the theme and tabs,
// recompile, or click Step forward and Compile in one go (stepThenCompile).
// While a step is fetched or the step buttons recover they only wait, so a
// later action never hides a time-limited property's subject.
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import { waitOnce } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { clickableTargets, clicksOn, closedFolderClicks, fileClicks, panels, setupActions, showFiles, theme, toClick } from './debuggerActions.ts';
import { DEBUGGER_SELECTORS, debuggerCell, sessionCell } from './debuggerExtractor.ts';
import { editorActions, tabClicks } from './editorActions.ts';
import { CUSTOM_ACTIONS, fingerprintLabel } from './editorExtractor.ts';
import { FILE_LABEL } from './filesPage.ts';
import { E2E_PROGRAM_NAMES } from './programs.ts';
import { STEP_ICONS, stepCell } from './stepExtractor.ts';
import type { StepWatch } from './stepWatch.ts';

export type Stepping = Extract<StepWatch, { status: 'ready' | 'waiting' | 'finished' | 'stopped' }>;

/** The Controls bar's button with this icon, enabled or not. */
export const stepButton = (doc: Document, icon: string): HTMLButtonElement | null =>
  doc.querySelector(DEBUGGER_SELECTORS.compile)?.parentElement?.querySelector(icon)?.closest('button') ?? null;

/** The step buttons and Play, when they can be clicked. */
export const stepTargets = extract((state): { back: ClickTarget[]; forward: ClickTarget[]; play: ClickTarget[] } => {
  const doc = state.document;
  const targetsOf = (button: Element | null): ClickTarget[] => {
    const target = button ? clickTarget(doc, state.window, button) : null;
    return target ? [target] : [];
  };
  return {
    back: targetsOf(stepButton(doc, STEP_ICONS.back)),
    forward: targetsOf(stepButton(doc, STEP_ICONS.forward)),
    play: targetsOf(doc.querySelector(DEBUGGER_SELECTORS.play)),
  };
});

export const back = actions(() => stepTargets.current.back.map(toClick));
export const forward = actions(() => stepTargets.current.forward.map(toClick));
export const compile = clicksOn((t) => t.compile);
export const files = fileClicks((t) => t.files);
export const validFiles = fileClicks((t) => t.validFiles);
/** Scroll the label into the Files pane, then let the next action hit-test it again. */
const scrollFile = registerCustomAction('scrollDebuggerFile', async (doc: Document, _win: Window, name: string) => {
  const labels = doc.querySelectorAll(`${DEBUGGER_SELECTORS.fileTree} ${FILE_LABEL}`);
  Array.from(labels).find((label) => label.textContent === name)?.scrollIntoView({ block: 'center' });
});

/** Opening a broken program to restore its text is useful in the console spec. */
export const filesNamed = (names: readonly string[], validOnly = true) => actions(() => {
  if (panels.current.Files) return showFiles.generate();
  const t = clickableTargets.current;
  const visible = validOnly ? t.validFiles : t.files;
  const clicks = visible.filter((target) => names.includes(fingerprintLabel(target.fingerprint) ?? '')).map(toClick);
  if (clicks.length || !panels.current.mobile) return clicks;
  return t.offscreenFiles
    .filter((name) => names.includes(name) && (!validOnly || t.validFileNames.includes(name)))
    .map((name) => scrollFile(name));
});
/** The e2e programs end within 41 steps; the bundled examples run far longer. */
const e2eFiles = filesNamed(E2E_PROGRAM_NAMES);
export const inputFile = filesNamed(['sum_input.c']);

/**
 * Clicks Step forward, then Compile while that step is still being fetched:
 * the page starts the fetch in a microtask, so Compile is clicked just after it.
 */
const stepThenCompile = registerCustomAction(CUSTOM_ACTIONS.stepThenCompile, async (doc: Document) => {
  stepButton(doc, STEP_ICONS.forward)?.click();
  await Promise.resolve();
  doc.querySelector<HTMLElement>(DEBUGGER_SELECTORS.compile)?.click();
});

const stepThenCompileAction = actions(() => (stepTargets.current.forward.length > 0 ? [stepThenCompile()] : []));

/** Odds of the rarer actions during a session: file switches, edits, theme, tabs and waiting. */
export const sideActions: [number, ActionGenerator<ActionTemplate>][] = [
  [2, files],
  [2, editorActions],
  [2, theme],
  [1, tabClicks],
  [1, waitOnce],
];

/** No session: compile the open program if it should start, else open one that does or fix the text. */
function startingActions(): ActionGenerator<ActionTemplate> {
  const expected = sessionCell.current.openProgram?.expected;
  const compileWeight = expected === 'starts' ? 12 : expected === 'either' ? 2 : 0;
  return weighted([
    [compileWeight, compile],
    [6, e2eFiles],
    [2, inputFile],
    [1, validFiles],
    [expected === 'starts' ? 1 : 3, editorActions],
    [1, theme],
    [1, tabClicks],
  ]);
}

/**
 * In a running session: mostly forward, rarely restarting, so programs reach
 * their end. A program waiting for input is soon left for another.
 */
function readyActions(watch: Stepping): ActionGenerator<ActionTemplate> {
  const latest = watch.steps.length - 1;
  const waitingForInput = watch.program.readsInput && latest >= 0 && watch.index === latest;
  return weighted([
    [waitingForInput ? 10 : 80, forward],
    [waitingForInput ? 3 : 10, back],
    [waitingForInput ? 3 : 1, compile],
    [watch.index === latest ? 1 : 0, stepThenCompileAction],
    [waitingForInput ? 3 : 0, e2eFiles],
    ...sideActions,
  ]);
}

/** After the end: step back and forward again, recompile, or move on to another program. */
const finishedActions = weighted([
  [8, back],
  [8, forward],
  [3, compile],
  [3, e2eFiles],
  ...sideActions,
]);

/** Whether the step buttons are still disabled after a step or the end arrived (stepControlsRecover). */
export function isRecovering(watch: Stepping): boolean {
  const { back: backTargets, forward: forwardTargets } = stepTargets.current;
  if (watch.status === 'ready' || watch.status === 'waiting') return forwardTargets.length === 0;
  const latest = watch.steps.length - 1;
  return (watch.index > 0 && backTargets.length === 0) || (watch.index < latest && forwardTargets.length === 0);
}

/** The compiler status sits left of the step buttons, which shift when it goes: a click then misses them. */
export function isCompilerLoading(): boolean {
  const page = debuggerCell.current;
  return page.kind === 'present' && page.compilerLoad.kind === 'loading';
}

/** The stepping action generator: setup first, then starting, stepping or waiting on the session. */
export const steppingActions: ActionGenerator<ActionTemplate> = actions(() => {
  const setup = setupActions();
  if (setup !== null) return setup;
  const folders = closedFolderClicks();
  if (folders.length > 0) return folders;
  if (sessionCell.current.compile.status === 'compiling' || isCompilerLoading()) return ['Wait'];
  const { watch } = stepCell.current;
  switch (watch.status) {
    case 'noSession':
      return startingActions().generate();
    // Play is never clicked here, so no buffer starts.
    case 'fetching':
    case 'fetchingThenPlay':
    case 'buffering':
    case 'broken':
      return ['Wait'];
    // A program waiting for input is stepped as any reading program; one stopped by Ctrl+C as one that finished.
    case 'ready':
    case 'waiting':
      return isRecovering(watch) ? ['Wait'] : readyActions(watch).generate();
    case 'finished':
    case 'stopped':
      return isRecovering(watch) ? ['Wait'] : finishedActions.generate();
    default:
      return watch satisfies never;
  }
});
