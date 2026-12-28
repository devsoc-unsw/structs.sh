// Checkpoint 2b.1 and 2b.2 properties for stepping, playing and moving the
// slider through a debugger session, which 2b.3 extends to programs waiting
// for console input and Ctrl+C. The timeline model lives in stepWatch.ts,
// bufferWatch.ts and inputWatch.ts (unit tested in Node), the extractor in
// stepExtractor.ts.
import { always, eventually } from '@antithesishq/bombadil';
import { isHighlightInOwnFile } from './debuggerChecks.ts';
import { debuggerCell, sessionCell } from './debuggerExtractor.ts';
import { stepCell } from './stepExtractor.ts';
import { endLineOf, mergeRuns, type Run, type StepWatch } from './stepWatch.ts';

const stepWatch = (): StepWatch => stepCell.current.watch;

/** Stepping never contradicts the timeline seen so far (stepWatch.ts's observe). Variables are compared only at the latest step until B9 is fixed. */
export const steppingConsistent = always(
  // A Compile inside a buffer starts a new watch, so the moment before it is checked on its own.
  () => stepWatch().status !== 'broken' && stepCell.current.moment !== 'broken',
);

/** Only the session's own file shows the current line, also after the session ends; steppingConsistent checks which line that is. */
export const highlightInOwnFile = always(() =>
  isHighlightInOwnFile(stepWatch(), sessionCell.current.editor, debuggerCell.current),
);

/** Whenever the watch is in one of these statuses, it leaves them, or its session ends, within 15s. */
function settlesWithin(statuses: readonly StepWatch['status'][]) {
  return always(() => {
    const watch = stepWatch();
    if (!statuses.includes(watch.status) || !('requestId' in watch)) return true;
    const { requestId } = watch;
    return eventually(() => {
      const now = stepWatch();
      return !statuses.includes(now.status) || !('requestId' in now) || now.requestId !== requestId;
    }).within(15, 'seconds');
  });
}

/** A step being fetched (also before a buffer) arrives, or the program ends, within 15s: a step may take 10s. */
export const stepSettles = settlesWithin(['fetching', 'fetchingThenPlay']);

/** A buffer is over within 15s: it loads its steps, reaches the end or waits for input. */
export const bufferSettles = settlesWithin(['buffering']);

/** The step buttons are back to normal: both are disabled for a moment after a step or the end arrives. */
function controlsRecovered(): boolean {
  const watch = stepWatch();
  const page = debuggerCell.current;
  if (page.kind === 'absent') return true;
  switch (watch.status) {
    case 'ready':
    case 'waiting':
      return !page.forwardDisabled;
    case 'finished':
    case 'stopped': {
      const latest = watch.steps.length - 1;
      return (watch.index <= 0 || !page.backDisabled) && (watch.index >= latest || !page.forwardDisabled);
    }
    case 'noSession':
    case 'fetching':
    case 'fetchingThenPlay':
    case 'buffering':
    case 'broken':
      return true;
    default:
      return watch satisfies never;
  }
}

/** Within 5s forward is enabled in a running session, and after the end back and forward work wherever they can. */
export const stepControlsRecover = always(
  () => controlsRecovered() || eventually(controlsRecovered).within(5, 'seconds'),
);

/** An ended session's console says once how the program ended (Ctrl+C's own line when stopped); a running or waiting one says nothing of it, nor a buffer until Play is disabled. */
export const endReported = always(() => {
  const watch = stepWatch();
  const page = debuggerCell.current;
  if (page.kind === 'absent') return true;
  const ends = page.consoleLines.filter((line) => endLineOf(line) !== null).length;
  switch (watch.status) {
    case 'finished':
    case 'stopped':
      return ends === 1;
    case 'ready':
    case 'waiting':
    case 'fetching':
    case 'fetchingThenPlay':
      return ends === 0;
    case 'buffering':
      // The end line comes in the same render as Play disabled, just before the spinner goes.
      return ends === (page.playDisabled ? 1 : 0);
    case 'noSession':
    case 'broken':
      return true;
    default:
      return watch satisfies never;
  }
});

/** How the session stopped after its last step: by its own end, waiting for input, or not known (still going, or Ctrl+C). */
function stopOf(watch: StepWatch): Run['stop'] {
  switch (watch.status) {
    case 'finished':
      return 'ended';
    case 'waiting':
      return 'waiting';
    case 'noSession':
    case 'ready':
    case 'fetching':
    case 'fetchingThenPlay':
    case 'buffering':
    case 'stopped':
    case 'broken':
      return null;
    default:
      return watch satisfies never;
  }
}

// The run known per compiled source (by textHash) and the path its console
// input so far leads to (stdinRun.ts), so sessions with other numbers compare too.
// Property closures survive reloads, unlike extractor state.
const runBySourceAndPath = new Map<string, Run>();

/**
 * Two sessions of the same source text whose input so far leads the program
 * the same way (stdinRun.ts's pathOf: the numbers themselves may differ) visit
 * the same lines in the same order, as far as both got (steps a buffer loaded
 * included), and end or wait for input at the same step.
 */
export const sameProgramSameSteps = always(() => {
  const { watch, source, console: typed } = stepCell.current;
  if (source === null || !('steps' in watch)) return true;
  const key = `${source} ${typed.path}`;
  const seen: Run = { lines: watch.steps.map((step) => step.line), stop: stopOf(watch) };
  const merged = mergeRuns(runBySourceAndPath.get(key) ?? { lines: [], stop: null }, seen);
  if (merged === null) return false;
  runBySourceAndPath.set(key, merged);
  return true;
});
