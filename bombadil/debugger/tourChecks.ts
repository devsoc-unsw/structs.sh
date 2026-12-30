// Reads the debugger's onboarding tour (react-joyride) from what the page
// shows. Pure, so it is unit tested in Node.

import type { CompileWatch } from './compileWatch.ts';

/** Only a new rejection showing its diagnostics may interrupt the current tour. */
export function diagnosticsEndTour(before: CompileWatch, after: CompileWatch, consoleVisible: boolean): boolean {
  return consoleVisible && after.status === 'rejected' &&
    (before.status === 'idle' || after.requestId > before.requestId ||
      (before.status === 'compiling' && before.requestId === after.requestId));
}

export type TourButton = 'skip' | 'back' | 'primary' | 'close';
export type TourTask = 'openRoot' | 'openFile' | 'compile';

export type TourView =
  | { status: 'closed' }
  | { status: 'tooltip'; title: string; buttons: TourButton[] }
  | { status: 'task'; title: string; task: TourTask }
  | { status: 'beacon' }
  // Overlay or portal content, but neither tooltip nor beacon.
  | { status: 'between' }
  | { status: 'invalid'; reason: string };

export type TourDom = {
  tooltip: { title: string; actions: string[] } | null;
  beacon: boolean;
  overlay: boolean;
};

const TOUR_BUTTONS: readonly TourButton[] = ['skip', 'back', 'primary', 'close'];

/** The steps without buttons: the user goes on by doing the task. */
const TASK_TITLES: Record<string, TourTask> = {
  'Opening the Root Directory': 'openRoot',
  'Opening a file': 'openFile',
  'Compiling the Code': 'compile',
};

const isTourButton = (action: string): action is TourButton =>
  (TOUR_BUTTONS as readonly string[]).includes(action);

/** Tooltip wins over beacon, beacon over overlay, else closed. A buttonless non-task tooltip is a dead end. */
export function readTour(dom: TourDom): TourView {
  if (dom.tooltip !== null) {
    const title = dom.tooltip.title.trim();
    const buttons = Array.from(new Set(dom.tooltip.actions.filter(isTourButton)));
    if (buttons.length > 0) return { status: 'tooltip', title, buttons };
    const task = Object.hasOwn(TASK_TITLES, title) ? TASK_TITLES[title] : undefined;
    if (task !== undefined) return { status: 'task', title, task };
    return { status: 'invalid', reason: `no way on from "${title}"` };
  }
  if (dom.beacon) return { status: 'beacon' };
  if (dom.overlay) return { status: 'between' };
  return { status: 'closed' };
}

/** Same step of the tour: same status and, for tooltip and task, the same title. */
export function isSameTourStep(a: TourView, b: TourView): boolean {
  switch (a.status) {
    case 'tooltip':
    case 'task':
      return b.status === a.status && b.title === a.title;
    case 'closed':
    case 'beacon':
    case 'between':
    case 'invalid':
      return b.status === a.status;
    default:
      return a satisfies never;
  }
}

const LAST_STEP_TITLE = 'Enjoy Structs.sh!';

/** Whether clicking the button labelled `label` in this view ends the tour: Skip, the X (Close), or anything but Back on the last step. */
export function endsTour(view: TourView, label: string): boolean {
  if (view.status !== 'tooltip') return false;
  return label === 'Skip' || label === 'Close' || (view.title === LAST_STEP_TITLE && label !== 'Back');
}

/** What settles a click: the tour showing another step, or, for a click that ends it, the tour closing. */
export type AdvanceUntil = 'changed' | 'closed';

/**
 * Whether the tour has moved on from the step last clicked. What settles an
 * awaited click comes from whether it ended the tour (`TourModel.endedByUser`).
 */
export type TourAdvance = { status: 'settled' } | { status: 'awaiting'; from: TourView };

export const SETTLED: TourAdvance = { status: 'settled' };

/** Whether `view` settles a click awaiting `until`. Showing nothing, or the same step again, is not moving on. */
function settles(from: TourView, until: AdvanceUntil, view: TourView): boolean {
  switch (until) {
    case 'changed':
      return view.status !== 'between' && !isSameTourStep(from, view);
    case 'closed':
      return view.status === 'closed';
    default:
      return until satisfies never;
  }
}

/** `clicked` is the view a click should move on, or null; `until` says what settles that click. */
export function nextAdvance(
  advance: TourAdvance,
  clicked: TourView | null,
  view: TourView,
  until: AdvanceUntil = 'changed',
): TourAdvance {
  const next: TourAdvance = clicked === null ? advance : { status: 'awaiting', from: clicked };
  if (next.status === 'settled') return next;
  return settles(next.from, until, view) ? SETTLED : next;
}

/**
 * After a task step is done, joyride is stopped and shows nothing for about
 * 0.4-1.7s before its beacon appears. Until then, or for this long, the tour
 * counts as between steps rather than closed.
 */
export const TASK_GAP_MS = 5_000;

/** `advancing` is a click on something that should move the shown step on. */
export type TourClick = { kind: 'none' } | { kind: 'restart' } | { kind: 'advancing'; label: string };

export type TourModel = {
  view: TourView;
  advance: TourAdvance;
  /** The last click on this tour was one that ends it. */
  endedByUser: boolean;
  /** Until when showing nothing counts as between steps; 0 for never. */
  taskGapUntil: number;
};

export const CLOSED_TOUR: TourModel = {
  view: { status: 'closed' },
  advance: SETTLED,
  endedByUser: false,
  taskGapUntil: 0,
};

function endedAfter(model: TourModel, click: TourClick): boolean {
  switch (click.kind) {
    case 'none':
      return model.endedByUser;
    case 'restart':
      return false;
    case 'advancing':
      return endsTour(model.view, click.label);
    default:
      return click satisfies never;
  }
}

function gapAfter(model: TourModel, input: { dom: TourDom; click: TourClick; now: number }): number {
  if (input.click.kind === 'advancing' && model.view.status === 'task') return input.now + TASK_GAP_MS;
  // The gap ends once another step shows; the task's own tooltip can linger for a few states.
  const shown = readTour(input.dom);
  const isShowing = shown.status !== 'closed' && shown.status !== 'between';
  const isLingering = model.advance.status === 'awaiting' && isSameTourStep(model.advance.from, shown);
  return isShowing && !isLingering ? 0 : model.taskGapUntil;
}

/** The tour after one observed state. Never mutates. */
export function nextTourModel(
  model: TourModel,
  input: { dom: TourDom; click: TourClick; now: number; diagnostics?: boolean },
): TourModel {
  const { dom, click, now } = input;
  const taskGapUntil = input.diagnostics ? 0 : gapAfter(model, input);
  const view = readTour({ ...dom, overlay: dom.overlay || now < taskGapUntil });
  const clicked = click.kind === 'advancing' ? model.view : null;
  const endedByUser = endedAfter(model, click);
  // endedByUser stays as the awaited click left it: only Wait follows while awaiting.
  return {
    view,
    advance: nextAdvance(model.advance, clicked, view, endedByUser ? 'closed' : 'changed'),
    endedByUser,
    taskGapUntil,
  };
}
