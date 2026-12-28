// Follows one debugger session's timeline as the user steps forward and back,
// plays and moves the slider, as a pure reducer over what the page showed.
// Steps are remembered as first seen, so showing a step again must show the
// same line; steps a buffer loaded, or shown while another file was open
// (which hides the line), are filled in when their line is first shown.
// A program reading console input may wait at a step (2b.3, inputWatch.ts).
// Contradictions end in `broken`, which steppingConsistent forbids.
import { earlyStopOf, fetchedThenPlay, inBuffer, jumped, playFrom } from './bufferWatch.ts';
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

/** What Step forward at the latest step led to: a new step, still fetching, the end, or nothing for a program that may wait for input. */
function fetched(state: Plain, page: StepPage, mayWait: boolean): Live | Broken {
  const latest = latestOf(state);
  const { requestId, program } = state;
  if (page.max === latest + 1) {
    const { line } = page;
    if (line !== 'hidden' && !isLineOf(line, program.lineCount)) {
      return broken(requestId, `expected step ${latest + 1} on a line from 1 to ${program.lineCount}, shown line ${line}`);
    }
    const step: Step = { line: line === 'hidden' ? null : line, variables: page.variables };
    return { status: 'ready', requestId, program, steps: [...state.steps, step], index: latest + 1 };
  }
  if (page.max !== latest) {
    return broken(requestId, `expected ${latest} or ${latest + 1} as the last step after Step forward, shown ${page.max}`);
  }
  if (!page.active) return withStatus(state, 'finished');
  if (page.forwardDisabled) return withStatus(state, 'fetching');
  if (mayWait) return withStatus(state, 'waiting');
  return broken(
    requestId,
    `expected a new step, the end or a fetch after Step forward at step ${latest} of ${program.name}, shown nothing new with forward enabled: the step did nothing`,
  );
}

/**
 * The page adds a fetched step, then moves to it: for a moment it still shows
 * the step before, with both buttons disabled and the new step's variables.
 * With no step before, the slider shows index 0 but no line yet. Returns the
 * fetching status this is, or null.
 */
function movingStatus(state: Live, action: StepAction, page: StepPage): 'fetching' | 'fetchingThenPlay' | null {
  const latest = latestOf(state);
  const atLatest = state.index === latest;
  // Step forward fetches from ready; with input in the same tick also from waiting.
  const fetches =
    atLatest &&
    ((state.status === 'ready' && (action === 'forward' || action === 'inputAndForward')) ||
      (state.status === 'waiting' && action === 'inputAndForward'));
  const status =
    state.status === 'fetching' || fetches
      ? 'fetching'
      : state.status === 'fetchingThenPlay' || (atLatest && state.status === 'ready' && action === 'stepThenPlay')
        ? 'fetchingThenPlay'
        : null;
  if (status === null || page.max !== latest + 1 || page.buffering) return null;
  const lineBefore = latest === -1 ? null : state.steps[latest].line;
  // The latest step's line may not have been seen yet: then any line of the program will do.
  const isLineBefore =
    latest >= 0 && lineBefore === null && page.line !== 'hidden'
      ? isLineOf(page.line, state.program.lineCount)
      : page.line === 'hidden' || page.line === lineBefore;
  const shownBefore = (latest === -1 ? page.index <= 0 : page.index === latest) && isLineBefore;
  return shownBefore && page.active && page.backDisabled && page.forwardDisabled ? status : null;
}

function fromReady(state: Plain, action: StepAction, page: StepPage, mayWait: boolean): Live | Broken {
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
function fromWaiting(state: Extract<Plain, { status: 'waiting' }>, action: StepAction, page: StepPage, mayWait: boolean): Live | Broken {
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
function fromEnded(state: Plain, action: StepAction, page: StepPage): Live | Broken {
  if (typeof action === 'object') return jumped(state, action.jumpTo, page);
  return moved(state, action === 'stepThenPlay' || action === 'inputAndForward' ? 'forward' : action);
}

/**
 * Play, stepThenPlay and slider jumps during a single fetch are treated as
 * nothing else happening (never generated); Ctrl+C there ends the session.
 */
function advance(state: Live, action: StepAction, page: StepPage, mayWait: boolean): Live | Broken {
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
      // Both are disabled for a moment after a step or the end arrives (stepControlsRecover bounds it).
      if (page.backDisabled && page.forwardDisabled && state.index === latest) return null;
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
 * Variables are compared only at the latest step (B9: the page shows the
 * latest step's variables at every step), where a remembered null is filled in.
 */
function withVariables(state: Live, page: StepPage): Live | Broken {
  const latest = latestOf(state);
  if (state.index !== latest || latest < 0 || page.variables === null) return state;
  const remembered = state.steps[latest].variables;
  if (remembered === null) {
    const step: Step = { ...state.steps[latest], variables: page.variables };
    return { ...state, steps: [...state.steps.slice(0, latest), step] };
  }
  if (sameList(remembered, page.variables)) return state;
  return broken(
    state.requestId,
    `expected variables [${remembered.join(', ')}] at step ${latest}, shown [${page.variables.join(', ')}]`,
  );
}

/** A new session: an empty timeline in an active session, without a buffer. */
function started(session: NonNullable<StepSession>, page: StepPage): StepWatch {
  const { requestId, program } = session;
  const fresh: Live = { status: 'ready', requestId, program, steps: [], index: -1 };
  const problem = pageProblem(fresh, page);
  return problem === null ? fresh : broken(requestId, `a new session of ${program.name}: ${problem}`);
}

/** The watch after one observed state. Never mutates; returns the same object when nothing changes. */
export function observe(state: StepWatch, session: StepSession, action: StepAction, page: StepPage): StepWatch {
  if (session === null) return state.status === 'noSession' ? state : NO_SESSION;
  if (state.status === 'noSession' || state.requestId !== session.requestId) return started(session, page);
  if (state.status === 'broken') return state;
  const moving = movingStatus(state, action, page);
  if (moving !== null) return withStatus(state, moving);
  const advanced = advance(state, action, page, session.mayWait);
  if (advanced.status === 'broken') return advanced;
  const next = withShownLine(advanced, page);
  if (next.status === 'broken') return next;
  const problem = pageProblem(next, page);
  return problem === null ? withVariables(next, page) : broken(state.requestId, problem);
}
