// A single step being fetched, as stepWatch.ts's observe follows it: Step
// forward at the latest step, until the new step, the end or a wait for input
// shows. The slider may move meanwhile (B10): the page then stays on the step
// chosen, and moves on to the new one only if the slider is back at, or never
// left, the step the fetch started from.
import {
  broken,
  isLineOf,
  latestOf,
  withIndex,
  withLoaded,
  withStatus,
  type Broken,
  type Live,
  type Plain,
  type Step,
  type StepAction,
  type StepPage,
  type WatchedAction,
} from './stepTimeline.ts';

/** Whether the slider has left the latest step, where a fetch always starts. */
const hasLeft = (state: Live): boolean => state.index < latestOf(state);

/**
 * Where a slider move during a fetch leaves the page: one of the steps in
 * `jumpTo` (two when the pointer was halfway between steps). From the latest
 * step the page may have moved on by now, so it is taken when the page shows
 * none of the others.
 */
function jumpedInFetch(state: Plain, jumpTo: readonly number[], page: StepPage): Plain {
  const latest = latestOf(state);
  const left = jumpTo.find((step) => step < latest && step === page.index);
  return withIndex(state, left ?? (jumpTo.includes(latest) ? latest : jumpTo[0]));
}

/**
 * Splits off a slider move made during a fetch, which moves the fetching
 * state: later (`jumpTo`), or in the same tick as the Step forward that starts
 * the fetch (`stepThenJumpTo`). Anywhere but at the latest step of a running
 * session no step is fetched, and `stepThenJumpTo` is only the jump.
 */
export function withSliderInFetch(state: Live, action: StepAction, page: StepPage): { state: Live; action: WatchedAction } {
  if (typeof action !== 'object') return { state, action };
  if ('jumpTo' in action) {
    return state.status === 'fetching' ? { state: jumpedInFetch(state, action.jumpTo, page), action: 'other' } : { state, action };
  }
  const jumpTo = action.stepThenJumpTo;
  const fetches = (state.status === 'ready' || state.status === 'waiting') && !hasLeft(state);
  return fetches
    ? { state: jumpedInFetch(withStatus(state, 'fetching'), jumpTo, page), action: 'other' }
    : { state, action: { jumpTo } };
}

/**
 * What Step forward at the latest step led to: a new step, still fetching,
 * the end, or nothing for a program that may wait for input. The page moves
 * to the new step unless the slider has left the latest one meanwhile.
 */
export function fetched(state: Plain, page: StepPage, mayWait: boolean): Live | Broken {
  const latest = latestOf(state);
  const { requestId, program } = state;
  if (page.max === latest + 1) {
    // The new step is loaded but not shown: the rest of observe checks the step chosen.
    if (hasLeft(state)) return { ...withStatus(state, 'ready'), steps: withLoaded(state.steps, latest + 2) };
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
 * With no step before, the slider shows index 0 but no line yet. Once the
 * slider has left the latest step the page moves nowhere, so `fetched` takes the
 * new step at once. Returns the fetching status this is, or null.
 */
export function movingStatus(state: Live, action: WatchedAction, page: StepPage): 'fetching' | 'fetchingThenPlay' | null {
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
  if (status === null || hasLeft(state) || page.max !== latest + 1 || page.buffering) return null;
  const lineBefore = latest === -1 ? null : state.steps[latest].line;
  // The latest step's line may not have been seen yet: then any line of the program will do.
  const isLineBefore =
    latest >= 0 && lineBefore === null && page.line !== 'hidden'
      ? isLineOf(page.line, state.program.lineCount)
      : page.line === 'hidden' || page.line === lineBefore;
  const shownBefore = (latest === -1 ? page.index <= 0 : page.index === latest) && isLineBefore;
  return shownBefore && page.active && page.backDisabled && page.forwardDisabled ? status : null;
}
