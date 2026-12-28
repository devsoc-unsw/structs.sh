// Guided Bombadil actions for console input (2b.3). After the tour, seeding
// and opening every folder (as stepActions.ts does) they mostly open the two
// programs that read stdin, sometimes one that reads nothing, and compile.
// In a session they focus the console, type a line (sum_input.c: one to
// three small numbers; list_length_recursive.c: a size from 0 to 3, then
// values; negatives, junk and blank lines rarely) and press Enter, then
// follow the program with Step forward, Play and a click at the slider's end
// until it waits again or ends. Now and then they end the input (Ctrl+D),
// rarely stop the program (Ctrl+C), press Enter together with Step forward,
// Play or Compile, recompile or open another file while it waits (also with a
// half-typed line), and type digits at the prompt after the end. A half-typed
// line is now and then edited with ArrowLeft, ArrowRight, Delete, Backspace
// or a digit at the caret, and entered from there (B12). Words would be shell
// commands (2c).
import { actions, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { closedFolderClicks, setupActions, theme, toClick } from './debuggerActions.ts';
import { sessionCell } from './debuggerExtractor.ts';
import { consoleTargets, enter, inConsole, lineKeys, typeLine } from './consoleFocus.ts';
import { sendKey } from './consoleKeyDown.ts';
import {
  compileThenInterrupt,
  ENTER_AFTER_PLAY,
  enterAndStep,
  enterThenCompile,
  INTERRUPT_AFTER_COMPILE,
  playThenEnter,
  stepThenInterrupt,
} from './consoleKeys.ts';
import type { ConsoleWatch } from './consoleWatch.ts';
import { editorActions, tabClicks } from './editorActions.ts';
import { sliderEndClick } from './sliderActions.ts';
import { back, compile, filesNamed, forward, isCompilerLoading, isRecovering, stepTargets } from './stepActions.ts';
import { stepCell } from './stepExtractor.ts';
import { BUFFER_STEPS, type StepWatch } from './stepWatch.ts';

const SUM = 'sum_input.c';
const LIST = 'list_length_recursive.c';

/** The file with this name, whatever its text: an edit may have broken it, and opening it lets it be restored. */
const sumFile = filesNamed([SUM], false);
const listFile = filesNamed([LIST], false);
const quietFiles = filesNamed(['hello.c', 'counter.c', 'functions.c']);

/** Whether the open file is one of the two programs that read stdin. */
const isReadingFileOpen = (): boolean => {
  const { editor } = sessionCell.current;
  return editor.status === 'open' && (editor.name === SUM || editor.name === LIST);
};

/** Whether the list program has been given its size yet: a line with more than blanks. */
const hasSize = (watch: Extract<ConsoleWatch, { status: 'open' }>): boolean => watch.input.lines.some((line) => line.trim() !== '');

/** A line for the program running: small numbers mostly, a negative or junk rarely. */
function lineFor(watch: Extract<ConsoleWatch, { status: 'open' }>): ActionGenerator<ActionTemplate> {
  const name = sessionCell.current.compile.status === 'started' ? sessionCell.current.compile.program.name : '';
  const lines: [number, string][] =
    name === LIST && !hasSize(watch)
      ? [[8, '[0-3]( [1-9]){0,3}'], [1, '-1'], [1, '[a-z]{1,2}']]
      : [[8, '[1-9]{1,2}( [1-9]){0,2}'], [1, '-[1-9]'], [1, '[a-z]{1,2}']];
  return weighted(lines.map(([weight, regexp]) => [weight, inConsole(() => [typeLine(regexp)])]));
}

const digit = inConsole(() => [typeLine('[1-9]')]);
const endInput = actions(() => [sendKey('d')]);
const interrupt = actions(() => [sendKey('c')]);
const play = actions(() => stepTargets.current.play.map(toClick));
const canStep = (): boolean => stepTargets.current.forward.length > 0;
const canPlay = (): boolean => stepTargets.current.play.length > 0;
const enterAndStepActions = actions(() => (canStep() ? ['enterFirst', 'stepFirst', 'endAfter'].map((order) => enterAndStep(order)) : []));
/** Only while the program must stop for more input: otherwise Play may end it just before Enter, and the line goes to the prompt. */
const canPlayThenEnter = (): boolean => canPlay() && stepCell.current.console.run.status === 'waits';
const playThenEnterActions = actions(() => (canPlayThenEnter() ? ENTER_AFTER_PLAY.map((after) => playThenEnter(after)) : []));
const enterThenCompileAction = actions(() => [enterThenCompile()]);
const stepThenInterruptAction = actions(() => (canStep() ? [stepThenInterrupt()] : []));
const compileThenInterruptActions = actions(() => INTERRUPT_AFTER_COMPILE.map((after) => compileThenInterrupt(after)));

/** Now and then: the theme, the Inspect and Configure tabs, and edits. */
const sideActions: [number, ActionGenerator<ActionTemplate>][] = [
  [1, theme],
  [2, tabClicks],
  [1, editorActions],
];

/** Leaving the session: recompiling (a program that reads nothing rarely; now and then with Ctrl+C at once), or opening another program. */
const leaving = (weight: number): [number, ActionGenerator<ActionTemplate>][] => [
  [isReadingFileOpen() ? weight : 1, compile],
  [isReadingFileOpen() ? 1 : 0, compileThenInterruptActions],
  [weight, sumFile],
  [weight, listFile],
  [1, quietFiles],
];

/** No session: compile the open program if it should start, else open a reading one (rarely one that reads nothing). */
function startingActions(): ActionGenerator<ActionTemplate> {
  const expected = sessionCell.current.openProgram?.expected;
  const compileWeight = expected === 'starts' ? 12 : expected === 'either' ? 2 : 0;
  return weighted([
    [compileWeight, compile],
    [expected === 'starts' ? 1 : 0, compileThenInterruptActions],
    [4, sumFile],
    [5, listFile],
    [1, quietFiles],
    [expected === 'starts' ? 1 : 3, editorActions],
    [1, theme],
  ]);
}

type Running = Extract<StepWatch, { status: 'ready' | 'waiting' }>;
type Open = Extract<ConsoleWatch, { status: 'open' }>;
type Closed = Extract<ConsoleWatch, { status: 'closed' }>;

/** A half-typed line, sometimes edited: mostly Enter, alone or with Step forward, Play or Compile; sometimes Ctrl+D (which keeps it), Ctrl+C or leaving it behind. */
const draftActions = (typed: Open) =>
  weighted([
    [20, enter],
    [6, enterAndStepActions],
    [6, playThenEnterActions],
    [2, enterThenCompileAction],
    ...lineKeys(typed, { backspace: 2, left: 6, right: 2, delete: 2 }),
    [typed.caret < typed.draft.length ? 3 : 0, digit],
    [6, endInput],
    [2, interrupt],
    [1, forward],
    ...leaving(1),
  ]);

/** The program waits for input: mostly a line, now and then a blank line, Ctrl+D or Ctrl+C, or leaving it waiting. */
const waitingActions = (typed: Open) =>
  weighted([
    [48, lineFor(typed)],
    [2, enter],
    [typed.input.eof ? 0 : 3, endInput],
    [1, interrupt],
    [1, stepThenInterruptAction],
    [2, forward],
    [2, play],
    [2, back],
    ...leaving(2),
    ...sideActions,
  ]);

/** The program runs: follow it with Step forward, Play (when it would load a buffer) and the slider's end, so Play can load more; type ahead now and then. */
function runningActions(watch: Running, typed: Open): ActionGenerator<ActionTemplate> {
  const latest = watch.steps.length - 1;
  const startsBuffer = watch.steps.length - watch.index < BUFFER_STEPS;
  return weighted([
    [48, forward],
    [startsBuffer ? 48 : 0, play],
    [watch.index < latest ? 32 : 0, sliderEndClick],
    [6, back],
    // Few steps are left once the input has ended: a line typed in them must not reach the program.
    [typed.input.eof ? 60 : 12, lineFor(typed)],
    [typed.input.eof ? 0 : 2, endInput],
    [1, interrupt],
    [watch.index === latest ? 1 : 0, stepThenInterruptAction],
    ...leaving(2),
    ...sideActions,
  ]);
}

/** A running session with an open console. */
function sessionActions(watch: Running, typed: Open): ActionGenerator<ActionTemplate> {
  if (typed.draft !== '') return draftActions(typed);
  const waits = watch.status === 'waiting' && watch.index === watch.steps.length - 1;
  return waits ? waitingActions(typed) : runningActions(watch, typed);
}

/**
 * A line half-typed at the prompt is sent, edited or erased, or another file is
 * opened, which keeps it, but Compile is not clicked: Compile resets the input only when it ends a
 * running session, and the console watch holds no draft without one. Ctrl+C
 * and Ctrl+D do nothing there, so the line stays.
 */
const promptDraftActions = (typed: Closed) =>
  weighted([
    [6, enter],
    ...lineKeys(typed, { backspace: 1, left: 3, right: 1, delete: 1 }),
    [typed.caret < typed.draft.length ? 1 : 0, digit],
    [1, endInput],
    [1, interrupt],
    [1, sumFile],
    [1, listFile],
  ]);

/** After the end: digits at the prompt now and then, stepping back and forward, Ctrl+C or Ctrl+D (which do nothing), or another session. */
function endedActions(typed: ConsoleWatch): ActionGenerator<ActionTemplate> {
  if (typed.status === 'closed' && typed.draft !== '') return promptDraftActions(typed);
  return weighted([
    [consoleTargets.current.focused ? 8 : 3, inConsole(() => [typeLine('[0-9]{1,2}')])],
    [3, back],
    [2, forward],
    [1, interrupt],
    [1, endInput],
    ...leaving(4),
    ...sideActions,
  ]);
}

/** The console action generator: setup first, then starting, typing, stepping or waiting on the session. */
export const consoleActions: ActionGenerator<ActionTemplate> = actions(() => {
  const setup = setupActions();
  if (setup !== null) return setup;
  const folders = closedFolderClicks();
  if (folders.length > 0) return folders;
  if (sessionCell.current.compile.status === 'compiling' || isCompilerLoading()) return ['Wait'];
  const { watch, console: typed } = stepCell.current;
  switch (watch.status) {
    case 'noSession':
      return startingActions().generate();
    case 'fetching':
    case 'fetchingThenPlay':
    case 'buffering':
    case 'broken':
      return ['Wait'];
    case 'ready':
    case 'waiting':
      if (isRecovering(watch)) return ['Wait'];
      return (typed.watch.status === 'open' ? sessionActions(watch, typed.watch) : endedActions(typed.watch)).generate();
    case 'finished':
    case 'stopped':
      return isRecovering(watch) ? ['Wait'] : endedActions(typed.watch).generate();
    default:
      return watch satisfies never;
  }
});
