// Today's crumb as the player swaps, runs and skips (3a.3), as a pure reducer
// for runReader.ts. The watch is away (off /crumbs), loading (its crumb not
// shown yet), ready (the player may swap and run), running (a try under way)
// or over (three tries). Swapping is swapWatch.ts's, on the board, by clicks
// or (3a.7a) by keys. A try ends on Skip, or on the last step caption of a
// run that was seen to begin, and adds what the arrangement comes to
// (crumbScores.ts). A finished game shown again (3a.4) is over at once.
// runChecks.ts compares the watch with the page; copyOf gives it as a
// model carries it. Unit tested in Node.
import { triedOf, type Tried } from './crumbScores.ts';
import { swapTransition, type SwapWatch } from './swapWatch.ts';

export type Board = Extract<SwapWatch, { status: 'free' | 'picked' }>;
export type RestingBoard = Extract<SwapWatch, { status: 'free' }>;

export type RunWatch =
  | { status: 'away' }
  | { status: 'loading' }
  /** stages: whether they show the arrangement ('before') or the last run, ended ('after'). */
  | { status: 'ready'; board: Board; tries: readonly Tried[]; stages: 'before' | 'after' }
  /** begun: a step caption before the last one was seen since Run, so a last one is this run's. */
  | { status: 'running'; board: RestingBoard; tries: readonly Tried[]; begun: boolean }
  | { status: 'over'; board: RestingBoard; tries: readonly Tried[] };

/** A finished game as it comes back: its last arrangement and its three tries. */
export type Finished = { values: readonly number[]; tries: readonly Tried[] };

export type RunEvent =
  | { type: 'left' }
  /** The page mounted: a load, a link, Back or Forward. */
  | { type: 'arrived' }
  /** The crumb of this reply is shown for the first time since `arrived`; `finished` when it comes back over. */
  | { type: 'shown'; reply: string; finished?: Finished | null }
  /** The slot holding `value` was clicked. */
  | { type: 'clicked'; value: number }
  /** Run was clicked. */
  | { type: 'ran' }
  /** Skip was clicked. */
  | { type: 'skipped' }
  /** The step caption says Step <step> of <of>. */
  | { type: 'stepped'; step: number; of: number }
  /** Right (1) or Left (-1) was pressed on the picked slot. */
  | { type: 'moved'; direction: 1 | -1 }
  /** Escape was pressed on a slot. */
  | { type: 'cleared' };

export const AWAY: RunWatch = { status: 'away' };
const LOADING: RunWatch = { status: 'loading' };
export const MOST_TRIES = 3;

/** The board with nothing picked; the values and the live line stay. */
const unpicked = (board: Board): RestingBoard =>
  board.status === 'free' ? board : { status: 'free', reply: board.reply, values: board.values, announced: board.announced };

/** A click, an arrow or Escape on a slot while ready: swapWatch.ts's on the board. A new arrangement puts the stages back to before. */
function onBoard(state: Extract<RunWatch, { status: 'ready' }>, event: Extract<RunEvent, { type: 'clicked' | 'moved' | 'cleared' }>): RunWatch {
  const board = swapTransition(state.board, event);
  if (board === state.board) return state;
  if (board.status !== 'free' && board.status !== 'picked') throw new Error(`A ${event.type} event left the board ${board.status}`);
  const stages = board.values === state.board.values ? state.stages : 'before';
  return { ...state, board, stages };
}

/** The running try ends: what its arrangement comes to is added; the third ends the game. */
function ended(state: Extract<RunWatch, { status: 'running' }>): RunWatch {
  const { board } = state;
  const tries = [...state.tries, triedOf(board.reply, board.values)];
  return tries.length >= MOST_TRIES ? { status: 'over', board, tries } : { status: 'ready', board, tries, stages: 'after' };
}

/** A step caption while running: one before the last begins the run; the last ends a run that began. */
function stepped(state: Extract<RunWatch, { status: 'running' }>, step: number, of: number): RunWatch {
  if (step < of) return state.begun ? state : { ...state, begun: true };
  return state.begun ? ended(state) : state;
}

/** A finished game shown again: over at once, with its last arrangement and nothing picked or said. */
function finishedShown(reply: string, finished: Finished): RunWatch {
  if (finished.tries.length !== MOST_TRIES) throw new Error(`${reply} came back finished with ${finished.tries.length} tries, not ${MOST_TRIES}`);
  return { status: 'over', board: { status: 'free', reply, values: finished.values, announced: '' }, tries: finished.tries };
}

export function runTransition(state: RunWatch, event: RunEvent): RunWatch {
  switch (event.type) {
    case 'left':
      return state.status === 'away' ? state : AWAY;
    case 'arrived':
      return state.status === 'loading' ? state : LOADING;
    case 'shown': {
      if (state.status !== 'loading') return state;
      if (event.finished) return finishedShown(event.reply, event.finished);
      const board = swapTransition({ status: 'loading' }, { type: 'shown', reply: event.reply });
      if (board.status !== 'free') throw new Error(`Showing ${event.reply} left the board ${board.status}`);
      return { status: 'ready', board, tries: [], stages: 'before' };
    }
    case 'clicked':
    case 'moved':
    case 'cleared':
      return state.status === 'ready' ? onBoard(state, event) : state;
    case 'ran':
      return state.status === 'ready' ? { status: 'running', board: unpicked(state.board), tries: state.tries, begun: false } : state;
    case 'skipped':
      return state.status === 'running' ? ended(state) : state;
    case 'stepped':
      return state.status === 'running' ? stepped(state, event.step, event.of) : state;
    default:
      return event satisfies never;
  }
}

/** The watch as the model carries it: a model is JSON, which has no read-only lists. */
type Copied<T> = T extends readonly (infer E)[] ? Copied<E>[] : T extends object ? { -readonly [K in keyof T]: Copied<T[K]> } : T;
export type WatchCopy = Copied<RunWatch>;
const boardCopy = <B extends { values: readonly number[] }>(board: B): B & { values: number[] } => ({ ...board, values: [...board.values] });
export function copyOf(w: RunWatch): WatchCopy {
  switch (w.status) {
    case 'away':
    case 'loading':
      return w;
    case 'ready':
      return { ...w, board: boardCopy(w.board), tries: [...w.tries] };
    case 'running':
    case 'over':
      return { ...w, board: boardCopy(w.board), tries: [...w.tries] };
    default:
      return w satisfies never;
  }
}
