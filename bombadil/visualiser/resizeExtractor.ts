// Bombadil extractor for the resize spec: reads the layout and any open popup
// (resizeDom.ts), checks them (resizeChecks.ts, resizePopupChecks.ts),
// follows each SetViewport with a ResizeWatch until the page settles at that
// size and each click on a popup's trigger with a PopupWatch until it opens
// (resizeWatch.ts), and credits coverage only for what it actually saw work,
// from which it picks the generator's next goal (resizePlan.ts). The watches
// and coverage live in sessionStorage under a key of ours, as an extractor's
// module state is lost on a reload.
import { extract, type Action } from '@antithesishq/bombadil/browser';
import { clickPointOf } from '../shared/actionOf.ts';
import { isDisabledControl, SELECTORS } from './extractors.ts';
import { parsePlaybackStatus, parseVisualiserRoute, type PlaybackStatus } from './parsers.ts';
import {
  RESIZE_TOPICS,
  viewportNameOf,
  visualiserLayoutDifference,
  type PopupSnapshot,
  type Viewport,
  type VisualiserViewportName,
} from './resizeChecks.ts';
import {
  readPopupSnapshot,
  readPopupTriggers,
  readResizeSpots,
  readRunButtonBox,
  readVisualiserLayoutSnapshot,
  speedMenuScrolls,
  type ResizeSpots,
} from './resizeDom.ts';
import {
  goalSubjectKey,
  goalTargetDifference,
  INITIAL_RESIZE_COVERAGE,
  nextResizeGoal,
  spotForGoal,
  type ResizeCoverage,
  type ResizeGoal,
} from './resizePlan.ts';
import { isB72SpeedClip, popupViewportDifference } from './resizePopupChecks.ts';
import {
  INITIAL_OPERATION_WATCH,
  INITIAL_POPUP_WATCH,
  INITIAL_RESIZE_WATCH,
  operationWatchDifference,
  operationWatchTransition,
  popupWatchDifference,
  popupWatchTransition,
  resizeWatchDifference,
  resizeWatchTransition,
  settledMidRun,
  shouldCheckStageFitted,
  watchesAfterAction,
  type OperationWatch,
  type PreviousLayout,
  type ResizeWatches,
  type PopupWatch,
  type ResizeWatch,
} from './resizeWatch.ts';

export type ResizeModel = {
  viewport: Viewport;
  topic: string | null;
  playbackStatus: PlaybackStatus;
  popupKind: PopupSnapshot['kind'];
  watch: ResizeWatch;
  popupWatch: PopupWatch;
  coverage: ResizeCoverage;
  operationWatch: OperationWatch;
  /** Monotonic subject for each resize or topic change. */
  resizeEpoch: number;
  layoutDiff: string | null;
  popupDiff: string | null;
  /** The open popup only breaks the check through a known, deferred client bug; it earns no coverage. */
  knownFinding: 'B72' | null;
  /** Why the last SetViewport has not settled yet; null once it has, or with none under way. */
  resizeDiff: string | null;
  /** Why the popup whose trigger was just clicked has not opened; null once it has, or with no click. */
  popupOpenDiff: string | null;
  operationDiff: string | null;
  /** Why the goal's control cannot be clicked; null when it can, or the goal clicks none. */
  goalDiff: string | null;
  /** What each time-limited check is tied to: a new one restarts it. */
  layoutSubject: string;
  popupSubject: string;
  resizeSubject: string;
  popupOpenSubject: string;
  operationSubject: string;
  goalSubject: string;
  activeGoal: ResizeGoal | null;
  spots: ResizeSpots;
  /** A check is open or a resize is settling, so the generator waits rather than moving on. */
  waiting: boolean;
  /** The size a resize during playback last settled at, for the trace. */
  lastMidRunResize: VisualiserViewportName | null;
};

/** What the extractor keeps between states. */
type Kept = ResizeWatches & {
  coverage: ResizeCoverage;
  lastMidRunResize: VisualiserViewportName | null;
  prev: PreviousLayout | null;
};

const KEPT_KEY = 'bombadil-visualiser-resize';

const INITIAL_KEPT: Kept = {
  watch: INITIAL_RESIZE_WATCH,
  popupWatch: INITIAL_POPUP_WATCH,
  popupOpenSeq: 0,
  operationWatch: INITIAL_OPERATION_WATCH,
  operationSeq: 0,
  coverage: INITIAL_RESIZE_COVERAGE,
  epoch: 0,
  lastMidRunResize: null,
  prev: null,
};

function storageOf(win: Window): Storage | null {
  try {
    return win.sessionStorage;
  } catch {
    return null;
  }
}

function loadKept(win: Window): Kept {
  try {
    const raw = storageOf(win)?.getItem(KEPT_KEY);
    if (!raw) return INITIAL_KEPT;
    const parsed = JSON.parse(raw) as Partial<Kept>;
    return {
      ...INITIAL_KEPT,
      ...parsed,
      coverage: { ...INITIAL_RESIZE_COVERAGE, ...parsed.coverage },
    };
  } catch {
    return INITIAL_KEPT;
  }
}

function saveKept(win: Window, kept: Kept): void {
  try {
    storageOf(win)?.setItem(KEPT_KEY, JSON.stringify(kept));
  } catch {
    // A full or refused sessionStorage only loses coverage across a reload.
  }
}

const withName = <T>(list: readonly T[], item: T): T[] => (list.includes(item) ? [...list] : [...list, item]);

/** The size the last action asked for, if it was a SetViewport. */
function requestedSize(action: Action | null): Viewport | null {
  if (!action || typeof action !== 'object' || !('SetViewport' in action)) return null;
  return action.SetViewport;
}

