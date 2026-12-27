// How far a Configure run is (2c.3), as two pure reducers for
// configExtractor.ts: one time-limited check (none, open or met for a
// subject), and one session (annotate.c before or from line 37 on, or
// another program). Unit tested in Node.

export type Check =
  | { status: 'none' }
  /** The page differs from the model since this time. */
  | { status: 'open'; subject: string; since: number }
  | { status: 'met'; subject: string };

export type CheckEvent =
  // Nothing to compare in this state.
  | { type: 'gone' }
  | { type: 'differed'; subject: string; now: number }
  | { type: 'matched'; subject: string };

export const NO_CHECK: Check = { status: 'none' };

export type Session =
  // annotate.c before line 37, or no program started yet; counts the type settings changed.
  | { status: 'building'; earlyChanges: number }
  // annotate.c from line 37 on. earlyChanges: those no drawing was compared with yet. work: choices and drawings compared.
  | { status: 'settled'; earlyChanges: number; work: number }
  // Another program, whose drawing is not compared.
  | { status: 'aside'; work: number };

export type SessionEvent =
  | { type: 'compiled' }
  | { type: 'otherStarted' }
  | { type: 'settledReached' }
  | { type: 'typeChanged' }
  | { type: 'worked'; count: number }
  | { type: 'drawingCompared' };

export const NEW_SESSION: Session = { status: 'building', earlyChanges: 0 };

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

export function checkTransition(state: Check, event: CheckEvent): Check {
  switch (event.type) {
    case 'gone':
      return NO_CHECK;
    case 'differed':
      return state.status === 'open' && state.subject === event.subject ? state : { status: 'open', subject: event.subject, since: event.now };
    case 'matched':
      return state.status === 'met' && state.subject === event.subject ? state : { status: 'met', subject: event.subject };
    default:
      return assertNever(event);
  }
}

/** The event for a check this state: none without a subject, else whether the page differs. */
export const checkEvent = (subject: string | null, differs: boolean, now: number): CheckEvent =>
  subject === null ? { type: 'gone' } : differs ? { type: 'differed', subject, now } : { type: 'matched', subject };

/**
 * What became of a check, for the trace: `Cancelled` when another subject (or
 * none) took the place of an open one, `Settled` when an open one was met, and
 * `Met` when a new subject matched at once.
 */
export function checkWords(kind: string, before: Check, after: Check): string[] {
  const same = before.status !== 'none' && after.status !== 'none' && before.subject === after.subject;
  const cancelled = before.status === 'open' && !same ? [`${kind}Cancelled`] : [];
  if (after.status !== 'met' || (same && before.status === 'met')) return cancelled;
  return [...cancelled, same ? `${kind}Settled` : `${kind}Met`];
}

export function sessionTransition(state: Session, event: SessionEvent): Session {
  if (event.type === 'compiled') return NEW_SESSION;
  switch (state.status) {
    case 'building':
      return fromBuilding(state, event);
    case 'settled':
      return fromSettled(state, event);
    case 'aside':
      return fromAside(state, event);
    default:
      return assertNever(state);
  }
}

type LaterEvent = Exclude<SessionEvent, { type: 'compiled' }>;

function fromBuilding(state: Extract<Session, { status: 'building' }>, event: LaterEvent): Session {
  switch (event.type) {
    case 'otherStarted':
      return { status: 'aside', work: 0 };
    case 'settledReached':
      return { status: 'settled', earlyChanges: state.earlyChanges, work: 0 };
    case 'typeChanged':
      return { ...state, earlyChanges: state.earlyChanges + 1 };
    case 'worked':
    case 'drawingCompared':
      return state;
    default:
      return assertNever(event);
  }
}

function fromSettled(state: Extract<Session, { status: 'settled' }>, event: LaterEvent): Session {
  switch (event.type) {
    case 'worked':
      return { ...state, work: state.work + event.count };
    case 'drawingCompared':
      return { ...state, earlyChanges: 0 };
    case 'otherStarted':
    case 'settledReached':
    case 'typeChanged':
      return state;
    default:
      return assertNever(event);
  }
}

function fromAside(state: Extract<Session, { status: 'aside' }>, event: LaterEvent): Session {
  switch (event.type) {
    case 'worked':
      return { ...state, work: state.work + event.count };
    case 'otherStarted':
    case 'settledReached':
    case 'typeChanged':
    case 'drawingCompared':
      return state;
    default:
      return assertNever(event);
  }
}

/** Choices and drawing comparisons that count towards leaving the session. */
export const workOf = (session: Session): number => (session.status === 'building' ? 0 : session.work);
