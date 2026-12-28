// The step watch's types and the small helpers stepWatch.ts and
// bufferWatch.ts share. stepWatch.ts re-exports the public part.

/** One step as first seen. `line` is null until it was seen: for a step a buffer loaded that has not been shown yet, or one only shown with another file open; `variables` while the list is not on screen. */
export type Step = { line: number | null; variables: readonly string[] | null };
/** `readsInput`: the source reads stdin; only the action generators and the console's check use it (the watch goes by the session's `mayWait`). */
export type SteppedProgram = { name: string; lineCount: number; readsInput: boolean };

type Timeline = { requestId: number; program: SteppedProgram; steps: readonly Step[]; index: number };

export type StepWatch =
  | { status: 'noSession' }
  // index is -1 before the first step is shown.
  | ({ status: 'ready' } & Timeline)
  // Step forward or a buffer found the program waiting for console input.
  | ({ status: 'waiting' } & Timeline)
  // Step forward was clicked at the latest step and the page has not moved to a new one yet.
  | ({ status: 'fetching' } & Timeline)
  // The same, with Play clicked in the same tick: a buffer follows the step.
  | ({ status: 'fetchingThenPlay' } & Timeline)
  // Play loads up to BUFFER_STEPS more steps; `from` is how many there were when it started.
  | ({ status: 'buffering'; from: number } & Timeline)
  | ({ status: 'finished' } & Timeline)
  // Ctrl+C ended the session.
  | ({ status: 'stopped' } & Timeline)
  | { status: 'broken'; requestId: number; reason: string };

/**
 * What the page shows. `line` is the highlighted one, or `hidden` while a file
 * other than the session's is open, which shows no highlight. `active` is Play
 * being enabled, `buffering` its spinner.
 */
export type StepPage = {
  max: number;
  index: number;
  line: number | 'hidden' | null;
  variables: readonly string[] | null;
  active: boolean;
  backDisabled: boolean;
  forwardDisabled: boolean;
  buffering: boolean;
};

/**
 * `jumpTo`: the indexes the slider may now be at (two when the pointer was
 * halfway between steps). `input`: a line or the end of input reached the
 * program. `interrupt`: Ctrl+C, also with Step forward in the same tick.
 * `inputAndForward`: input and Step forward in one tick, either order.
 * `playThenInput`: input sent just after Play. `stepThenJumpTo`: Step forward,
 * then a slider jump in the same tick, to one of these indexes.
 */
export type StepAction =
  | 'forward'
  | 'back'
  | 'play'
  | 'stepThenPlay'
  | 'input'
  | 'interrupt'
  | 'inputAndForward'
  | 'playThenInput'
  | 'other'
  | { jumpTo: readonly number[] }
  | { stepThenJumpTo: readonly number[] };

/** The actions left once fetchWatch.ts's withSliderInFetch has split `stepThenJumpTo`. */
export type WatchedAction = Exclude<StepAction, { stepThenJumpTo: readonly number[] }>;

/**
 * The session the page is in, from compileWatch: null unless its compile has
 * started. `mayWait`: the program may be waiting for console input now.
 */
export type StepSession = { requestId: number; program: SteppedProgram; mayWait: boolean } | null;

/** Steps one Play loads at most. */
export const BUFFER_STEPS = 30;

export type Live = Extract<StepWatch, { requestId: number; steps: readonly Step[] }>;
export type Broken = Extract<StepWatch, { status: 'broken' }>;
export type Buffering = Extract<StepWatch, { status: 'buffering' }>;
/** States without a buffer, whose status may be swapped for another without one. */
export type Plain = Exclude<Live, Buffering>;

export const broken = (requestId: number, reason: string): Broken => ({ status: 'broken', requestId, reason });

export const latestOf = (state: Live): number => state.steps.length - 1;

/** The session ended, by the program's own end or by Ctrl+C; both behave alike. */
export const isEnded = (state: Live): boolean => state.status === 'finished' || state.status === 'stopped';

/** The same timeline in another status without a buffer; the same object when the status is unchanged. */
export function withStatus(state: Live, status: Plain['status']): Plain {
  if (state.status === status) return state as Plain;
  const { requestId, program, steps, index } = state;
  return { status, requestId, program, steps, index };
}

export const withIndex = <T extends Live>(state: T, index: number): T =>
  state.index === index ? state : { ...state, index };

/** Back or forward within the steps already known. Anything else changes nothing. */
export function moved<T extends Live>(state: T, action: StepAction): T {
  if (action === 'forward' && state.index < latestOf(state)) return withIndex(state, state.index + 1);
  if (action === 'back' && state.index > 0) return withIndex(state, state.index - 1);
  return state;
}

export const isLineOf = (line: number | null, lineCount: number): line is number =>
  line !== null && Number.isInteger(line) && line >= 1 && line <= lineCount;

/** The step the page shows: before the first step the slider says 0 (or -1) with no line (B11). With the line hidden the slider is taken at its word. */
export const shownIndexOf = (page: StepPage): number => (page.index <= 0 && page.line === null ? -1 : page.index);

/** `steps` with loaded but unseen steps appended up to `count`. */
export function withLoaded(steps: readonly Step[], count: number): readonly Step[] {
  if (count <= steps.length) return steps;
  const loaded: Step[] = Array.from({ length: count - steps.length }, () => ({ line: null, variables: null }));
  return [...steps, ...loaded];
}
