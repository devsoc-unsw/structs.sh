// How far one session of the drawing spec (2c.4) is, as a pure reducer for
// drawingExtractor.ts: none started yet, stepping, or its end reached, with
// the drawings compared in it. drawingActions.ts leaves a session once its
// end was reached and enough was compared, or once much more was compared.
// A known program has only a few lines to compare, so it needs fewer.

export type DrawingSession =
  // No session started since the last Compile click (or the page load).
  | { status: 'none' }
  // Started; `compared`: comparisons met or settled in it; `known`: an unedited known program.
  | { status: 'stepping'; known: boolean; compared: number }
  // Its last step was reached.
  | { status: 'ended'; known: boolean; compared: number };

export type DrawingSessionEvent = { type: 'compiled' } | { type: 'started'; known: boolean } | { type: 'compared' } | { type: 'ended' };

export const NO_DRAWING_SESSION: DrawingSession = { status: 'none' };

/** Comparisons before a session that reached its end may be left, and before any session may be left. */
const ENDED_ENOUGH = 8;
const ENOUGH = 12;
const KNOWN_ENDED_ENOUGH = 4;

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

export function drawingSessionTransition(state: DrawingSession, event: DrawingSessionEvent): DrawingSession {
  switch (event.type) {
    case 'compiled':
      return NO_DRAWING_SESSION;
    case 'started':
      return state.status === 'none' ? { status: 'stepping', known: event.known, compared: 0 } : state;
    case 'compared':
      return state.status === 'none' ? state : { ...state, compared: state.compared + 1 };
    case 'ended':
      return state.status === 'stepping' ? { status: 'ended', known: state.known, compared: state.compared } : state;
    default:
      return assertNever(event);
  }
}

/** Whether enough was done in the session to leave it. */
export function isSessionDone(state: DrawingSession): boolean {
  switch (state.status) {
    case 'none':
      return false;
    case 'stepping':
      return state.compared >= ENOUGH;
    case 'ended':
      return state.compared >= (state.known ? KNOWN_ENDED_ENOUGH : ENDED_ENOUGH);
    default:
      return assertNever(state);
  }
}
