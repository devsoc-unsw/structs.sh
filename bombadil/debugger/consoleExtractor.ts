// Bombadil extraction for the debugger console (2b.3): reads its input with
// its caret and the visible mirror of it with its cursor, and turns the last action into console events for
// consoleWatch.ts. stepExtractor.ts drives it once per state, in this order:
// the session change, what was typed, stepWatch's observe (with mayWait from
// here), then the program's own end. Its module state resets on reload, as
// the page's console does.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import type { CompileWatch } from './compileWatch.ts';
import { consoleProblem, growthProblem, outputShownOf } from './consoleChecks.ts';
import { inputCaretOf, inputValueOf, NO_CONSOLE_SESSION, transition, type ConsoleEvent, type ConsoleWatch } from './consoleWatch.ts';
import { caretProblem, LINE_KEYS, type LineEvent, type ShownInput } from './draftLine.ts';
import { CONSOLE_INPUT, CUSTOM_ACTIONS, customActionOf } from './editorExtractor.ts';
import { expectedRun, pathOf, type ExpectedRun } from './stdinRun.ts';
import type { StepAction, StepWatch } from './stepWatch.ts';

/** How much of the mirror's text is before its cursor, which its `<span>` draws at its start. */
function drawnCaretOf(doc: Document, mirror: Element | null): number | null {
  const cursor = mirror?.querySelector('span');
  if (!mirror || !cursor) return null;
  const before = doc.createRange();
  before.setStart(mirror, 0);
  before.setEndBefore(cursor);
  return before.toString().length;
}

/** The hidden `<input>` and the visible mirror just before it, or null while the console is not on the page. */
export function readConsoleInput(doc: Document): ShownInput | null {
  const input = doc.querySelector<HTMLInputElement>(CONSOLE_INPUT);
  if (!input) return null;
  const mirror = input.previousElementSibling;
  const start = input.selectionStart ?? 0;
  return {
    value: input.value,
    start,
    end: input.selectionEnd ?? start,
    mirror: mirror?.textContent ?? '',
    drawn: drawnCaretOf(doc, mirror),
  };
}

/** The console's input and its mirror. Stateless. */
export const consoleInputCell = extract((state): ShownInput | null => readConsoleInput(state.document));

export const isConsoleFocused = (doc: Document): boolean => doc.activeElement?.matches(CONSOLE_INPUT) ?? false;

const ENTER = 13;

const isLineKey = (code: number): code is keyof typeof LINE_KEYS => Object.hasOwn(LINE_KEYS, code);

/** What a real key or text does to the console's line, with Enter as 'enter', or null: they count only while its input has focus. */
export function lineEventOf(action: Action | null, doc: Document): LineEvent | 'enter' | null {
  if (!action || typeof action !== 'object' || !isConsoleFocused(doc)) return null;
  if ('TypeText' in action) return { type: 'typed', text: String(action.TypeText.text) };
  if (!('PressKey' in action)) return null;
  const { code } = action.PressKey;
  return code === ENTER ? 'enter' : isLineKey(code) ? LINE_KEYS[code] : null;
}

/** What the last action typed into the console. Real keys count only while its input has focus; custom actions press theirs on it. */
function typingEventsOf(action: Action | null, doc: Document): ConsoleEvent[] {
  const typed = lineEventOf(action, doc);
  if (typed !== null) return [typed === 'enter' ? { type: 'submitted' } : typed];
  const custom = customActionOf(action);
  switch (custom?.name) {
    case CUSTOM_ACTIONS.sendKey:
      return [{ type: custom.args[0] === 'd' ? 'inputEnded' : 'interrupted' }];
    case CUSTOM_ACTIONS.enterAndStep:
      return custom.args[0] === 'endAfter' ? [{ type: 'submitted' }, { type: 'inputEnded' }] : [{ type: 'submitted' }];
    case CUSTOM_ACTIONS.playThenEnter:
      return [{ type: 'submitted' }];
    case CUSTOM_ACTIONS.stepThenInterrupt:
    case CUSTOM_ACTIONS.compileThenInterrupt:
      return [{ type: 'interrupted' }];
    // enterThenCompile sends its line to the session it leaves, never to the new one.
    default:
      return [];
  }
}

const isInterruptKey = (action: Action | null): boolean => customActionOf(action)?.args[0] === 'c';

/**
 * The last action as far as the timeline goes, when it is one of the console's
 * custom actions or a key typed into it, else null. `inputSent`: a line or
 * the end of input reached the program.
 */
