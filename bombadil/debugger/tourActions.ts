// Guided Bombadil actions that walk the debugger's onboarding tour: mostly
// Next, the beacon and each task step's target, now and then Back, the X and
// Skip. While the tour is closed they explore a little and restart it with
// the onboarding button.
import { actions, extract, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { waitOnce } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import {
  clickableTargets,
  clicksOn,
  seedFileSystem,
  theme,
  toClick,
  wait,
} from './debuggerActions.ts';
import { fileSystemSeededCell } from './debuggerExtractor.ts';
import { tabClicks } from './editorActions.ts';
import { ONBOARDING_BUTTON } from './editorExtractor.ts';
import type { TourButton, TourTask } from './tourChecks.ts';
import { TOUR_SELECTORS, tourCell } from './tourExtractor.ts';

type TourTargets = Record<TourButton, ClickTarget[]> & {
  beacon: ClickTarget[];
  restart: ClickTarget[];
  toastClose: ClickTarget[];
};

const tourTargets = extract((state): TourTargets => {
  const doc = state.document;
  const targetsOf = (selector: string) =>
    Array.from(doc.querySelectorAll(selector), (el) => clickTarget(doc, state.window, el)).filter(
      (t): t is ClickTarget => t !== null,
    );
  const button = (action: TourButton) =>
    targetsOf(`${TOUR_SELECTORS.tooltip} button[data-action="${action}"]`);
  return {
    skip: button('skip'),
    back: button('back'),
    primary: button('primary'),
    close: button('close'),
    beacon: targetsOf(TOUR_SELECTORS.beacon),
    restart: targetsOf(ONBOARDING_BUTTON),
    toastClose: targetsOf('.MuiAlert-root button'),
  };
});

const tourClicks = (pick: (targets: TourTargets) => ClickTarget[]) =>
  actions(() => pick(tourTargets.current).map(toClick));

/** Tooltip buttons: mostly Next, so the walk reaches the last step. */
const tooltipActions = weighted([
  [20, tourClicks((t) => t.primary)],
  [2, tourClicks((t) => t.back)],
  [1, tourClicks((t) => t.close)],
  [1, tourClicks((t) => t.skip)],
]);

const beaconActions = weighted([
  [8, tourClicks((t) => t.beacon)],
  [1, wait],
]);

const rootFolder = actions((): ActionTemplate[] => {
  const target = clickableTargets.current.rootFolder?.target;
  return target ? [toClick(target)] : [];
});

const files = clicksOn((t) => t.files);
const closedFolders = clicksOn((t) => t.closedFolders);

/** A task step's target; a file may first need its folders opened. */
const taskActions: Record<TourTask, ActionGenerator<ActionTemplate>> = {
  openRoot: weighted([
    [6, rootFolder],
    [1, wait],
  ]),
  openFile: actions(() => {
    const { files: visible, rootFolder: root } = clickableTargets.current;
    if (root && !root.expanded) return rootFolder.generate();
    return weighted([
      [visible.length > 0 ? 6 : 1, files],
      [2, closedFolders],
    ]).generate();
  }),
  compile: weighted([
    [6, clicksOn((t) => t.compile)],
    [1, wait],
  ]),
};

const explore = weighted([
  [3, files],
  [2, closedFolders],
  [1, clicksOn((t) => t.openFolders)],
  [1, clicksOn((t) => t.compile)],
  [1, theme],
  [1, tabClicks],
  [1, waitOnce],
]);

/**
 * With the tour closed: a little exploring, and restarting the tour. A
 * compile's toast can cover the onboarding button, and does not hide itself
 * while the headless window has no focus, so it is closed first.
 */
const closedActions = actions(() => {
  const { restart, toastClose } = tourTargets.current;
  const restartOrClear =
    restart.length > 0 ? tourClicks((t) => t.restart) : toastClose.length > 0 ? tourClicks((t) => t.toastClose) : wait;
  return weighted([
    [4, restartOrClear],
    [5, explore],
  ]).generate();
});

/** The tour action generator: seeding first, then whatever the tour shows. */
export const tourActions: ActionGenerator<ActionTemplate> = actions(() => {
  if (!fileSystemSeededCell.current) return [seedFileSystem()];
  const { view, advance } = tourCell.current;
  // Another click would hide a step that does not move on (tourAdvances).
  if (advance.status === 'awaiting') return ['Wait'];
  switch (view.status) {
    case 'tooltip':
      return tooltipActions.generate();
    case 'task':
      return taskActions[view.task].generate();
    case 'beacon':
      return beaconActions.generate();
    case 'closed':
      return closedActions.generate();
    case 'between':
    case 'invalid':
      return ['Wait'];
    default:
      return view satisfies never;
  }
});