function readPlaybackStatus(doc: Document): PlaybackStatus {
  const play = doc.querySelector(SELECTORS.playback)?.querySelector(SELECTORS.playButton) ?? null;
  return parsePlaybackStatus(play?.getAttribute('aria-label'), play ? isDisabledControl(play) : true);
}

let memory: Kept | null = null;

export const resizeCell = extract((state): ResizeModel => {
  const doc = state.document;
  const win = state.window;
  const kept = memory ?? loadKept(win);
  const layout = readVisualiserLayoutSnapshot(doc, win);
  const popup = readPopupSnapshot(doc, win);
  const pathname = win.location.pathname;
  const route = parseVisualiserRoute(pathname);
  const topic = route.kind === 'visualiser' ? route.topic : null;
  const playbackStatus = readPlaybackStatus(doc);
  const { viewport, visibleShapeCount } = layout;
  let { coverage, lastMidRunResize } = kept;
  const pending = watchesAfterAction(
    kept, kept.prev, pathname, requestedSize(state.lastAction), clickPointOf(state.lastAction),
  );
  const { epoch, popupOpenSeq, operationSeq } = pending;
  const popupWatch = popupWatchTransition(pending.popupWatch, { type: 'observed', popupKind: popup.kind });
  const popupOpenDiff = popupWatchDifference(popupWatch, popup.kind);
  const operationWatch = operationWatchTransition(pending.operationWatch, {
    type: 'observed', playbackStatus, testedMidRunResize: coverage.testedMidRunResize,
  });
  const operationDiff = operationWatchDifference(operationWatch, playbackStatus);

  const checkFitted = shouldCheckStageFitted(playbackStatus, pending.watch.status);
  const layoutDiff = topic === null ? null : visualiserLayoutDifference(layout, { checkFitted });
  const seenPopupDiff = popupViewportDifference(popup, viewport);
  const knownFinding =
    seenPopupDiff !== null && isB72SpeedClip(popup, viewport, speedMenuScrolls(doc, win), layout.speedTriggerBox)
      ? 'B72'
      : null;
  const popupDiff = knownFinding === null ? seenPopupDiff : null;
  const watch = resizeWatchTransition(pending.watch, { type: 'observed', viewport, layoutDiff, visibleShapeCount });
  if (pending.watch.status === 'expecting' && settledMidRun(pending.watch, watch)) {
    coverage = { ...coverage, testedMidRunResize: true };
    lastMidRunResize = pending.watch.target;
  }
  const resizeDiff =
    watch.status === 'expecting'
      ? (resizeWatchDifference(watch, viewport, visibleShapeCount) ?? layoutDiff ?? 'the resize has not settled')
      : null;

  const named = viewportNameOf(viewport);
  if (named !== null && watch.status === 'idle' && layoutDiff === null) {
    coverage = { ...coverage, visitedViewports: withName(coverage.visitedViewports, named) };
  }
  if (named !== null && popup.kind === 'speed') {
    if (seenPopupDiff === null) {
      coverage = { ...coverage, testedSpeedMenuViewports: withName(coverage.testedSpeedMenuViewports, named) };
    } else if (knownFinding === 'B72') {
      coverage = { ...coverage, deferredSpeedMenuViewports: withName(coverage.deferredSpeedMenuViewports, named) };
    }
  }
  if (named === 'phone' && popup.kind === 'menu' && seenPopupDiff === null) {
    coverage = { ...coverage, testedMoreMenuOnPhone: true };
  }
  if (named === 'landscape' && popup.kind === 'dialog' && seenPopupDiff === null) {
    coverage = { ...coverage, testedShortcutsOnLandscape: true };
  }
  const resizeTopic = RESIZE_TOPICS.find((name) => name === topic);
  if (resizeTopic !== undefined && layoutDiff === null) {
    coverage = { ...coverage, testedTopics: withName(coverage.testedTopics, resizeTopic) };
  }

  const activeGoal = nextResizeGoal(coverage, {
    currentTopic: topic,
    viewport,
    popupOpen: popup.kind !== 'closed',
    playbackStatus,
    hasVisibleShapes: visibleShapeCount > 0,
  });
  const spots = readResizeSpots(doc, win);
  const waiting = watch.status === 'expecting' || layoutDiff !== null || popupDiff !== null ||
    popupOpenDiff !== null || operationDiff !== null;
  const goalDiff = waiting ? null : goalTargetDifference(activeGoal, spotForGoal(activeGoal, spots));

  const next: Kept = {
    watch,
    popupWatch,
    popupOpenSeq,
    operationWatch,
    operationSeq,
    coverage,
    epoch,
    lastMidRunResize,
    prev: {
      visibleShapeCount,
      stageBox: layout.stageBox,
      playbackStatus,
      popupKind: popup.kind,
      pathname,
      triggers: readPopupTriggers(doc),
      guidedRunBox: activeGoal?.kind === 'runOperation' ? readRunButtonBox(doc) : null,
    },
  };
  memory = next;
  saveKept(win, next);

  return {
    viewport,
    topic,
    playbackStatus,
    popupKind: popup.kind,
    watch,
    popupWatch,
    operationWatch,
    coverage,
    resizeEpoch: epoch,
    layoutDiff,
    popupDiff,
    knownFinding,
    resizeDiff,
    popupOpenDiff,
    operationDiff,
    goalDiff,
    layoutSubject: `${epoch}|${pathname}`,
    popupSubject: `${epoch}|${popup.kind}`,
    resizeSubject: String(epoch),
    popupOpenSubject: String(popupOpenSeq),
    operationSubject: String(operationSeq),
    goalSubject: `${epoch}|${pathname}|${goalSubjectKey(activeGoal)}`,
    activeGoal,
    spots,
    waiting,
    lastMidRunResize,
  };
});
