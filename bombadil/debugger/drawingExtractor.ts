// Bombadil extraction for the drawing spec (2c.4). Each state it reads the
// started session (compiledSession), the step shown and Next Node's field,
// works out the trees the drawing must show (drawingPrograms.ts: from
// Compile on until the first step, none), and compares them with the
// drawing. Each time-limited check (configProgress.ts) is about one subject,
// which changes with the session, the step shown and the field, so the
// generator can leave the page alone until a comparison has really run, and
// the trace can count how often it did. Module state resets on reload, as
// the page's does.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { readShownConfig } from './configPage.ts';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check, type CheckEvent } from './configProgress.ts';
import { cutValues, overlaps, readTrees, treesDifference } from './drawingGraph.ts';
import { readDrawnGraph, readNextField } from './drawingPage.ts';
import { isDrawingSource, type PointerField } from './drawingProgram.ts';
import { KNOWN_PROGRAMS, leftoversIn, treesAt } from './drawingPrograms.ts';
import { drawingSessionTransition, NO_DRAWING_SESSION, type DrawingSession } from './drawingSession.ts';
import { compiledSession, readDebugger } from './debuggerExtractor.ts';
import { clickLabel, CUSTOM_ACTIONS, customActionOf } from './editorExtractor.ts';
import { PROGRAM_SOURCES } from './programs.ts';
import { isBuffering, stepActionOf } from './stepExtractor.ts';

/** How a step was reached, for the trace. */
type Way = 'forward' | 'back' | 'run' | 'play' | 'slider' | 'hurry';

/** The time-limited checks the generator waits for; `flight` is a step on its way. */
type Obligation = 'drawing' | 'together' | 'apart' | 'flight';

/** The generator waits for a check at most this long; the properties give up sooner. */
const MAX_WAIT_MS = 6000;

/** The program of the started session. */
export type SessionProgram =
  // No session has started.
  | { kind: 'none' }
  // A program of drawingProgram.ts.
  | { kind: 'generated'; seed: number }
  // An unedited known program (drawingPrograms.ts).
  | { kind: 'known'; name: string }
  // Any other text.
  | { kind: 'other'; name: string };

export type DrawingModel = {
  program: SessionProgram;
  index: number;
  latest: number;
  line: number | null;
  field: PointerField | null;
  /** Configure is selected and its Types section open (B30, B31). */
  typesShown: boolean;
  buffering: boolean;
  /** Changes with the session, the step shown and the field; null while the page is not there. */
  subject: string | null;
  /** The trees the drawing must show, and how it differs from them; null when they are not known. */
  expected: string[] | null;
  difference: string | null;
  /** Why the drawing is not in the client's layout, for any program. */
  unsettled: string | null;
  overlaps: string[];
  /** Without those malloc left there: longer than any value the programs set (B41). */
  cutValues: string[];
  session: DrawingSession;
  /** A check still open: the generator only waits until it is met or too old. */
  waitFor: Obligation | null;
  /** What this state's action did, and which checks were met or cancelled, for the trace. */
  did: string[];
};

/** Tells this page load apart from the one before a reload, as module state starts again. */
const LOAD = Math.random().toString(36).slice(2, 8);
let session: DrawingSession = NO_DRAWING_SESSION;
const checks: Record<Obligation, Check> = { drawing: NO_CHECK, together: NO_CHECK, apart: NO_CHECK, flight: NO_CHECK };
/** The way of the last stepping action, until a step is reached by it. */
let way: Way | null = null;
let shown = { index: -1, latest: -1, field: null as PointerField | null, requestId: -1 };
/** Cut values that malloc left in a node, known while they are drawn: the node may still be leaving when the next program starts. */
let leftovers: readonly string[] = [];
/** The subject of this state's drawing, once drawingCell has run. */
let subjectShown: string | null = null;

/**
 * The drawing's subject in this state. Extractors may not read another
 * cell, so one registered after drawingCell (in modules importing this one)
 * reads it here, as extractors run in registration order.
 */
export const drawingSubject = (): string | null => subjectShown;

/** The way the last action steps, or null. */
function wayOf(state: State, max: number): Way | null {
  const custom = customActionOf(state.lastAction);
  if (custom?.name === 'stepTo') return 'run';
  if (custom?.name === 'hurry') return 'hurry';
  const action = stepActionOf(state.lastAction, state.document, max, shown.index);
  if (action === 'forward' || action === 'back' || action === 'play') return action;
  return typeof action === 'object' ? 'slider' : null;
}

/** Moves one check on; returns what became of it, for the trace. */
function followCheck(kind: Obligation, event: CheckEvent): string[] {
  const before = checks[kind];
  checks[kind] = checkTransition(before, event);
  return checkWords(kind, before, checks[kind]);
}

