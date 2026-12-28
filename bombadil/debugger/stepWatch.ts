// Follows one debugger session's timeline as the user steps forward and back,
// plays and moves the slider, as a pure reducer over what the page showed.
// Steps are remembered as first seen, so showing a step again must show the
// same line; steps a buffer loaded, or shown while another file was open
// (which hides the line), are filled in when their line is first shown.
// A program reading console input may wait at a step (2b.3, inputWatch.ts).
// Contradictions end in `broken`, which steppingConsistent forbids.
import { earlyStopOf, fetchedThenPlay, inBuffer, jumped, playFrom } from './bufferWatch.ts';
import { fetched, movingStatus, withSliderInFetch } from './fetchWatch.ts';
import { forwardWhileWaiting, interrupted, playThenInput, playWhileWaiting } from './inputWatch.ts';
import {
  broken,
  isEnded,
  isLineOf,
  latestOf,
  moved,
  withStatus,
  type Broken,
  type Live,
  type Plain,
  type Step,
  type StepAction,
  type StepPage,
  type StepSession,
  type StepWatch,
  type WatchedAction,
} from './stepTimeline.ts';

export {
  BUFFER_STEPS,
  type Step,
  type StepAction,
  type SteppedProgram,
  type StepPage,
  type StepSession,
  type StepWatch,
} from './stepTimeline.ts';

export { endLineOf, mergeRuns, STOPPED_LINE, type Run } from './stepRuns.ts';

export const NO_SESSION: StepWatch = { status: 'noSession' };

const describeButtons = (page: Pick<StepPage, 'backDisabled' | 'forwardDisabled'>): string =>
  `back ${page.backDisabled ? 'disabled' : 'enabled'} and forward ${page.forwardDisabled ? 'disabled' : 'enabled'}`;

function fromReady(state: Plain, action: WatchedAction, page: StepPage, mayWait: boolean): Live | Broken {
  if (typeof action === 'object') return jumped(state, action.jumpTo, page);
  const atLatest = state.index === latestOf(state);
  switch (action) {
    case 'forward':
    case 'inputAndForward':
      return atLatest ? fetched(state, page, mayWait) : moved(state, 'forward');
    case 'back':
    case 'other':
    case 'input':
      return moved(state, action);
    case 'play':
      return playFrom(state, page, earlyStopOf(mayWait));
    case 'stepThenPlay':
      return atLatest ? fetchedThenPlay(state, page, mayWait) : playFrom(moved(state, 'forward'), page, earlyStopOf(mayWait));
    case 'playThenInput':
      return playThenInput(state, page);
    case 'interrupt':
      return interrupted(state, page);
    default:
      return action satisfies never;
  }
}

/** The program waits for input: moves as in ready, but at the latest step Step forward and Play find nothing new until input comes. */
function fromWaiting(state: Extract<Plain, { status: 'waiting' }>, action: WatchedAction, page: StepPage, mayWait: boolean): Live | Broken {
  if (typeof action === 'object') return jumped(state, action.jumpTo, page);
  const atLatest = state.index === latestOf(state);
  switch (action) {
    case 'forward':
      return atLatest ? forwardWhileWaiting(state, page) : moved(state, action);
    case 'back':
    case 'other':
      return moved(state, action);
    case 'input':
      return withStatus(state, 'ready');
    case 'inputAndForward':
      return fromReady(withStatus(state, 'ready'), 'forward', page, mayWait);
    case 'play':
      return playWhileWaiting(state, page);
    case 'stepThenPlay': {
      const stepped = atLatest ? forwardWhileWaiting(state, page) : moved(state, 'forward');
      return stepped.status === 'waiting' ? playWhileWaiting(stepped, page) : stepped;
    }
    case 'playThenInput':
      return playThenInput(state, page);
    case 'interrupt':
      return interrupted(state, page);
    default:
      return action satisfies never;
  }
}

/** After the end (finished or stopped): Play is disabled, so stepThenPlay and inputAndForward are only Step forward there, and Ctrl+C does nothing. */
function fromEnded(state: Plain, action: WatchedAction, page: StepPage): Live | Broken {
  if (typeof action === 'object') return jumped(state, action.jumpTo, page);
  return moved(state, action === 'stepThenPlay' || action === 'inputAndForward' ? 'forward' : action);
}

/**
 * Play and stepThenPlay during a single fetch, and slider jumps with Play
 * waiting for it, are treated as nothing else happening (never generated);
 * Ctrl+C there ends the session. withSliderInFetch has taken other jumps.
 */
function advance(state: Live, action: WatchedAction, page: StepPage, mayWait: boolean): Live | Broken {
  switch (state.status) {
    case 'ready':
      return fromReady(state, action, page, mayWait);
    case 'waiting':
      return fromWaiting(state, action, page, mayWait);
    case 'fetching':
      return action === 'interrupt' ? interrupted(state, page) : fetched(state, page, mayWait);
    case 'fetchingThenPlay':
      return action === 'interrupt' ? interrupted(state, page) : fetchedThenPlay(state, page, mayWait);
    case 'buffering':
      return action === 'interrupt' ? interrupted(state, page) : inBuffer(state, action, page, earlyStopOf(mayWait));
    case 'finished':
    case 'stopped':
      return fromEnded(state, action, page);
    default:
      return state satisfies never;
  }
}

