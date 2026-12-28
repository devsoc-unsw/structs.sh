// Follows one debugger compile from the Compile click to its outcome, as a
// pure reducer over what the page showed. Each state carries only the fields
// valid in it; a newer Compile click supersedes an older one by requestId.

/** `either` is for hand-typed code whose result is not known. */
export type ExpectedOutcome = 'starts' | 'compileError' | 'either';
export type Program = { name: string; expected: ExpectedOutcome };

export type CompileWatch =
  | { status: 'idle' }
  | { status: 'compiling'; requestId: number; program: Program; interruptions: number }
  | { status: 'started'; requestId: number; program: Program }
  | { status: 'rejected'; requestId: number; program: Program }
  // Ctrl+C in the console during the compile dropped it: the page stays cleared.
  | { status: 'cancelled'; requestId: number; program: Program };

export type CompileEvent =
  // program is null when no known file is open.
  | { type: 'compileClicked'; requestId: number; program: Program | null }
  | { type: 'settled'; requestId: number; outcome: 'started' | 'rejected' }
  // Ctrl+C in the console.
  | { type: 'interrupted' };

export const IDLE_WATCH: CompileWatch = { status: 'idle' };

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

function onCompileClicked(
  state: CompileWatch,
  event: Extract<CompileEvent, { type: 'compileClicked' }>,
): CompileWatch {
  if (state.status !== 'idle' && event.requestId <= state.requestId) return state;
  if (event.program === null) return state.status === 'idle' ? state : IDLE_WATCH;
  const interruptions = state.status === 'compiling' ? state.interruptions + 1 : 0;
  return {
    status: 'compiling',
    requestId: event.requestId,
    program: event.program,
    interruptions,
  };
}

function onSettled(
  state: CompileWatch,
  event: Extract<CompileEvent, { type: 'settled' }>,
): CompileWatch {
  if (state.status !== 'compiling' || state.requestId !== event.requestId) return state;
  const { requestId, program } = state;
  switch (event.outcome) {
    case 'started':
      return { status: 'started', requestId, program };
    case 'rejected':
      return { status: 'rejected', requestId, program };
    default:
      return assertNever(event.outcome);
  }
}

/** The watch after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: CompileWatch, event: CompileEvent): CompileWatch {
  switch (event.type) {
    case 'compileClicked':
      return onCompileClicked(state, event);
    case 'settled':
      return onSettled(state, event);
    case 'interrupted':
      if (state.status !== 'compiling') return state;
      return { status: 'cancelled', requestId: state.requestId, program: state.program };
    default:
      return assertNever(event);
  }
}
