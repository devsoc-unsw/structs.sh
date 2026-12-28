// Bombadil extraction for the Configure tab (2c.3). It keeps the Configure
// model (configWatch.ts) as module state, which resets on reload as the
// page's does. Each state it applies the last action: what a click landed
// on is read from the boxes of the state before (configPage.ts), Compile
// empties the model (the page clears its session on any Compile click), and
// a new latest step on the timeline of a started session is a stepArrived.
// It then compares the panel and the drawing with the model and follows each
// time-limited check, so the generator can leave the page alone until the
// comparison has really run, and the trace can count how often it did.
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { ANNOTATE_PROGRAMS, SETTLED_LINE } from './annotatePrograms.ts';
import { configDifference, optionsDifference, rolesDifference, type ShownConfig } from './configChecks.ts';
import { drawingDifference, expectedDrawing, wrongLabels, type Expected } from './configDrawing.ts';
import { areaAt, focusedSection, menusShown, readAreas, readDrawing, readOpenSelect, readShownConfig, type Area, type AreaWhat, type Section } from './configPage.ts';
import { NEW_SESSION, NO_CHECK, checkEvent, checkTransition, checkWords, sessionTransition, workOf, type Check, type CheckEvent, type Session } from './configProgress.ts';
import { areTypesDefault, FRESH_CONFIG, isFieldChanged, transition, type ConfigEvent, type ConfigWatch } from './configWatch.ts';
import { compiledSession, readDebugger } from './debuggerExtractor.ts';
import { clickLabel } from './editorExtractor.ts';

/** The same type with mutable arrays, as Bombadil's JSON cells need. */
type Writable<T> = T extends readonly (infer U)[] ? Writable<U>[] : T extends object ? { -readonly [K in keyof T]: Writable<T[K]> } : T;

/** The time-limited checks the generator waits for. */
type Obligation = 'config' | 'drawing' | 'labels' | 'menus';

/** The generator waits for a check at most this long; the properties give up sooner. */
const MAX_WAIT_MS = 6000;
const ESCAPE = 27;
/** The keys that click a focused button. */
const BUTTON_KEYS: Readonly<Record<number, string>> = { 13: 'enter', 32: 'space' };

type Model = {
  watch: ConfigWatch;
  /** Changes whenever the watch does, also across reloads. */
  version: string;
  /** The program of the started session, or null. */
  program: string | null;
  index: number;
  latest: number;
  line: number | null;
  shown: ShownConfig;
  configDifference: string | null;
  rolesDifference: string | null;
  /** The open select offers other fields than its type has. */
  optionsDifference: string | null;
  /** annotate.c from SETTLED_LINE on, at a fresh step (B32), while B29 does not apply. */
  drawing: { subject: string; expected: Expected; difference: string | null } | null;
  /** A fresh step whose variables were once seen as rows. */
  labels: { subject: string; wrong: string[] } | null;
  /** `afterChoice`: this state's action chose a role or a field. */
  menus: { afterChoice: boolean; closed: boolean; select: boolean };
  /** Choices and drawing comparisons made in this session, for annotate.c from SETTLED_LINE on. */
  work: number;
  /** Compile clicks since the page loaded. */
  sessions: number;
  /** annotate.c's `list`, `last` or `solo` is turned off. */
  labelOff: boolean;
  /** A check still open: the generator only waits until it is met or too old. */
  waitFor: Obligation | null;
  /** What this state's action did, and which checks were met or cancelled, for the trace. */
  did: string[];
};

export type ConfigModel = Writable<Model>;

/** Tells this page load apart from the one before a reload, as module state starts again. */
const LOAD = Math.random().toString(36).slice(2, 8);
let watch: ConfigWatch = FRESH_CONFIG;
let version = 0;
let areas: Area[] = [];
let selectWasOpen = false;
let focusedHeader: Section | null = null;
let choices = 0;
/** The last choice, until its menu or select has gone. */
let menusSubject: string | null = null;
/**
 * Each step's stack rows by program and index. The programs are never
 * edited, so they hold in later sessions too, also while Inspect hides the rows.
 */
const rowsByStep: Record<string, string[]> = {};
/** Compile clicks since the page loaded. */
let sessions = 0;
let session: Session = NEW_SESSION;
const checks: Record<Obligation, Check> = { config: NO_CHECK, drawing: NO_CHECK, labels: NO_CHECK, menus: NO_CHECK };

const isEscape = (action: Action | null): boolean =>
  action !== null && typeof action === 'object' && 'PressKey' in action && action.PressKey.code === ESCAPE;

/** Enter or Space, which click the focused button, or null. */
const buttonKeyOf = (action: Action | null): string | null =>
  action !== null && typeof action === 'object' && 'PressKey' in action ? (BUTTON_KEYS[action.PressKey.code] ?? null) : null;

