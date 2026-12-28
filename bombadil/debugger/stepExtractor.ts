// Bombadil extractor for stepping, playing and moving the slider through a
// debugger session (2b.1, 2b.2) and typing into its console (2b.3): runs
// stepWatch.ts's observe once per state, fed by the compile watch sessionCell
// has just updated, by the last action and by the console
// (consoleExtractor.ts), whose model it also returns, as whether the program
// may wait for input links the two. Its module state resets on reload, as
// the page's session does.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { consoleAfterStep, consoleBeforeStep, type ConsoleModel } from './consoleExtractor.ts';
import { compiledSession, DEBUGGER_SELECTORS, readDebugger } from './debuggerExtractor.ts';
import { CUSTOM_ACTIONS, customActionOf, SLIDER_INPUT, textHash } from './editorExtractor.ts';
import { jumpFromKey, jumpsFromMove, jumpsFromPointer, type SliderMove } from './sliderJumps.ts';
import { NO_SESSION, observe, type StepAction, type StepPage, type StepSession, type StepWatch } from './stepWatch.ts';

/** The step buttons' icons; the buttons have no label. */
export const STEP_ICONS = {
  back: '[data-testid="UndoIcon"]',
  forward: '[data-testid="RedoIcon"]',
} as const;

export const SLIDER = '.MuiSlider-root';

/**
 * Source that reads stdin: sum_input.c and the bundled list_length_recursive.c
 * call scanf. Such a program may wait at a step for console input.
 */
const READS_INPUT = /\b(?:scanf|getchar|fgets|gets|getline|fgetc|getc|fread)\s*\(|\bstdin\b/;

/** Whether Play shows its spinner: a buffer is loading steps. */
export const isBuffering = (doc: Document): boolean =>
  doc.querySelector(DEBUGGER_SELECTORS.play)?.querySelector('[role="progressbar"]') != null;

/** Whether the slider's input has keyboard focus, so keys move it. */
export const isSliderFocused = (doc: Document): boolean => doc.activeElement?.matches(SLIDER_INPUT) ?? false;

/** Where a pointer at `x` puts the slider, from its box and last step now (unchanged by the action, or final once a buffer is over). */
function pointerJump(x: number, doc: Document, max: number): StepAction {
  const box = doc.querySelector(SLIDER)?.getBoundingClientRect();
  return box && max >= 0 ? { jumpTo: jumpsFromPointer(x, box, max) } : 'other';
}

/**
 * Whether a drag started on the slider. Its box, not the element now under
 * the point: a drag from the thumb at either end moves the thumb away.
 */
function isOnSlider(point: { x: number; y: number }, doc: Document): boolean {
  const box = doc.querySelector(SLIDER)?.getBoundingClientRect();
  return box !== undefined && point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
}

/** A click, told apart by the control under its point: the step buttons' fingerprints are the same. */
function clickActionOf(point: { x: number; y: number }, doc: Document, max: number): StepAction {
  const hit = doc.elementFromPoint(point.x, point.y);
  const button = hit?.closest('button');
  if (button?.querySelector(STEP_ICONS.forward)) return 'forward';
  if (button?.querySelector(STEP_ICONS.back)) return 'back';
  if (hit?.closest(DEBUGGER_SELECTORS.play)) return 'play';
  return hit?.closest(SLIDER) ? pointerJump(point.x, doc, max) : 'other';
}

/** stepThenSlide: the slider moved before the new step came, so from and among the steps up to `latest`, the one shown then. */
function stepThenSlideOf(move: SliderMove, doc: Document, latest: number): StepAction {
  const box = doc.querySelector(SLIDER)?.getBoundingClientRect();
  return box ? { stepThenJumpTo: jumpsFromMove(move, latest, latest, box) } : 'forward';
}

/** The last action, as far as the timeline goes. `shownBefore` is the slider value before it, which keys move from. */
export function stepActionOf(action: Action | null, doc: Document, max: number, shownBefore: number): StepAction {
  if (!action || typeof action !== 'object') return 'other';
  if ('Click' in action) return clickActionOf(action.Click.point, doc, max);
  if ('MouseDrag' in action) {
    const { from, to } = action.MouseDrag;
    return isOnSlider(from, doc) ? pointerJump(to.x, doc, max) : 'other';
  }
  if ('PressKey' in action && isSliderFocused(doc) && max >= 0) {
    const jump = jumpFromKey(action.PressKey.code, shownBefore, max);
    return jump === null ? 'other' : { jumpTo: [jump] };
  }
  const custom = customActionOf(action);
  if (custom?.name === CUSTOM_ACTIONS.stepThenSlide) return stepThenSlideOf(custom.args[0] as SliderMove, doc, shownBefore);
  return custom?.name === CUSTOM_ACTIONS.stepThenPlay ? 'stepThenPlay' : 'other';
}

/**
 * The Configure tab's Stack Variable list, one `type name` per variable, or
 * null when that tab or section is not shown.
 */
function readVariables(doc: Document): string[] | null {
  const selected = doc.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim();
  if (selected !== 'Configure') return null;
  const header = Array.from(doc.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === 'Stack Variable',
  );
  const section = header?.nextElementSibling;
  if (!section) return null;
  return Array.from(section.querySelectorAll('.syntax-highlighter-custom'), (el) => el.textContent?.trim() ?? '');
}

const lineCountOf = (text: string): number => text.split('\n').length;

/**
 * The started session from the compile watch, with its compiled source's
 * hash, after the console has taken this state's typing (which decides
 * whether the program may wait), and the timeline action the console made.
 */
function sessionOf(state: State): { session: StepSession; source: string | null; consoleAction: StepAction | null } {
  const { watch, text } = compiledSession();
  const readsInput = READS_INPUT.test(text);
  const { action, mayWait } = consoleBeforeStep(state, watch, readsInput);
  if (watch.status !== 'started') return { session: null, source: null, consoleAction: action };
  const program = { name: watch.program.name, lineCount: lineCountOf(text), readsInput };
  return { session: { requestId: watch.requestId, program, mayWait }, source: textHash(text), consoleAction: action };
}

/** A type with mutable arrays, as extract's JSON type needs. The values are never mutated. */
type Writable<T> = T extends readonly (infer U)[]
  ? Writable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Writable<T[K]> }
    : T;

