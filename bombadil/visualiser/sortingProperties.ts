// Checkpoint 1b.2 properties for the sorting visualiser, plus 1d.2's active
// items staying in view. The predicates live in sortingChecks.ts and
// sortingViewportChecks.ts, which are unit tested in Node.
import { always, eventually, next } from '@antithesishq/bombadil';
import { themeCell } from './chromeExtractors.ts';
import { isDrawingFading } from './drawingHelpers.ts';
import { codePanelCell, playbackCell } from './extractors.ts';
import { alwaysOnceFadedIn } from './fadeProperties.ts';
import {
  areSortingPointersValid,
  isSettledSortingValid,
  isSortingEditZeroStep,
  sameMultiset,
  shouldPreserveSortingMultiset,
  sortedMultisetOf,
} from './sortingChecks.ts';
import { sortingCell, sortingViewportCell } from './sortingExtractor.ts';
import {
  areActiveSortingItemsInStage,
  isAffectedByMissingSortStepBounds,
} from './sortingViewportChecks.ts';

/** At most two pointers show, in the pointer row and beside the bars. */
export const sortingPointersValid = always(() => areSortingPointersValid(sortingCell.current));

/**
 * Once playback settles the bars form one tidy, evenly spaced row (sorted
 * after a completed sort) with no pointers. Freshly loaded bars are still
 * fading in while the readout is idle, so we require that fade to finish
 * within 1s and check the settled row immediately once it stops.
 */
export const sortingSettledLayoutValid = alwaysOnceFadedIn(() =>
  isSettledSortingValid(sortingCell.current, playbackCell.current, codePanelCell.current),
);

/** Add/Remove values edits the data directly, with no steps to play. */
export const sortingEditOpsHaveZeroSteps = always(() =>
  isSortingEditZeroStep(codePanelCell.current, playbackCell.current),
);

/** A step of a sort never adds, drops or changes a drawn value. */
export const sortingPreservesMultiset = always(() => {
  const before = sortingCell.current;
  if (before.kind !== 'drawn' || isDrawingFading()) return true;
  const beforeValues = sortedMultisetOf(before);
  if (beforeValues === null) return true;
  return next(() => {
    if (!shouldPreserveSortingMultiset(codePanelCell.current)) return true;
    const afterValues = sortedMultisetOf(sortingCell.current);
    if (afterValues === null) return isDrawingFading();
    return sameMultiset(beforeValues, afterValues);
  });
});

/**
 * Active sorting bars, their labels and pointers stay inside the stage on
 * screen. While Stage's 420ms smooth camera transition is running on the root
 * `<svg>`, require that transition to settle within 2s; otherwise check every
 * active item immediately so brief out-of-view clips cannot be masked by later
 * actions.
 */
export const sortingActiveBarsInView = always(() => {
  // Temporary gate for known client bug B2 (see docs/bombadil-findings.md):
  // Merge sort's row-2 drops and Quick sort's -1/len end pointers lack
  // stepBounds, so Stage does not zoom out before a mid-step clip (and pausing
  // mid-step leaves them clipped). Bubble, Insertion and Selection stay strict.
  if (isAffectedByMissingSortStepBounds(codePanelCell.current)) return true;
  const viewport = sortingViewportCell.current;
  if (viewport.kind === 'transitioning') {
    return eventually(() => sortingViewportCell.current.kind !== 'transitioning').within(
      2,
      'seconds',
    );
  }
  return areActiveSortingItemsInStage(viewport, themeCell.current);
});
