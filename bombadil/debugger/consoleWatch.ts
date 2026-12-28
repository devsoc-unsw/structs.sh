// Follows what was typed into the debugger's console during one session, as a
// pure reducer: the half-typed draft and its caret, the input that reached the program and
// the lines the console echoed, blank ones too: they show no line of their
// own, but end one the program left unfinished. After the session ends, typing
// goes to the shell prompt, whose lines are echoed with it. Opening another
// file keeps the draft, so no event stands for it.
import { editLine, EMPTY_LINE, type DraftLine, type LineEvent } from './draftLine.ts';
import type { ProgramInput } from './stdinRun.ts';

/** The shell prompt the console's input shows without a session. It cannot be deleted. */
export const PROMPT = 'structs.sh/root % ';

type Typed = DraftLine & { requestId: number; input: ProgramInput; echoed: readonly string[] };

export type ConsoleWatch =
  | { status: 'noSession' }
  // The session runs: Enter sends the draft to the program.
  | ({ status: 'open' } & Typed)
  // It ended; typing goes to the prompt.
  | ({ status: 'closed'; how: 'finished' | 'stopped' } & Typed);

export type ConsoleEvent =
  // A newer requestId starts a fresh open watch; one not newer than the watch's is ignored.
  | { type: 'sessionStarted'; requestId: number }
  // Compile clicked or the page reloaded.
  | { type: 'sessionGone' }
  // A key that edits the draft or moves its caret.
  | LineEvent
  // Enter.
  | { type: 'submitted' }
  // Ctrl+D.
  | { type: 'inputEnded' }
  // Ctrl+C.
  | { type: 'interrupted' }
  // The program came to its own end; another requestId is ignored.
  | { type: 'finished'; requestId: number };

export const NO_CONSOLE_SESSION: ConsoleWatch = { status: 'noSession' };

type Session = Exclude<ConsoleWatch, { status: 'noSession' }>;

/** Enter, wherever the caret is: the shown line is echoed, and in a running session the draft reaches the program unless the input ended. */
function submitted(state: Session): Session {
  if (state.status === 'closed') return { ...state, echoed: [...state.echoed, PROMPT + state.draft], ...EMPTY_LINE };
  const input = state.input.eof ? state.input : { ...state.input, lines: [...state.input.lines, state.draft] };
  return { ...state, echoed: [...state.echoed, state.draft], input, ...EMPTY_LINE };
}

/** The session ends: typing goes to the prompt from now on. */
function closed(state: Session, how: 'finished' | 'stopped'): Session {
  if (state.status === 'closed') return state;
  const { requestId, input, echoed } = state;
  return { status: 'closed', how, requestId, ...EMPTY_LINE, input, echoed };
}

function fresh(requestId: number): ConsoleWatch {
  return { status: 'open', requestId, ...EMPTY_LINE, input: { lines: [], eof: false }, echoed: [] };
}

function inSession(state: Session, event: ConsoleEvent): ConsoleWatch {
  switch (event.type) {
    case 'sessionStarted':
      return event.requestId > state.requestId ? fresh(event.requestId) : state;
    case 'sessionGone':
      return NO_CONSOLE_SESSION;
    case 'typed':
    case 'erased':
    case 'deleted':
    case 'movedLeft':
    case 'movedRight': {
      const line = editLine(state, event);
      return line === state ? state : { ...state, ...line };
    }
    case 'submitted':
      return submitted(state);
    case 'inputEnded':
      if (state.status === 'closed' || state.input.eof) return state;
      return { ...state, input: { ...state.input, eof: true } };
    case 'interrupted':
      return closed(state, 'stopped');
    case 'finished':
      return event.requestId === state.requestId ? closed(state, 'finished') : state;
    default:
      return event satisfies never;
  }
}

/** The watch after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: ConsoleWatch, event: ConsoleEvent): ConsoleWatch {
  if (state.status === 'noSession') return event.type === 'sessionStarted' ? fresh(event.requestId) : state;
  return inSession(state, event);
}

/** What the console's `<input>` holds: the prompt without a session, the draft in one, the prompt and draft after it. */
export function inputValueOf(state: ConsoleWatch): string {
  switch (state.status) {
    case 'noSession':
      return PROMPT;
    case 'open':
      return state.draft;
    case 'closed':
      return PROMPT + state.draft;
    default:
      return state satisfies never;
  }
}

/** Where the caret is in all that the `<input>` holds; at its end without a session. */
export const inputCaretOf = (state: ConsoleWatch): number =>
  inputValueOf(state).length - (state.status === 'noSession' ? 0 : state.draft.length - state.caret);
