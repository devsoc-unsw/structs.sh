// Console input and Ctrl+C in a debugger session, as stepWatch.ts's observe
// follows them (2b.3). A program waiting for input shows nothing new on Step
// forward until a line or the end of input reaches it; Play then loads
// nothing. Ctrl+C ends the session at once, keeping its steps and index.
import { playFrom, stoppedInBuffer } from './bufferWatch.ts';
import {
  broken,
  isEnded,
  latestOf,
  moved,
  withStatus,
  type Broken,
  type Live,
  type Plain,
  type StepPage,
} from './stepTimeline.ts';

type Waiting = Extract<Plain, { status: 'waiting' }>;

/** Step forward at the latest step while the program waits: nothing new, or still fetching. No input came, so a step or the end is wrong. */
export function forwardWhileWaiting(state: Waiting, page: StepPage): Live | Broken {
  const latest = latestOf(state);
  if (page.max !== latest || !page.active) {
    const shown = page.active ? `step ${page.max}` : 'the session ended';
    return broken(state.requestId, `expected nothing new on Step forward at step ${latest} of ${state.program.name} waiting for input (no input came), shown ${shown}`);
  }
  return state;
}

/** Play while the program waits: a buffer that loads nothing; a step shown without the spinner is wrong. */
export function playWhileWaiting(state: Waiting, page: StepPage): Live | Broken {
  const latest = latestOf(state);
  if (!page.buffering && page.max > latest) {
    return broken(state.requestId, `expected Play at a program waiting for input to load nothing, shown step ${page.max} of ${latest} without the spinner`);
  }
  return playFrom(state, page, 'waiting');
}

/** Input sent just after Play: the buffer may stop early, as Play may have asked before the input came. */
export function playThenInput(state: Plain, page: StepPage): Live | Broken {
  if (isEnded(state)) return state;
  return playFrom(withStatus(state, 'ready'), page, 'ready');
}

/** Ctrl+C: the page must show the session ended with the same steps and index (a buffer may have loaded more). Nothing after the end. */
export function interrupted(state: Live, page: StepPage): Live | Broken {
  if (isEnded(state)) return moved(state, 'other');
  if (page.active) {
    return broken(state.requestId, `expected Ctrl+C to end the session of ${state.program.name} at step ${state.index}, shown it still active (Play enabled)`);
  }
  if (state.status === 'buffering') return stoppedInBuffer(state, page);
  return withStatus(state, 'stopped');
}