export type StepModel = {
  watch: Writable<StepWatch>;
  /** The last action, as far as the timeline goes. */
  action: Writable<StepAction>;
  /** After playThenMove: the watch's status at the moment it moved (buffering, unless the buffer was already over). */
  moment: StepWatch['status'] | null;
  /** The hash of the source the session runs, or null without a session. */
  source: string | null;
  console: Writable<ConsoleModel>;
};

/** What the timeline shows, or null while the debugger is not on the page. Whether a line is wrongly highlighted in another file is highlightInOwnFile's to say. */
export function readStepPage(doc: Document): StepPage | null {
  const page = readDebugger(doc);
  if (page.kind !== 'present') return null;
  return {
    max: page.timelineMax,
    index: page.timelineIndex,
    line: compiledSession().otherFileOpen ? 'hidden' : page.highlightedLine,
    variables: readVariables(doc),
    active: !page.playDisabled,
    backDisabled: page.backDisabled,
    forwardDisabled: page.forwardDisabled,
    buffering: isBuffering(doc),
  };
}

/** The page a custom action saw during a buffer, and the timeline action it then took. */
export type BufferMoment = { page: StepPage; action: StepAction };

// Custom actions run in the page like extractors, so they share this module's state.
let bufferMoment: BufferMoment | null = null;

/** Records what playThenMove saw just before its move, for the next state to observe first. */
export function recordBufferMoment(moment: BufferMoment): void {
  bufferMoment = moment;
}

let stepWatch: StepWatch = NO_SESSION;
/** The slider value (aria-valuenow) and the session the last state showed. */
let shownBefore = -1;
let sessionBefore: StepSession = null;

/** The watch after this state, observing first the buffer moment playThenMove recorded, if it was the last action. */
function nextWatch(
  state: State,
  page: StepPage,
  session: StepSession,
  consoleAction: StepAction | null,
): { action: StepAction; moment: StepWatch['status'] | null } {
  const moment = customActionOf(state.lastAction)?.name === CUSTOM_ACTIONS.playThenMove ? bufferMoment : null;
  bufferMoment = null;
  if (moment !== null) {
    // The moment came before the move, which may have been Compile.
    stepWatch = observe(stepWatch, sessionBefore, 'play', moment.page);
    const between = stepWatch.status;
    stepWatch = observe(stepWatch, session, moment.action, page);
    return { action: moment.action, moment: between };
  }
  const action = consoleAction ?? stepActionOf(state.lastAction, state.document, page.max, shownBefore);
  stepWatch = observe(stepWatch, session, action, page);
  return { action, moment: null };
}

function nextStepModel(state: State): StepModel {
  const { session, source, consoleAction } = sessionOf(state);
  const page = readStepPage(state.document);
  let action: StepAction = 'other';
  let moment: StepWatch['status'] | null = null;
  // While the page is loading there is nothing to compare; a reload has reset the watch anyway.
  if (page !== null) {
    ({ action, moment } = nextWatch(state, page, session, consoleAction));
    shownBefore = page.index;
    sessionBefore = session;
  }
  const debuggerPage = readDebugger(state.document);
  const consoleLines = debuggerPage.kind === 'present' ? debuggerPage.consoleLines : [];
  const consoleModel = consoleAfterStep(state.document, compiledSession().watch, stepWatch, consoleLines);
  return {
    watch: stepWatch as Writable<StepWatch>,
    action: action as Writable<StepAction>,
    moment,
    source,
    console: consoleModel as Writable<ConsoleModel>,
  };
}

/** The step watch, the last timeline action, the session's source and the console model. Registered after sessionCell, which it reads. */
export const stepCell = extract((state): StepModel => nextStepModel(state));