/** The seed of a generated program's text, or null for any other text. */
export const seedOf = (text: string): number | null => (isDrawingSource(text) ? Number(/^\/\/ drawing (\d+)/.exec(text)?.[1]) : null);

/** What the started session runs. */
function programOf({ watch, text }: ReturnType<typeof compiledSession>): SessionProgram {
  if (watch.status !== 'started') return { kind: 'none' };
  const { name } = watch.program;
  const seed = seedOf(text);
  if (seed !== null) return { kind: 'generated', seed };
  return KNOWN_PROGRAMS.includes(name) && text === PROGRAM_SOURCES[name] ? { kind: 'known', name } : { kind: 'other', name };
}

function nextModel(state: State): DrawingModel {
  const doc = state.document;
  const page = readDebugger(doc);
  const present = page.kind === 'present';
  const index = present ? page.timelineIndex : -1;
  const latest = present ? page.timelineMax : -1;
  const line = present ? page.highlightedLine : null;
  const field = readNextField(doc);
  const buffering = isBuffering(doc);
  const did: string[] = [];
  const compiled = compiledSession();
  const { watch, text } = compiled;
  if (clickLabel(state.lastAction) === 'Compile') {
    session = drawingSessionTransition(session, { type: 'compiled' });
    did.push('compiled');
  }
  if (customActionOf(state.lastAction)?.name === CUSTOM_ACTIONS.writeDrawing) did.push('wrote');
  const started = watch.status === 'started';
  const program = programOf(compiled);
  if (program.kind !== 'none' && session.status === 'none') {
    session = drawingSessionTransition(session, { type: 'started', known: program.kind === 'known' });
    did.push(program.kind);
  }
  way = (present ? wayOf(state, latest) : null) ?? way;
  const requestId = watch.status === 'idle' ? -1 : watch.requestId;
  const moved = requestId === shown.requestId && (index !== shown.index || (way === 'play' && latest !== shown.latest));
  if (moved && way !== null) {
    did.push(`by:${way}`);
    way = null;
  }
  if (requestId === shown.requestId && field !== shown.field && field !== null && shown.field !== null) did.push('fieldChanged', `field:${field}`);
  const ended = started && latest >= 0 && page.kind === 'present' && page.playDisabled && page.forwardDisabled && !buffering;
  if (ended && session.status === 'stepping') {
    session = drawingSessionTransition(session, { type: 'ended' });
    did.push('reachedEnd');
  }
  shown = { index, latest, field, requestId };
  const subject = present ? `${LOAD}:${requestId}:${index}:${field}` : null;
  subjectShown = subject;
  const compiling = watch.status === 'compiling' || (started && latest < 0);
  // Only the session's own file highlights a line, so while another is open the trees are not known.
  const expected = compiling ? [] : started && line !== null && index >= 0 ? treesAt(watch.program.name, text, line, field) : null;
  const graph = readDrawnGraph(doc);
  const panel = readShownConfig(doc);
  const drawn = readTrees(graph);
  const difference = expected && treesDifference(expected, graph);
  const unsettled = drawn.status === 'unsettled' ? drawn.why : null;
  const apart = overlaps(graph);
  const cut = cutValues(graph);
  const left = started ? leftoversIn(text, cut) : [];
  leftovers = cut.filter((value) => left.includes(value) || leftovers.includes(value));
  const now = Date.now();
  const read = (kind: Obligation, checked: string | null, differs: boolean) => followCheck(kind, checkEvent(checked, differs, now));
  did.push(...read('drawing', expected && subject, difference !== null));
  did.push(...read('together', subject, unsettled !== null));
  did.push(...read('apart', subject, apart.length > 0));
  // A step on its way: Step forward is disabled while Play is not, or a buffer is loading.
  const flying = started && page.kind === 'present' && (buffering || (page.forwardDisabled && !page.playDisabled));
  read('flight', `${LOAD}:${requestId}:${latest}`, flying);
  if (did.includes('drawingMet') || did.includes('drawingSettled')) session = drawingSessionTransition(session, { type: 'compared' });
  const open = (Object.keys(checks) as Obligation[]).find((kind) => {
    const check = checks[kind];
    return check.status === 'open' && now - check.since < MAX_WAIT_MS;
  });
  return {
    program,
    index,
    latest,
    line,
    field,
    typesShown: present && panel.tab === 'configure' && panel.types !== null,
    buffering,
    subject,
    expected: expected && [...expected],
    difference,
    unsettled,
    overlaps: apart,
    cutValues: cut.filter((value) => !leftovers.includes(value)),
    session,
    waitFor: open ?? null,
    did,
  };
}

/** The drawing model, what the page draws against it, and the checks still open. Registered after sessionCell, which it reads. */
export const drawingCell = extract((state): DrawingModel => nextModel(state));