/** The event a click on this box stands for. */
function clickEvent(what: AreaWhat): ConfigEvent | null {
  switch (what.kind) {
    case 'tab':
      return { type: 'tabSelected', tab: what.tab };
    case 'section':
      return { type: 'sectionToggled', section: what.section };
    case 'menuOption':
      return what.section === 'types' ? { type: 'typeRoleChosen', name: what.row, role: what.role } : { type: 'stackRoleChosen', row: what.row, role: what.role };
    case 'option':
      return { type: 'fieldChosen', name: what.row, field: what.field, choice: what.choice };
    case 'role':
    case 'select':
      return null;
    default:
      return what satisfies never;
  }
}

/** Words for a section just opened or closed. */
function sectionWords(section: Section, after: ConfigWatch): string[] {
  const open = section === 'types' ? after.view.typesOpen : after.view.stackOpen;
  const kept = !open && section === 'stack' && after.status === 'listed' && Object.keys(after.stack).length > 0;
  return [`${open ? 'opened' : 'closed'}:${section}`, ...(kept ? ['closedWithChoices'] : [])];
}

/** Words for the trace, so a run's coverage can be counted. */
function clickWords(what: AreaWhat, before: ConfigWatch, after: ConfigWatch): string[] {
  const changed = before !== after;
  switch (what.kind) {
    case 'tab':
      return changed ? [`tab:${what.tab}`, ...(isSectionClosed(after) ? [`tab:${what.tab}WithClosed`] : [])] : [];
    case 'section':
      return sectionWords(what.section, after);
    case 'menuOption': {
      if (!changed) return ['choice', 'sameChoice'];
      const impossible = after.status === 'listed' && Object.hasOwn(after.settings, what.row) && after.settings[what.row].status === 'impossible';
      const nonPointer = what.section === 'stack' && what.role === 'linkedList' && !what.row.includes('*');
      return ['choice', what.section === 'types' ? 'typeRole' : 'stackRole', ...(impossible ? ['impossible'] : []), ...(nonPointer ? ['nonPointerOn'] : [])];
    }
    case 'option':
      if (!changed) return ['choice', 'sameChoice'];
      // One select's choice must keep the other's: seen once that one is not the first.
      return ['choice', 'field', `${what.field}=${what.choice}`, ...(isFieldChanged(after, what.row, what.field === 'data' ? 'next' : 'data') ? [`${what.field}KeepsOther`] : [])];
    case 'role':
      return ['menuToggled'];
    case 'select':
      return ['selectOpened'];
    default:
      return what satisfies never;
  }
}

const isSectionClosed = ({ view }: ConfigWatch): boolean => !view.typesOpen || !view.stackOpen;

/** Whether annotate.c's `list`, `last` or `solo`, which point at drawn nodes, is turned off. */
const isLabelOff = (now: ConfigWatch): boolean =>
  now.status === 'listed' && ['list', 'last', 'solo'].some((name) => Object.hasOwn(now.stack, name) && now.stack[name] === 'notVisualized');

/** A change of a type's settings: stack choices made before line 37 are mostly of names main does not have. */
const isTypeEvent = (event: ConfigEvent | null): boolean => event?.type === 'typeRoleChosen' || event?.type === 'fieldChosen';

/** Applies this state's action and timeline to the model; returns its words and whether it chose something. */
function follow(state: State, latest: number, line: number | null): { did: string[]; chose: boolean } {
  const did: string[] = [];
  const action = state.lastAction;
  let chose = false;
  if (action && typeof action === 'object' && 'Click' in action) {
    const what = areaAt(areas, action.Click.point, clickLabel(action));
    const event = what && clickEvent(what);
    if (what) {
      const before = watch;
      if (event) watch = transition(watch, event);
      did.push(...clickWords(what, before, watch));
      chose = what.kind === 'menuOption' || what.kind === 'option';
      if (isTypeEvent(event) && before !== watch) session = sessionTransition(session, { type: 'typeChanged' });
    }
  }
  const key = buttonKeyOf(action);
  if (key !== null && focusedHeader !== null) {
    watch = transition(watch, { type: 'sectionToggled', section: focusedHeader });
    did.push(...sectionWords(focusedHeader, watch), `headerKey:${key}`);
  }
  if (isEscape(action) && selectWasOpen) did.push('escape', ...(areTypesDefault(watch) ? [] : ['escapeKept']));
  if (clickLabel(action) === 'Compile') {
    const dropped = watch.status === 'listed' && (!areTypesDefault(watch) || Object.keys(watch.stack).length > 0);
    watch = transition(watch, { type: 'compiled' });
    sessions += 1;
    session = sessionTransition(session, { type: 'compiled' });
    did.push('compiled', ...(dropped ? ['recompileDropped'] : []));
  }
  const compile = compiledSession().watch;
  if (compile.status === 'started' && latest >= 0) {
    const before = watch;
    const types = ANNOTATE_PROGRAMS[compile.program.name]?.types ?? [];
    watch = transition(watch, { type: 'stepArrived', latest, types });
    if (before !== watch) did.push(before.status === 'empty' ? 'firstStep' : 'step', ...(watch.view.tab === 'inspect' ? ['stepInInspect'] : []));
    // A label that is off must stay off at the steps that arrive later.
    if (before !== watch && session.status === 'settled' && isLabelOff(watch)) did.push('stepWithOff', ...(watch.view.tab === 'inspect' ? ['stepWithOffInInspect'] : []));
  }
  if (compile.status === 'started' && session.status === 'building') {
    if (compile.program.name !== 'annotate.c') session = sessionTransition(session, { type: 'otherStarted' });
    else if (line !== null && line >= SETTLED_LINE) {
      session = sessionTransition(session, { type: 'settledReached' });
      did.push('reached37');
    }
  }
  return { did, chose };
}

