// Play, the buffer it starts and slider jumps, as stepWatch.ts's observe
// follows them. Once a step is shown Play keeps the index: it loads up to
// BUFFER_STEPS more steps, which stay unseen (line null) until shown. On a
// fresh session (index -1) the first step to arrive is shown at once (B11).
// While the spinner shows,
// the slider ignores jumps and only forward and back move the index. A buffer
// that stops early with Play enabled found the program waiting for input.
import {
  broken,
  BUFFER_STEPS,
  latestOf,
  moved,
  withIndex,
  withLoaded,
  withStatus,
  type Broken,
  type Buffering,
  type Live,
  type Plain,
  type StepPage,
  type WatchedAction,
} from './stepTimeline.ts';

/** The index the page moved to, if it is one of `allowed`, else the state's own. */
function settledIndex(state: Live, allowed: readonly number[], page: StepPage): number {
  return allowed.includes(page.index) ? page.index : state.index;
}

/** Forward and back during a buffer. At the latest step known, forward worked only if a step had arrived by then. */
function movedInBuffer(state: Buffering, action: WatchedAction, page: StepPage): Buffering {
  if (action === 'back' || (action === 'forward' && state.index < latestOf(state))) return moved(state, action);
  if (action === 'forward' && page.max > state.index) {
    return withIndex(state, settledIndex(state, [state.index + 1], page));
  }
  // Just after the spinner went, a jump may have worked.
  if (typeof action === 'object' && !page.buffering) return withIndex(state, settledIndex(state, action.jumpTo, page));
  return state;
}

/** The page shows a step that has just arrived, both buttons disabled and no spinner yet: the buffer is about to start. */
const isAboutToStart = (state: Buffering, page: StepPage): boolean =>
  page.max + 1 === state.from && page.active && page.backDisabled && page.forwardDisabled;

/**
 * What a buffer that is over with Play enabled and fewer than BUFFER_STEPS
 * steps means: the program waits for input (`waiting`), which breaks one that
 * cannot wait (`broken`). After playThenInput Play may have asked before the
 * input came, so any early stop is `ready`.
 */
export type EarlyStop = 'waiting' | 'broken' | 'ready';

export const earlyStopOf = (mayWait: boolean): EarlyStop => (mayWait ? 'waiting' : 'broken');

/** One moment of a buffer: the steps loaded so far and whether it is over, and how. */
export function inBuffer(state: Buffering, action: WatchedAction, page: StepPage, early: EarlyStop): Live | Broken {
  const { requestId, program, from } = state;
  const latest = latestOf(state);
  if (page.max < latest) return broken(requestId, `expected the last step to stay at ${latest} or more in a buffer, shown ${page.max}`);
  if (page.max > from + BUFFER_STEPS - 1) {
    return broken(requestId, `expected a buffer from ${from} steps to load at most ${BUFFER_STEPS}, shown ${page.max + 1} steps`);
  }
  const count = page.max + 1;
  const initial = state.index === -1 && count > 0 ? withIndex(state, 0) : state;
  const next = movedInBuffer(initial, action, page);
  const loaded: Buffering = count === next.steps.length ? next : { ...next, steps: withLoaded(next.steps, count) };
  if (page.buffering || isAboutToStart(loaded, page)) return loaded;
  if (!page.active) {
    if (count <= from + BUFFER_STEPS - 1) return withStatus(loaded, 'finished');
    return broken(requestId, `expected a buffer that ended the program to load fewer than ${BUFFER_STEPS} steps, shown ${count - from}`);
  }
  if (count === from + BUFFER_STEPS || early === 'ready') return withStatus(loaded, 'ready');
  if (early === 'waiting') return withStatus(loaded, 'waiting');
  return broken(
    requestId,
    `expected a buffer from ${from} steps of ${program.name} to load ${BUFFER_STEPS}, shown ${count - from} with the spinner gone and Play enabled: the buffer stopped early`,
  );
}

/** Play in a running session: a buffer, unless BUFFER_STEPS or more steps lie ahead. */
export function playFrom(state: Plain, page: StepPage, early: EarlyStop): Live | Broken {
  const ahead = state.steps.length - state.index;
  if (ahead >= BUFFER_STEPS) return state;
  const { requestId, program, steps, index } = state;
  return inBuffer({ status: 'buffering', requestId, program, steps, index, from: steps.length }, 'other', page, early);
}

/** Ctrl+C during a buffer: the session ends with at least the steps known and at most the buffer's, the index unmoved unless the first step arrived. */
export function stoppedInBuffer(state: Buffering, page: StepPage): Live | Broken {
  const { requestId, from } = state;
  const latest = latestOf(state);
  if (page.max < latest || page.max > from + BUFFER_STEPS - 1) {
    return broken(requestId, `expected Ctrl+C in a buffer from ${from} steps to keep from ${latest + 1} to ${from + BUFFER_STEPS} steps, shown ${page.max + 1}`);
  }
  const index = state.index === -1 && page.max >= 0 ? 0 : state.index;
  return withStatus({ ...state, steps: withLoaded(state.steps, page.max + 1), index }, 'stopped');
}

/**
 * Step forward and Play in one tick at the latest step: the step is fetched
 * first, then a buffer starts there. The page may show any moment of it.
 */
export function fetchedThenPlay(state: Plain, page: StepPage, mayWait: boolean): Live | Broken {
  const latest = latestOf(state);
  const { requestId, program } = state;
  if (page.max === latest) {
    if (page.buffering) {
      // The program waits for input: Play starts a buffer that loads nothing.
      if (mayWait) return playFrom(withStatus(state, 'waiting'), page, 'waiting');
      return broken(requestId, `expected Step forward and Play at step ${latest} to fetch a step first, shown the spinner with no new step`);
    }
    if (!page.active) return withStatus(state, 'finished');
    if (page.forwardDisabled) return withStatus(state, 'fetchingThenPlay');
    if (mayWait) return withStatus(state, 'waiting');
    return broken(
      requestId,
      `expected a new step, the end or a fetch after Step forward and Play at step ${latest} of ${program.name}, shown nothing new with forward enabled: the step did nothing`,
    );
  }
  if (page.max < latest) return broken(requestId, `expected ${latest} or more as the last step after Step forward and Play, shown ${page.max}`);
  const steps = withLoaded(state.steps, latest + 2);
  const arrived: Buffering = { status: 'buffering', requestId, program, steps, index: latest + 1, from: steps.length };
  return inBuffer(arrived, 'other', page, earlyStopOf(mayWait));
}

/** A slider jump outside a buffer: the page must be at one of the indexes it allows. */
export function jumped(state: Plain, jumpTo: readonly number[], page: StepPage): Plain | Broken {
  if (jumpTo.includes(page.index)) return withIndex(state, page.index);
  return broken(state.requestId, `expected the slider to land on step ${jumpTo.join(' or ')}, shown step ${page.index}`);
}
