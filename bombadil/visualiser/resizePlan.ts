// The resize spec's plan, pure: the coverage seen so far, the next goal the
// generator steers toward, and the control each goal must be able to click.
// Nothing here imports Bombadil, so Node can load it directly in
// resizeWatch.test.mjs.
import { RESIZE_TOPICS, viewportNameOf, type Viewport, type VisualiserViewportName } from './resizeChecks.ts';

/** What the run has seen work so far. */
export type ResizeCoverage = {
  /** Sizes seen with a clean layout. */
  visitedViewports: VisualiserViewportName[];
  /** Sizes the Speed menu was seen open and on screen at. */
  testedSpeedMenuViewports: VisualiserViewportName[];
  /** Sizes whose Speed menu goal was handled via a known finding (B72) without earning normal coverage. */
  deferredSpeedMenuViewports: VisualiserViewportName[];
  /** Whether the More menu was seen open and on screen on the phone. */
  testedMoreMenuOnPhone: boolean;
  /** Whether the Shortcuts dialog was seen open and on screen on the landscape phone. */
  testedShortcutsOnLandscape: boolean;
  /** Whether a resize asked for while a run played settled cleanly. */
  testedMidRunResize: boolean;
  /** Resize topics seen with a clean layout. */
  testedTopics: string[];
};

export const INITIAL_RESIZE_COVERAGE: ResizeCoverage = {
  visitedViewports: [],
  testedSpeedMenuViewports: [],
  deferredSpeedMenuViewports: [],
  testedMoreMenuOnPhone: false,
  testedShortcutsOnLandscape: false,
  testedMidRunResize: false,
  testedTopics: [],
};

/** The next thing the generator steers toward. */
export type ResizeGoal =
  | { kind: 'closePopup' }
  | { kind: 'openSpeedMenu'; viewport: VisualiserViewportName }
  | { kind: 'openMoreMenu' }
  | { kind: 'openShortcuts' }
  | { kind: 'runOperation' }
  | { kind: 'resize'; target: VisualiserViewportName }
  | { kind: 'switchTopic'; topic: string };

export type ResizeGoalContext = {
  currentTopic: string | null;
  viewport: Viewport;
  popupOpen: boolean;
  playbackStatus: 'idle' | 'playing' | 'paused' | 'complete' | 'unknown';
  hasVisibleShapes: boolean;
};

/** The order sizes are visited in: the phone first, then turned, then desktop, then narrow. */
const VIEWPORT_ORDER = ['phone', 'landscape', 'desktop', 'narrow'] as const;

/** Whether the Speed menu goal at `vp` has either passed cleanly or been deferred by a known finding. */
const speedMenuHandled = (coverage: ResizeCoverage, vp: VisualiserViewportName): boolean =>
  coverage.testedSpeedMenuViewports.includes(vp) ||
  (coverage.deferredSpeedMenuViewports?.includes(vp) ?? false);

/** Whether everything to test at `vp` has been seen working there. */
const isCovered = (coverage: ResizeCoverage, vp: VisualiserViewportName): boolean =>
  coverage.visitedViewports.includes(vp) &&
  speedMenuHandled(coverage, vp) &&
  (vp !== 'phone' || coverage.testedMoreMenuOnPhone) &&
  (vp !== 'landscape' || coverage.testedShortcutsOnLandscape);

/**
 * The next goal toward full coverage, or null once everything is covered:
 * close a popup, try the Speed menu at this size, the More menu on the phone,
 * the Shortcuts dialog on the landscape phone, a resize while a run plays,
 * then the remaining sizes, then the remaining topics.
 */
export function nextResizeGoal(coverage: ResizeCoverage, context: ResizeGoalContext): ResizeGoal | null {
  if (context.popupOpen) return { kind: 'closePopup' };
  const currentVp = viewportNameOf(context.viewport);
  if (currentVp !== null && !speedMenuHandled(coverage, currentVp)) {
    return { kind: 'openSpeedMenu', viewport: currentVp };
  }
  if (currentVp === 'phone' && !coverage.testedMoreMenuOnPhone) return { kind: 'openMoreMenu' };
  if (currentVp === 'landscape' && !coverage.testedShortcutsOnLandscape) return { kind: 'openShortcuts' };
  if (!coverage.testedMidRunResize) {
    if (context.playbackStatus === 'playing') {
      return { kind: 'resize', target: currentVp === 'landscape' ? 'phone' : 'landscape' };
    }
    if (currentVp === 'phone' || currentVp === 'landscape') return { kind: 'runOperation' };
  }
  for (const vp of VIEWPORT_ORDER) {
    if (!isCovered(coverage, vp) && vp !== currentVp) return { kind: 'resize', target: vp };
  }
  for (const topic of RESIZE_TOPICS) {
    if (!coverage.testedTopics.includes(topic) && topic !== context.currentTopic) {
      return { kind: 'switchTopic', topic };
    }
  }
  return null;
}

/** The controls a goal clicks. */
type GoalControl = 'speedTrigger' | 'moreButton' | 'shortcutsButton' | 'submitButton';

/** Where a control sits: a click target when it is on screen and uncovered, and its page y when shown. */
export type GoalSpot = { target: object | null; docY: number | null };

const CONTROL_NAMES: Record<GoalControl, string> = {
  speedTrigger: 'Speed trigger',
  moreButton: 'More button',
  shortcutsButton: 'Keyboard shortcuts button',
  submitButton: "operation's submit button",
};

/** The control a goal must click, or null for goals that click none of them. */
function goalControlOf(goal: ResizeGoal): GoalControl | null {
  switch (goal.kind) {
    case 'openSpeedMenu':
      return 'speedTrigger';
    case 'openMoreMenu':
      return 'moreButton';
    case 'openShortcuts':
      return 'shortcutsButton';
    case 'runOperation':
      return 'submitButton';
    case 'closePopup':
    case 'resize':
    case 'switchTopic':
      return null;
    default:
      return goal satisfies never;
  }
}

/** Where the control `goal` clicks sits, or null when it clicks none. */
export function spotForGoal(goal: ResizeGoal | null, spots: Record<GoalControl, GoalSpot>): GoalSpot | null {
  const control = goal === null ? null : goalControlOf(goal);
  return control === null ? null : spots[control];
}

/** Why the control a goal must click cannot be clicked, or null. */
export function goalTargetDifference(goal: ResizeGoal | null, spot: GoalSpot | null): string | null {
  const control = goal === null ? null : goalControlOf(goal);
  if (goal === null || control === null || spot === null || spot.target !== null) return null;
  const name = CONTROL_NAMES[control];
  return spot.docY === null
    ? `the ${name} the ${goal.kind} goal needs is missing`
    : `the ${name} the ${goal.kind} goal needs (page y=${Math.round(spot.docY)}) is off screen, covered or disabled`;
}

/** What a stall on a goal is tied to: a new goal restarts the wait. */
export const goalSubjectKey = (goal: ResizeGoal | null): string => (goal === null ? 'none' : JSON.stringify(goal));
