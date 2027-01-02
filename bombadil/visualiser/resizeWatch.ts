// The resize spec's watches, as pure state machines: one on the last
// SetViewport until the page shows that size with a clean layout, one on the
// last click on a popup's trigger until that popup opens, and one on the
// mid-run goal's Run click until playback starts. Nothing here imports
// Bombadil, so Node can load it directly in resizeWatch.test.mjs.
import type { PlaybackStatus } from './parsers.ts';
import {
  viewportNameOf,
  type PopupSnapshot,
  type RectBox,
  type Viewport,
  type VisualiserViewportName,
} from './resizeChecks.ts';

/** Whether a click at `point` landed inside `box`. */
export const isPointInBox = (point: { x: number; y: number } | null, box: RectBox | null): boolean =>
  point !== null && box !== null && point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;

/** Idle, or waiting for the page to settle at the size just asked for. */
export type ResizeWatch =
  | { status: 'idle' }
  | {
      status: 'expecting';
      target: VisualiserViewportName;
      width: number;
      height: number;
      /** Whether the stage showed shapes before the resize, so it must after. */
      hadShapes: boolean;
      prevStage: RectBox | null;
      /** Whether a run was playing when the resize was asked for. */
      midRun: boolean;
    };

export type ResizeWatchEvent =
  | {
      type: 'requested';
      target: VisualiserViewportName;
      width: number;
      height: number;
      hadShapes: boolean;
      prevStage: RectBox | null;
      midRun: boolean;
    }
  | { type: 'observed'; viewport: Viewport; layoutDiff: string | null; visibleShapeCount: number }
  | { type: 'reset' };

export const INITIAL_RESIZE_WATCH: ResizeWatch = { status: 'idle' };

/** Why the page does not yet show what the watch expects, or null. */
export function resizeWatchDifference(
  watch: ResizeWatch,
  viewport: Viewport,
  visibleShapeCount: number,
): string | null {
  switch (watch.status) {
    case 'idle':
      return null;
    case 'expecting':
      if (viewport.width !== watch.width || viewport.height !== watch.height) {
        return `asked for ${watch.width}x${watch.height} (${watch.target}) but the page is ${viewport.width}x${viewport.height}`;
      }
      if (watch.hadShapes && visibleShapeCount <= 0) {
        return `the drawing's shapes disappeared after the resize to ${watch.target}`;
      }
      return null;
    default:
      return watch satisfies never;
  }
}

/** The watch after an event: a request starts it, a clean observation of the size ends it. */
export function resizeWatchTransition(state: ResizeWatch, event: ResizeWatchEvent): ResizeWatch {
  switch (event.type) {
    case 'requested': {
      const { target, width, height, hadShapes, prevStage, midRun } = event;
      return { status: 'expecting', target, width, height, hadShapes, prevStage, midRun };
    }
    case 'observed':
      if (
        state.status === 'expecting' &&
        resizeWatchDifference(state, event.viewport, event.visibleShapeCount) === null &&
        event.layoutDiff === null
      ) {
        return INITIAL_RESIZE_WATCH;
      }
      return state;
    case 'reset':
      return state.status === 'idle' ? state : INITIAL_RESIZE_WATCH;
    default:
      return event satisfies never;
  }
}

/** Whether an observation ended a resize asked for mid-run cleanly: a reset ends it unsettled. */
export const settledMidRun = (before: ResizeWatch, after: ResizeWatch): boolean =>
  before.status === 'expecting' && before.midRun && after.status === 'idle';

/**
 * Whether the drawing must be centred and fitted, not just contained: at rest,
 * or paused while a resize settles, as Stage refits a paused drawing too.
 */
export function shouldCheckStageFitted(playbackStatus: PlaybackStatus, watchStatus: ResizeWatch['status']): boolean {
  return playbackStatus === 'idle' || playbackStatus === 'complete' || (playbackStatus === 'paused' && watchStatus === 'expecting');
}

/** Idle, or waiting for the Run click of the mid-run resize goal to start playback. */
export type OperationWatch = { status: 'idle' } | { status: 'awaitingPlayback' };

export type OperationWatchEvent =
  | { type: 'submitted' }
  | { type: 'observed'; playbackStatus: PlaybackStatus; testedMidRunResize: boolean }
  | { type: 'reset' };

export const INITIAL_OPERATION_WATCH: OperationWatch = { status: 'idle' };

/**
 * The operation watch after an event: a Run click starts it (a repeat keeps
 * the same wait), seeing playback, or the mid-run resize already covered,
 * ends it. Only a resize or a new page resets it, never an operation error.
 */
export function operationWatchTransition(state: OperationWatch, event: OperationWatchEvent): OperationWatch {
  switch (event.type) {
    case 'submitted':
      return state.status === 'awaitingPlayback' ? state : { status: 'awaitingPlayback' };
    case 'observed':
      return event.playbackStatus === 'playing' || event.testedMidRunResize ? INITIAL_OPERATION_WATCH : state;
    case 'reset':
      return state.status === 'idle' ? state : INITIAL_OPERATION_WATCH;
    default:
      return event satisfies never;
  }
}

/** Why the Run click has not started playback, or null. */
export function operationWatchDifference(watch: OperationWatch, playbackStatus: PlaybackStatus): string | null {
  switch (watch.status) {
    case 'idle':
      return null;
    case 'awaitingPlayback':
      return playbackStatus === 'playing' ? null : 'clicking Run for the mid-run resize goal did not start playback';
    default:
      return watch satisfies never;
  }
}