function consoleStepActionOf(action: Action | null, doc: Document, inputSent: boolean): StepAction | null {
  if (action && typeof action === 'object' && 'PressKey' in action && isConsoleFocused(doc)) {
    return inputSent ? 'input' : 'other';
  }
  switch (customActionOf(action)?.name) {
    case CUSTOM_ACTIONS.sendKey:
      return inputSent ? 'input' : isInterruptKey(action) ? 'interrupt' : 'other';
    case CUSTOM_ACTIONS.enterAndStep:
      return inputSent ? 'inputAndForward' : 'forward';
    case CUSTOM_ACTIONS.playThenEnter:
      return inputSent ? 'playThenInput' : 'play';
    case CUSTOM_ACTIONS.stepThenInterrupt:
      return 'interrupt';
    // enterThenCompile and compileThenInterrupt compile: debuggerExtractor.ts follows that.
    default:
      return null;
  }
}

type StartedCompile = Extract<CompileWatch, { status: 'started' }>;
const isModelled = (compile: CompileWatch): compile is StartedCompile =>
  compile.status === 'started' && compile.program.expected === 'starts';

/** How the compiled program runs on the input so far: modelled only for an original source, perhaps with outcome-keeping snippets. */
function runOf(compile: CompileWatch, watch: ConsoleWatch): ExpectedRun {
  if (!isModelled(compile) || watch.status === 'noSession') return { status: 'unknown' };
  return expectedRun(compile.program.name, watch.input);
}

/** What the session's steps depend on besides its source: the path the input leads to, or the whole input when that is not modelled. */
function inputPathOf(compile: CompileWatch, watch: ConsoleWatch): string {
  if (watch.status === 'noSession') return '';
  const path = isModelled(compile) ? pathOf(compile.program.name, watch.input) : null;
  return path ?? JSON.stringify(watch.input);
}

/**
 * The console watch, how its program should run, the path its input leads to
 * (sameProgramSameSteps), and what the console lines show against the watch,
 * the run, the steps taken and the lines shown one state earlier
 * (consoleChecks.ts): null when right. `caret` likewise for the input's caret
 * and the drawn cursor (draftLine.ts, B12).
 */
export type ConsoleModel = { watch: ConsoleWatch; run: ExpectedRun; path: string; problem: string | null; caret: string | null };

let consoleWatch: ConsoleWatch = NO_CONSOLE_SESSION;
/** The console lines the last state showed, and the session they were in. */
let shownBefore: { requestId: number; lines: readonly string[] } | null = null;

/** What the lines show against those of the state before in the same session; remembers them for the next state. */
function growthSinceLast(consoleLines: readonly string[]): string | null {
  if (consoleWatch.status === 'noSession') {
    shownBefore = null;
    return null;
  }
  const { requestId } = consoleWatch;
  const before = shownBefore?.requestId === requestId ? shownBefore.lines : [];
  shownBefore = { requestId, lines: consoleLines };
  return growthProblem(before, consoleLines);
}

/**
 * Before the step watch's observe: the session change, then what the last
 * action typed. Returns the timeline action it stands for (or null) and
 * whether the program may wait for input now: it reads input, the input has
 * not ended and the input so far does not end its run.
 */
export function consoleBeforeStep(
  state: State,
  compile: CompileWatch,
  readsInput: boolean,
): { action: StepAction | null; mayWait: boolean } {
  const session: ConsoleEvent =
    compile.status === 'started' ? { type: 'sessionStarted', requestId: compile.requestId } : { type: 'sessionGone' };
  consoleWatch = transition(consoleWatch, session);
  const inputBefore = consoleWatch.status === 'noSession' ? null : consoleWatch.input;
  for (const event of typingEventsOf(state.lastAction, state.document)) {
    consoleWatch = transition(consoleWatch, event);
  }
  const inputSent = consoleWatch.status !== 'noSession' && consoleWatch.input !== inputBefore;
  const eof = consoleWatch.status !== 'noSession' && consoleWatch.input.eof;
  const mayWait = readsInput && !eof && runOf(compile, consoleWatch).status !== 'ends';
  return { action: consoleStepActionOf(state.lastAction, state.document, inputSent), mayWait };
}

/** After the observe: the program came to its own end. Returns the console model for this state and its console lines. */
export function consoleAfterStep(
  doc: Document,
  compile: CompileWatch,
  step: StepWatch,
  consoleLines: readonly string[],
): ConsoleModel {
  if (step.status === 'finished') consoleWatch = transition(consoleWatch, { type: 'finished', requestId: step.requestId });
  const run = runOf(compile, consoleWatch);
  const path = inputPathOf(compile, consoleWatch);
  // Without a timeline the program is not known, so it may read input.
  const stepped = { shown: outputShownOf(step), readsInput: 'program' in step ? step.program.readsInput : true };
  const grown = growthSinceLast(consoleLines);
  const problem = consoleProblem(consoleWatch, run, stepped, consoleLines) ?? grown;
  const input = readConsoleInput(doc);
  const caret = input && caretProblem(input, { value: inputValueOf(consoleWatch), caret: inputCaretOf(consoleWatch) });
  return { watch: consoleWatch, run, path, problem, caret };
}