/** Moves one check on; returns what became of it, for the trace. */
function followCheck(kind: Obligation, event: CheckEvent): string[] {
  const before = checks[kind];
  checks[kind] = checkTransition(before, event);
  return checkWords(kind, before, checks[kind]);
}

function nextModel(state: State): Model {
  const doc = state.document;
  const page = readDebugger(doc);
  const present = page.kind === 'present';
  const latest = present ? page.timelineMax : -1;
  const index = present ? page.timelineIndex : -1;
  const line = present ? page.highlightedLine : null;
  const before = watch;
  const { did, chose } = present ? follow(state, latest, line) : { did: [], chose: false };
  if (watch !== before) version += 1;
  const subject = `${LOAD}:${version}`;
  const compile = compiledSession().watch;
  const program = compile.status === 'started' ? compile.program.name : null;
  const shown = readShownConfig(doc);
  const drawn = readDrawing(doc);
  // B32: a step made before the last change keeps its old drawing, so only fresh steps are compared.
  const fresh = watch.status === 'listed' && index >= watch.changedAt;
  // Before a step is shown the slider says 0 too, with no line and no rows (B11).
  if (watch.status === 'listed' && line !== null && shown.stack !== null) rowsByStep[`${program}:${index}`] = shown.stack.map((row) => row.text);
  // Only the session's own file highlights a line, so while another is open nothing is expected.
  const expected = watch.status === 'listed' && program === 'annotate.c' && line !== null && line >= SETTLED_LINE && fresh ? expectedDrawing(watch) : null;
  const drawing = expected && { subject: `${subject}:${index}`, expected, difference: drawingDifference(expected, drawn) };
  const rows = rowsByStep[`${program}:${index}`] ?? null;
  const labels = fresh && rows ? { subject: `${subject}:${index}`, wrong: wrongLabels(watch, rows, drawn) } : null;
  const shownMenus = menusShown(doc);
  const closed = shownMenus.menus === 0 && !shownMenus.select && !shownMenus.bodyBlocked;
  if (chose) {
    choices += 1;
    menusSubject = `${LOAD}:${choices}`;
  }
  const difference = present ? configDifference(watch, shown) : null;
  const now = Date.now();
  const read = (kind: Obligation, checked: string | null, differs: boolean) => did.push(...followCheck(kind, checkEvent(checked, differs, now)));
  read('config', present ? subject : null, difference !== null);
  read('drawing', drawing?.subject ?? null, drawing !== null && drawing.difference !== null);
  read('labels', labels?.subject ?? null, labels !== null && labels.wrong.length > 0);
  read('menus', menusSubject, !closed);
  if (closed) menusSubject = null;
  session = sessionTransition(session, { type: 'worked', count: did.filter((word) => ['choice', 'drawingMet', 'drawingSettled'].includes(word)).length });
  if (did.includes('drawingMet') || did.includes('drawingSettled')) {
    if (session.status === 'settled') did.push(...Array<string>(session.earlyChanges).fill('earlyCompared'));
    session = sessionTransition(session, { type: 'drawingCompared' });
  }
  const open = (Object.keys(checks) as Obligation[]).find((kind) => {
    const check = checks[kind];
    return check.status === 'open' && now - check.since < MAX_WAIT_MS;
  });
  areas = readAreas(doc);
  selectWasOpen = shownMenus.select;
  focusedHeader = focusedSection(doc);
  return {
    watch,
    version: subject,
    program,
    index,
    latest,
    line,
    shown,
    configDifference: difference,
    rolesDifference: present ? rolesDifference(watch, shown) : null,
    optionsDifference: optionsDifference(watch, readOpenSelect(doc)),
    drawing,
    labels,
    menus: { afterChoice: chose, closed, select: shownMenus.select },
    work: workOf(session),
    sessions,
    labelOff: isLabelOff(watch),
    waitFor: open ?? null,
    did,
  };
}

/** The Configure model, what the page shows against it, and the checks still open. Registered after sessionCell, which it reads. */
export const configCell = extract((state): ConfigModel => nextModel(state) as ConfigModel);
