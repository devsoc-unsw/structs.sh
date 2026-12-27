// Checkpoint 3b spec for the six array and tree Crumbs templates
// (quicksort-most-comparisons, bubble-exact-passes, insertion-beats-merge,
// avl-most-rotations, bst-forced-order including TargetTree, and
// upset-bst-beats-avl), on both desktop and phone against the crumbs fixture API.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-templates.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { templateActions } from '../crumbs/templateActions.ts';

export {
  crumbShown,
  editorMatches,
  stagesMatch,
  scoreMatches,
  triesNeverPast3,
  controlsReachable,
  speedMatches,
  staysOnPage,
  noAlerts,
  gameGoesOn,
  toolbarMatches,
  pausedHolds,
  playingMovesOn,
  samePlaceSameView,
  speedIsReal,
  pageScrolls,
  runShown,
  stripMatches,
  stripAgrees,
  drawingsValid,
  targetTreeMatches,
  readoutsValid,
  readoutsMonotonic,
  dualStagesSynced,
  endScoreMatches,
} from '../crumbs/templateProperties.ts';