/** The popups a click opens: the Speed menu, the More menu and the Shortcuts dialog. */
export type PopupTrigger = 'speed' | 'menu' | 'dialog';

/** Where the control that opens each popup sits. */
export type PopupTriggers = Record<PopupTrigger, RectBox | null>;

/** Idle, or waiting for the popup whose trigger was just clicked to open. */
export type PopupWatch = { status: 'idle' } | { status: 'expectOpen'; expected: PopupTrigger };

export type PopupWatchEvent =
  | { type: 'triggered'; expected: PopupTrigger }
  | { type: 'observed'; popupKind: PopupSnapshot['kind'] }
  | { type: 'reset' };

export const INITIAL_POPUP_WATCH: PopupWatch = { status: 'idle' };

const TRIGGER_NAMES: Record<PopupTrigger, string> = {
  speed: 'Speed trigger',
  menu: 'More button',
  dialog: 'Keyboard shortcuts button',
};

/** The trigger a click at `point` landed on, or null. */
export function popupTriggerAt(point: { x: number; y: number } | null, triggers: PopupTriggers): PopupTrigger | null {
  return (Object.keys(TRIGGER_NAMES) as PopupTrigger[]).find((trigger) => isPointInBox(point, triggers[trigger])) ?? null;
}

/** The popup watch after an event: a trigger click starts it, seeing its popup open ends it. */
export function popupWatchTransition(state: PopupWatch, event: PopupWatchEvent): PopupWatch {
  switch (event.type) {
    case 'triggered':
      return { status: 'expectOpen', expected: event.expected };
    case 'observed':
      return state.status === 'expectOpen' && event.popupKind === state.expected ? INITIAL_POPUP_WATCH : state;
    case 'reset':
      return state.status === 'idle' ? state : INITIAL_POPUP_WATCH;
    default:
      return event satisfies never;
  }
}

/** Why the popup a click asked for has not opened, or null. */
export function popupWatchDifference(watch: PopupWatch, popupKind: PopupSnapshot['kind']): string | null {
  switch (watch.status) {
    case 'idle':
      return null;
    case 'expectOpen':
      if (popupKind === watch.expected) return null;
      return `a click on the ${TRIGGER_NAMES[watch.expected]} did not open its ${watch.expected} (${popupKind === 'closed' ? 'nothing' : `a ${popupKind}`} is open)`;
    default:
      return watch satisfies never;
  }
}

/** Each sequence identifies the action a time-limited property is checking. */
export type ResizeWatches = {
  watch: ResizeWatch;
  epoch: number;
  popupWatch: PopupWatch;
  popupOpenSeq: number;
  operationWatch: OperationWatch;
  operationSeq: number;
};

export type PreviousLayout = {
  pathname: string;
  visibleShapeCount: number;
  stageBox: RectBox | null;
  playbackStatus: PlaybackStatus;
  popupKind: PopupSnapshot['kind'];
  triggers: PopupTriggers;
  guidedRunBox: RectBox | null;
};

/** Invalidate every old subject before an observation on another topic can settle it. */
export function watchesForPath(state: ResizeWatches, previousPath: string | null, pathname: string): ResizeWatches {
  if (previousPath === null || previousPath === pathname) return state;
  return {
    watch: resizeWatchTransition(state.watch, { type: 'reset' }),
    epoch: state.epoch + 1,
    popupWatch: popupWatchTransition(state.popupWatch, { type: 'reset' }),
    popupOpenSeq: state.popupOpenSeq + 1,
    operationWatch: operationWatchTransition(state.operationWatch, { type: 'reset' }),
    operationSeq: state.operationSeq + 1,
  };
}

/** Interpret the last action against the layout that the generator used to choose it. */
export function watchesAfterAction(
  state: ResizeWatches,
  prev: PreviousLayout | null,
  pathname: string,
  asked: Viewport | null,
  click: { x: number; y: number } | null,
): ResizeWatches {
  if (prev !== null && prev.pathname !== pathname) return watchesForPath(state, prev.pathname, pathname);
  const target = asked ? viewportNameOf(asked) : null;
  if (asked && target) {
    return {
      watch: resizeWatchTransition(state.watch, {
        type: 'requested',
        target,
        width: asked.width,
        height: asked.height,
        hadShapes: (prev?.visibleShapeCount ?? 0) > 0,
        prevStage: prev?.stageBox ?? null,
        midRun: prev?.playbackStatus === 'playing',
      }),
      epoch: state.epoch + 1,
      popupWatch: popupWatchTransition(state.popupWatch, { type: 'reset' }),
      popupOpenSeq: state.popupOpenSeq,
      operationWatch: operationWatchTransition(state.operationWatch, { type: 'reset' }),
      operationSeq: state.operationSeq,
    };
  }
  if (prev?.popupKind !== 'closed' || click === null) return state;
  if (isPointInBox(click, prev.guidedRunBox)) {
    if (state.operationWatch.status === 'awaitingPlayback') return state;
    return {
      ...state,
      operationWatch: operationWatchTransition(state.operationWatch, { type: 'submitted' }),
      operationSeq: state.operationSeq + 1,
    };
  }
  const expected = popupTriggerAt(click, prev.triggers);
  if (expected === null) return state;
  return {
    ...state,
    popupWatch: popupWatchTransition(state.popupWatch, { type: 'triggered', expected }),
    popupOpenSeq: state.popupOpenSeq + 1,
  };
}