/** A step whose line shows for the first time must be on a line of the program, which is remembered. */
function withShownLine(state: Live, page: StepPage): Live | Broken {
  const { index, program } = state;
  const { line } = page;
  if (index < 0 || page.index !== index || line === 'hidden' || state.steps[index].line !== null) return state;
  if (!isLineOf(line, program.lineCount)) {
    return broken(state.requestId, `expected step ${index} on a line from 1 to ${program.lineCount}, shown line ${line}`);
  }
  const steps = state.steps.map((step, i) => (i === index ? { ...step, line } : step));
  return { ...state, steps };
}

/** The step buttons this state expects: the spinner's own rule while it shows. */
function expectedButtons(state: Live, page: StepPage): { backDisabled: boolean; forwardDisabled: boolean } | null {
  const latest = latestOf(state);
  const bothDisabled = { backDisabled: true, forwardDisabled: true };
  switch (state.status) {
    case 'fetching':
    case 'fetchingThenPlay':
      return bothDisabled;
    case 'buffering':
      return page.buffering ? { backDisabled: state.index <= 0, forwardDisabled: state.index === page.max } : bothDisabled;
    case 'ready':
    case 'waiting':
    case 'finished':
    case 'stopped':
      // Both are disabled for a moment after a step or the end arrives, also below the latest step if the slider moved (stepControlsRecover bounds it).
      if (page.backDisabled && page.forwardDisabled && (state.index >= 0 || latest === -1)) return null;
      return { backDisabled: state.index <= 0, forwardDisabled: isEnded(state) && state.index === latest };
    default:
      return state satisfies never;
  }
}

function buttonProblem(state: Live, page: StepPage): string | null {
  const want = expectedButtons(state, page);
  if (want === null || (page.backDisabled === want.backDisabled && page.forwardDisabled === want.forwardDisabled)) return null;
  return `expected ${describeButtons(want)} at step ${state.index} of ${latestOf(state)} (${state.status}), shown ${describeButtons(page)}`;
}

/** What the page shows that this state rules out, or null. Variables are checked apart. */
function pageProblem(state: Live, page: StepPage): string | null {
  const latest = latestOf(state);
  // Before the first step is shown the slider says 0 once there are steps (B11).
  const unshown = state.index === -1 && latest >= 0 && page.index === 0 && (page.line === null || page.line === 'hidden');
  if (page.max !== latest || (page.index !== state.index && !unshown)) {
    return `expected step ${state.index} of ${latest}, shown step ${page.index} of ${page.max}`;
  }
  if (page.buffering && state.status !== 'buffering') {
    return `expected no buffer (Play's spinner) at step ${state.index} (${state.status}), shown one`;
  }
  if (state.status !== 'buffering' && page.active === isEnded(state)) {
    return page.active
      ? `expected the finished session to stay ended, shown Play enabled`
      : `expected the session to go on (Play enabled) at step ${state.index}, shown it ended`;
  }
  const line = state.index === -1 ? null : state.steps[state.index].line;
  if (page.line !== 'hidden' && page.line !== line) {
    return `expected line ${line} at step ${state.index}, shown line ${page.line}`;
  }
  return buttonProblem(state, page);
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/**
 * The variables shown are the step's (B9): a remembered null is filled in,
 * and with no step shown there are none.
 */
function withVariables(state: Live, page: StepPage): Live | Broken {
  const { index, steps } = state;
  const { variables } = page;
  if (variables === null) return state;
  if (index < 0) {
    return variables.length === 0 ? state : broken(state.requestId, `expected no variables before a step is shown, shown [${variables.join(', ')}]`);
  }
  const remembered = steps[index].variables;
  if (remembered === null) return { ...state, steps: steps.map((step, i) => (i === index ? { ...step, variables } : step)) };
  if (sameList(remembered, variables)) return state;
  return broken(
    state.requestId,
    `expected variables [${remembered.join(', ')}] at step ${index}, shown [${variables.join(', ')}]`,
  );
}

/** A new session: an empty timeline in an active session, without a buffer. */
function started(session: NonNullable<StepSession>, page: StepPage): StepWatch {
  const { requestId, program } = session;
  const fresh: Live = { status: 'ready', requestId, program, steps: [], index: -1 };
  const problem = pageProblem(fresh, page);
  return problem === null ? withVariables(fresh, page) : broken(requestId, `a new session of ${program.name}: ${problem}`);
}

/** The watch after one observed state. Never mutates; returns the same object when nothing changes. */
export function observe(state: StepWatch, session: StepSession, action: StepAction, page: StepPage): StepWatch {
  if (session === null) return state.status === 'noSession' ? state : NO_SESSION;
  if (state.status === 'noSession' || state.requestId !== session.requestId) return started(session, page);
  if (state.status === 'broken') return state;
  const { state: from, action: watched } = withSliderInFetch(state, action, page);
  const moving = movingStatus(from, watched, page);
  if (moving !== null) return withStatus(from, moving);
  const advanced = advance(from, watched, page, session.mayWait);
  if (advanced.status === 'broken') return advanced;
  const next = withShownLine(advanced, page);
  if (next.status === 'broken') return next;
  const problem = pageProblem(next, page);
  return problem === null ? withVariables(next, page) : broken(state.requestId, problem);
}
